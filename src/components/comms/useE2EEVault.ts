// src/components/comms/useE2EEVault.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type E2EEEncryptedMessage,
  type E2EEKeyBundle,
  type E2EEPublicKeyView,
  type MessageReactionSummary,
  fetchMyE2EEKeys,
  uploadE2EEKeyBundle,
} from '../../services/commsService';
import {
  type StoredIdentityRecord,
  decryptDirectMessage,
  generateAndWrapIdentityKey,
  loadAllLocalPrivateKeys,
  saveLocalPrivateKey,
  unwrapEncryptedPrivateKey,
} from '../../services/e2eeClient';
import type { MessageDeliveryStatus } from './CommsMessageBubble';

export type VaultStatus = 'loading' | 'needs_setup' | 'needs_unlock' | 'ready' | 'error';

export interface DecryptedChatMessage {
  id: number;
  clientMsgId: string;
  conversationId: number;
  senderId: number;
  receiverId: number;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  replyToId?: number | null;
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: MessageReactionSummary[];
  createdAt: string;
  plaintext: string;
  decryptionError?: boolean;
  pending?: boolean;
  deliveryStatus?: MessageDeliveryStatus;
}

export function useE2EEVault(playerId: number, serverScope: string) {
  const [vaultStatus, setVaultStatus] = useState<VaultStatus>('loading');
  const [serverActiveKey, setServerActiveKey] = useState<E2EEKeyBundle | null>(null);
  const [serverHistoricalKeys, setServerHistoricalKeys] = useState<E2EEKeyBundle[]>([]);
  const serverActiveKeyRef = useRef<E2EEKeyBundle | null>(null);
  serverActiveKeyRef.current = serverActiveKey;
  const localKeysRef = useRef<Map<number, StoredIdentityRecord>>(new Map());
  const [localKeysNonce, setLocalKeysNonce] = useState(0);

  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);

  // Decrypt helper using local multi-epoch private keys + peer public keys across epochs
  const decryptEnvelope = useCallback(
    async (
      env: E2EEEncryptedMessage,
      peerKeysList: E2EEPublicKeyView[]
    ): Promise<DecryptedChatMessage> => {
      if (env.deletedAt) {
        return { ...env, plaintext: '', decryptionError: false };
      }
      const isSender = env.senderId === playerId;
      const myVer = isSender ? env.senderKeyVersion : env.receiverKeyVersion;
      const peerVer = isSender ? env.receiverKeyVersion : env.senderKeyVersion;

      const myLocal = localKeysRef.current.get(myVer);
      const peerPub =
        peerKeysList.find((k) => k.keyVersion === peerVer) ??
        peerKeysList.find((k) => k.isActive);

      if (!myLocal || !peerPub) {
        return {
          ...env,
          plaintext: `Encrypted with key epoch v${myVer}/v${peerVer}`,
          decryptionError: true,
        };
      }

      try {
        const plaintext = await decryptDirectMessage({
          myPlayerId: playerId,
          senderId: env.senderId,
          receiverId: env.receiverId,
          senderKeyVersion: env.senderKeyVersion,
          receiverKeyVersion: env.receiverKeyVersion,
          clientMsgId: env.clientMsgId,
          ciphertext: env.ciphertext,
          iv: env.iv,
          myPrivateKey: myLocal.privateKey,
          peerPublicKeyJwk: peerPub.publicKeyJwk,
        });
        return { ...env, plaintext, decryptionError: false };
      } catch {
        return {
          ...env,
          plaintext: `Encrypted with key epoch v${myVer}/v${peerVer}`,
          decryptionError: true,
        };
      }
    },
    [playerId]
  );

  // Quietly check E2EE Key Vault status in background
  const initVault = useCallback(async () => {
    setVaultStatus('loading');
    setVaultError(null);
    try {
      const [serverRes, localMap] = await Promise.all([
        fetchMyE2EEKeys(),
        loadAllLocalPrivateKeys(serverScope, playerId),
      ]);
      localKeysRef.current = localMap;
      setLocalKeysNonce((n) => n + 1);
      setServerActiveKey(serverRes.activeKey ?? null);
      setServerHistoricalKeys(serverRes.historicalKeys ?? []);

      if (!serverRes.activeKey) {
        setVaultStatus('needs_setup');
      } else if (localMap.get(serverRes.activeKey.keyVersion)) {
        setVaultStatus('ready');
      } else {
        setVaultStatus('needs_unlock');
      }
    } catch (err) {
      setVaultError(
        err instanceof Error
          ? `Failed to load E2EE key vault: ${err.message}`
          : 'Failed to load E2EE key vault. Check your connection and retry.'
      );
      setVaultStatus('error');
    }
  }, [playerId, serverScope]);

  useEffect(() => {
    void initVault();
  }, [initVault]);

  const handleCreateOrRotateKey = useCallback(
    async (rotate: boolean): Promise<boolean> => {
      if (vaultBusy) return false;
      setVaultError(null);
      if (pinInput.trim().length < 6) {
        setVaultError('Recovery Passphrase/PIN must be at least 6 characters.');
        return false;
      }
      if (pinInput !== pinConfirm) {
        setVaultError('Recovery Passphrase/PIN entries do not match.');
        return false;
      }

      setVaultBusy(true);
      try {
        const wrapped = await generateAndWrapIdentityKey(pinInput);
        const uploaded = await uploadE2EEKeyBundle({
          algorithm: wrapped.algorithm,
          publicKeyJwk: wrapped.publicKeyJwk,
          encryptedPrivateKey: wrapped.encryptedPrivateKey,
          backupSalt: wrapped.backupSalt,
          backupIv: wrapped.backupIv,
          backupKdf: wrapped.backupKdf,
          rotate,
        });

        await saveLocalPrivateKey(
          serverScope,
          playerId,
          uploaded.keyVersion,
          uploaded.publicKeyJwk,
          wrapped.nonExtractablePrivateKey
        );
        localKeysRef.current.set(uploaded.keyVersion, {
          storageKey: `${serverScope}|p:${playerId}|v:${uploaded.keyVersion}`,
          serverScope,
          playerId,
          keyVersion: uploaded.keyVersion,
          publicKeyJwk: uploaded.publicKeyJwk,
          privateKey: wrapped.nonExtractablePrivateKey,
        });
        setLocalKeysNonce((n) => n + 1);
        const prevActive = serverActiveKeyRef.current;
        if (rotate && prevActive && prevActive.keyVersion !== uploaded.keyVersion) {
          setServerHistoricalKeys((prevHist) =>
            prevHist.some((k) => k.keyVersion === prevActive.keyVersion)
              ? prevHist
              : [{ ...prevActive, isActive: false }, ...prevHist]
          );
        }
        setServerActiveKey(uploaded);
        if (rotate) {
          try {
            const refreshed = await fetchMyE2EEKeys();
            if (refreshed.activeKey) {
              setServerActiveKey(refreshed.activeKey);
            }
            if (Array.isArray(refreshed.historicalKeys)) {
              setServerHistoricalKeys(refreshed.historicalKeys);
            }
          } catch {
            // Prior active key is already preserved in serverHistoricalKeys above
          }
        }
        setPinInput('');
        setPinConfirm('');
        setVaultStatus('ready');
        return true;
      } catch (e) {
        setVaultError(e instanceof Error ? e.message : 'Failed to create E2EE identity key.');
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [vaultBusy, pinInput, pinConfirm, serverScope, playerId]
  );

  const handleUnlockBackup = useCallback(async (): Promise<boolean> => {
    if (vaultBusy) return false;
    if (vaultStatus === 'error') {
      await initVault();
      return false;
    }
    if (!serverActiveKey) return false;
    setVaultError(null);
    if (!pinInput.trim()) {
      setVaultError('Enter your Recovery Passphrase/PIN to unlock E2EE history.');
      return false;
    }

    setVaultBusy(true);
    try {
      const activePriv = await unwrapEncryptedPrivateKey(serverActiveKey, pinInput);
      await saveLocalPrivateKey(
        serverScope,
        playerId,
        serverActiveKey.keyVersion,
        serverActiveKey.publicKeyJwk,
        activePriv
      );
      localKeysRef.current.set(serverActiveKey.keyVersion, {
        storageKey: `${serverScope}|p:${playerId}|v:${serverActiveKey.keyVersion}`,
        serverScope,
        playerId,
        keyVersion: serverActiveKey.keyVersion,
        publicKeyJwk: serverActiveKey.publicKeyJwk,
        privateKey: activePriv,
      });

      for (const hist of serverHistoricalKeys) {
        if (localKeysRef.current.has(hist.keyVersion) || !hist.encryptedPrivateKey) continue;
        try {
          const histPriv = await unwrapEncryptedPrivateKey(hist, pinInput);
          await saveLocalPrivateKey(
            serverScope,
            playerId,
            hist.keyVersion,
            hist.publicKeyJwk,
            histPriv
          );
          localKeysRef.current.set(hist.keyVersion, {
            storageKey: `${serverScope}|p:${playerId}|v:${hist.keyVersion}`,
            serverScope,
            playerId,
            keyVersion: hist.keyVersion,
            publicKeyJwk: hist.publicKeyJwk,
            privateKey: histPriv,
          });
        } catch {
          // Skip historical epoch with different PIN
        }
      }

      setLocalKeysNonce((n) => n + 1);
      setPinInput('');
      setVaultStatus('ready');
      return true;
    } catch (e) {
      setVaultError(e instanceof Error ? e.message : 'Failed to unlock E2EE backup.');
      return false;
    } finally {
      setVaultBusy(false);
    }
  }, [vaultBusy, vaultStatus, initVault, serverActiveKey, serverHistoricalKeys, pinInput, serverScope, playerId]);

  const resetToSetup = useCallback(() => {
    setVaultStatus('needs_setup');
    setVaultError(null);
    setPinInput('');
    setPinConfirm('');
  }, []);

  return {
    vaultStatus,
    serverActiveKey,
    serverHistoricalKeys,
    localKeysRef,
    localKeysNonce,
    pinInput,
    setPinInput,
    pinConfirm,
    setPinConfirm,
    vaultError,
    vaultBusy,
    initVault,
    decryptEnvelope,
    handleCreateOrRotateKey,
    handleUnlockBackup,
    resetToSetup,
  };
}

export type E2EEVaultController = ReturnType<typeof useE2EEVault>;
