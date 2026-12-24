// src/services/e2eeClient.ts
// Browser-native WebCrypto E2EE Engine (zero external crypto dependencies):
//   - Key Agreement: ECDH P-256
//   - Key Derivation: HKDF-SHA-256 (deterministic canonical salt across mismatched key epochs)
//   - Cipher: AES-256-GCM with fresh 96-bit random IV per message & canonical AAD binding
//   - Storage: Non-extractable CryptoKey in IndexedDB (never localStorage; survives password rotation)
//   - Recovery Backup: PBKDF2-SHA-256 (600,000 iterations) + AES-256-GCM wrap decoupled from login password

export const E2EE_ALGORITHM_V1 = 'ECDH-P256-AES256GCM-v1';
const IDB_NAME = 'spa_e2ee_keystore_v1';
const IDB_STORE = 'identity_keys';
const PBKDF2_ITERATIONS = 600_000;

export interface StoredIdentityRecord {
  storageKey: string;
  serverScope: string;
  playerId: number;
  keyVersion: number;
  publicKeyJwk: string;
  privateKey: CryptoKey;
}

export interface WrappedKeyBackupPayload {
  algorithm: string;
  publicKeyJwk: string;
  encryptedPrivateKey: string;
  backupSalt: string;
  backupIv: string;
  backupKdf: {
    name: 'PBKDF2';
    iterations: number;
    hash: 'SHA-256';
  };
  nonExtractablePrivateKey: CryptoKey;
}

export interface EncryptedMessagePayload {
  clientMsgId: string;
  ciphertext: string;
  iv: string;
  senderKeyVersion: number;
  receiverKeyVersion: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// Strictly in-memory derived AES-GCM key cache (cleared on logout; IndexedDB persists across logins/password rotations)
const derivedKeyCache = new Map<string, CryptoKey>();
const importedPubKeyCache = new Map<string, CryptoKey>();

export function clearE2EEMemoryCache(): void {
  derivedKeyCache.clear();
  importedPubKeyCache.clear();
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function normalizePublicJwkString(raw: string): string {
  const parsed = JSON.parse(raw) as JsonWebKey;
  if (parsed.kty !== 'EC' || parsed.crv !== 'P-256' || !parsed.x || !parsed.y) {
    throw new Error('Invalid ECDH P-256 public JWK');
  }
  return JSON.stringify({
    kty: parsed.kty,
    crv: parsed.crv,
    x: parsed.x,
    y: parsed.y,
  });
}

export function generateClientMsgId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rnd = new Uint8Array(16);
  crypto.getRandomValues(rnd);
  rnd[6] = (rnd[6] & 0x0f) | 0x40;
  rnd[8] = (rnd[8] & 0x3f) | 0x80;
  const hex = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// ============================================================================
// IndexedDB Non-Extractable Private Key Store
// ============================================================================

function makeStorageKey(serverScope: string, playerId: number, keyVersion: number): string {
  return `${serverScope}|p:${playerId}|v:${keyVersion}`;
}

function openKeyStoreDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'storageKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open E2EE IndexedDB store'));
  });
}

export async function saveLocalPrivateKey(
  serverScope: string,
  playerId: number,
  keyVersion: number,
  publicKeyJwk: string,
  privateKey: CryptoKey
): Promise<void> {
  const db = await openKeyStoreDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const record: StoredIdentityRecord = {
        storageKey: makeStorageKey(serverScope, playerId, keyVersion),
        serverScope,
        playerId,
        keyVersion,
        publicKeyJwk: normalizePublicJwkString(publicKeyJwk),
        privateKey,
      };
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save E2EE key in IndexedDB'));
    });
  } finally {
    db.close();
  }
}

export async function loadLocalPrivateKey(
  serverScope: string,
  playerId: number,
  keyVersion: number
): Promise<StoredIdentityRecord | null> {
  const db = await openKeyStoreDB();
  try {
    return await new Promise<StoredIdentityRecord | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(makeStorageKey(serverScope, playerId, keyVersion));
      req.onsuccess = () => resolve((req.result as StoredIdentityRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read E2EE key from IndexedDB'));
    });
  } finally {
    db.close();
  }
}

export async function loadAllLocalPrivateKeys(
  serverScope: string,
  playerId: number
): Promise<Map<number, StoredIdentityRecord>> {
  const db = await openKeyStoreDB();
  try {
    const all = await new Promise<StoredIdentityRecord[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredIdentityRecord[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to list E2EE keys'));
    });
    const map = new Map<number, StoredIdentityRecord>();
    for (const rec of all) {
      if (rec.serverScope === serverScope && rec.playerId === playerId) {
        map.set(rec.keyVersion, rec);
      }
    }
    return map;
  } finally {
    db.close();
  }
}

// ============================================================================
// Key Generation & PBKDF2-600k Recovery PIN Encrypted Backup (Decoupled from Login Password)
// ============================================================================

async function deriveBackupKek(
  recoveryPin: string,
  saltBytes: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(recoveryPin)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function generateAndWrapIdentityKey(
  recoveryPin: string
): Promise<WrappedKeyBackupPayload> {
  if (recoveryPin.trim().length < 6) {
    throw new Error('Recovery Passphrase/PIN must be at least 6 characters.');
  }

  // Generate extractable keypair transiently ONLY so we can encrypt the private JWK into a backup,
  // then immediately re-import the private key as non-extractable for IndexedDB storage.
  const transientPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const rawPubJwk = await crypto.subtle.exportKey('jwk', transientPair.publicKey);
  const publicKeyJwk = normalizePublicJwkString(JSON.stringify(rawPubJwk));
  const privJwk = await crypto.subtle.exportKey('jwk', transientPair.privateKey);

  const nonExtractablePrivateKey = await crypto.subtle.importKey(
    'jwk',
    privJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false, // NEVER extractable once stored in IndexedDB
    ['deriveBits']
  );

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const kek = await deriveBackupKek(recoveryPin, salt, PBKDF2_ITERATIONS);
  const wrappedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    kek,
    toArrayBuffer(textEncoder.encode(JSON.stringify(privJwk)))
  );

  return {
    algorithm: E2EE_ALGORITHM_V1,
    publicKeyJwk,
    encryptedPrivateKey: bytesToBase64(new Uint8Array(wrappedBuf)),
    backupSalt: bytesToBase64(salt),
    backupIv: bytesToBase64(iv),
    backupKdf: {
      name: 'PBKDF2',
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    nonExtractablePrivateKey,
  };
}

export async function unwrapEncryptedPrivateKey(
  bundle: {
    encryptedPrivateKey?: string | null;
    backupSalt?: string | null;
    backupIv?: string | null;
    backupKdf?: { iterations?: number } | null;
  },
  recoveryPin: string
): Promise<CryptoKey> {
  if (!bundle.encryptedPrivateKey || !bundle.backupSalt || !bundle.backupIv) {
    throw new Error('This key version does not have a Recovery PIN backup on the server.');
  }
  const iterations =
    bundle.backupKdf && typeof bundle.backupKdf.iterations === 'number' && bundle.backupKdf.iterations >= 100_000
      ? bundle.backupKdf.iterations
      : PBKDF2_ITERATIONS;

  const salt = base64ToBytes(bundle.backupSalt);
  const iv = base64ToBytes(bundle.backupIv);
  const ciphertext = base64ToBytes(bundle.encryptedPrivateKey);

  const kek = await deriveBackupKek(recoveryPin, salt, iterations);
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      kek,
      toArrayBuffer(ciphertext)
    );
  } catch {
    throw new Error('Incorrect Recovery Passphrase/PIN.');
  }

  const privJwk = JSON.parse(textDecoder.decode(new Uint8Array(decryptedBuf))) as JsonWebKey;
  return crypto.subtle.importKey(
    'jwk',
    privJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false, // Non-extractable in IndexedDB
    ['deriveBits']
  );
}

// ============================================================================
// Shared AES-256-GCM Derivation, Encryption, Decryption & Safety Number
// ============================================================================

async function importPeerPublicKey(publicKeyJwk: string): Promise<CryptoKey> {
  const norm = normalizePublicJwkString(publicKeyJwk);
  const cached = importedPubKeyCache.get(norm);
  if (cached) return cached;

  const parsed = JSON.parse(norm) as JsonWebKey;
  const key = await crypto.subtle.importKey(
    'jwk',
    parsed,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  importedPubKeyCache.set(norm, key);
  return key;
}

export async function deriveConversationAesKey(params: {
  myPlayerId: number;
  myKeyVersion: number;
  peerPlayerId: number;
  peerKeyVersion: number;
  myPrivateKey: CryptoKey;
  peerPublicKeyJwk: string;
}): Promise<CryptoKey> {
  const { myPlayerId, myKeyVersion, peerPlayerId, peerKeyVersion, myPrivateKey, peerPublicKeyJwk } =
    params;

  // Deterministic canonical salt so both endpoints derive the exact same key even across mismatched epochs.
  const [lowId, lowVer, highId, highVer] =
    myPlayerId < peerPlayerId
      ? [myPlayerId, myKeyVersion, peerPlayerId, peerKeyVersion]
      : [peerPlayerId, peerKeyVersion, myPlayerId, myKeyVersion];

  const saltText = `${lowId}:v${lowVer}:${highId}:v${highVer}`;
  const cacheKey = `${saltText}|${normalizePublicJwkString(peerPublicKeyJwk)}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  const peerPubKey = await importPeerPublicKey(peerPublicKeyJwk);
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPubKey },
    myPrivateKey,
    256
  );

  const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(textEncoder.encode(saltText)),
      info: toArrayBuffer(textEncoder.encode('e2ee-dm-v1')),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  derivedKeyCache.set(cacheKey, aesKey);
  return aesKey;
}

function buildCanonicalAAD(params: {
  senderId: number;
  receiverId: number;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  clientMsgId: string;
}): ArrayBuffer {
  const minId = Math.min(params.senderId, params.receiverId);
  const maxId = Math.max(params.senderId, params.receiverId);
  const aad = `${minId}:${maxId}|${params.senderId}|${params.receiverId}|${params.senderKeyVersion}|${params.receiverKeyVersion}|${params.clientMsgId}`;
  return toArrayBuffer(textEncoder.encode(aad));
}

export async function encryptDirectMessage(params: {
  plaintext: string;
  senderId: number;
  receiverId: number;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  myPrivateKey: CryptoKey;
  peerPublicKeyJwk: string;
  clientMsgId?: string;
}): Promise<EncryptedMessagePayload> {
  const clientMsgId = params.clientMsgId || generateClientMsgId();
  const aesKey = await deriveConversationAesKey({
    myPlayerId: params.senderId,
    myKeyVersion: params.senderKeyVersion,
    peerPlayerId: params.receiverId,
    peerKeyVersion: params.receiverKeyVersion,
    myPrivateKey: params.myPrivateKey,
    peerPublicKeyJwk: params.peerPublicKeyJwk,
  });

  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);

  const aad = buildCanonicalAAD({
    senderId: params.senderId,
    receiverId: params.receiverId,
    senderKeyVersion: params.senderKeyVersion,
    receiverKeyVersion: params.receiverKeyVersion,
    clientMsgId,
  });

  const encryptedBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: aad,
    },
    aesKey,
    toArrayBuffer(textEncoder.encode(params.plaintext))
  );

  return {
    clientMsgId,
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
    iv: bytesToBase64(iv),
    senderKeyVersion: params.senderKeyVersion,
    receiverKeyVersion: params.receiverKeyVersion,
  };
}

export async function decryptDirectMessage(params: {
  myPlayerId: number;
  senderId: number;
  receiverId: number;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  clientMsgId: string;
  ciphertext: string;
  iv: string;
  myPrivateKey: CryptoKey;
  peerPublicKeyJwk: string;
}): Promise<string> {
  const isSender = params.myPlayerId === params.senderId;
  const myKeyVersion = isSender ? params.senderKeyVersion : params.receiverKeyVersion;
  const peerPlayerId = isSender ? params.receiverId : params.senderId;
  const peerKeyVersion = isSender ? params.receiverKeyVersion : params.senderKeyVersion;

  const aesKey = await deriveConversationAesKey({
    myPlayerId: params.myPlayerId,
    myKeyVersion,
    peerPlayerId,
    peerKeyVersion,
    myPrivateKey: params.myPrivateKey,
    peerPublicKeyJwk: params.peerPublicKeyJwk,
  });

  const aad = buildCanonicalAAD({
    senderId: params.senderId,
    receiverId: params.receiverId,
    senderKeyVersion: params.senderKeyVersion,
    receiverKeyVersion: params.receiverKeyVersion,
    clientMsgId: params.clientMsgId,
  });

  const ivBytes = base64ToBytes(params.iv);
  const ctBytes = base64ToBytes(params.ciphertext);

  const plainBuf = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(ivBytes),
      additionalData: aad,
    },
    aesKey,
    toArrayBuffer(ctBytes)
  );
  return textDecoder.decode(new Uint8Array(plainBuf));
}

export async function computeSafetyNumber(
  pubJwkA: string,
  pubJwkB: string
): Promise<string[]> {
  const sorted = [normalizePublicJwkString(pubJwkA), normalizePublicJwkString(pubJwkB)].sort();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    toArrayBuffer(textEncoder.encode(sorted.join('|')))
  );
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  // Format 48 hex chars (192 bits) into 12 readable 4-char verification blocks
  const blocks: string[] = [];
  for (let i = 0; i < 48; i += 4) {
    blocks.push(hex.slice(i, i + 4));
  }
  return blocks;
}
