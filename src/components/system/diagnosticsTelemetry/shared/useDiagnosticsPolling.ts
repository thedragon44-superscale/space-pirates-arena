// src/components/system/diagnosticsTelemetry/shared/useDiagnosticsPolling.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type BackendTelemetrySnapshot,
  type ClientDiagnosticsSnapshot,
  clearClientDiagnosticsHistory,
  fetchBackendTelemetry,
  getClientDiagnosticsSnapshot,
  probeDiagnosticsPing,
  useDiagnosticsModalStore,
} from '../../../../services/diagnosticsCollector';

export function useDiagnosticsPolling(isAdmin: boolean) {
  const paused = useDiagnosticsModalStore((s) => s.paused);
  const setPaused = useDiagnosticsModalStore((s) => s.setPaused);

  const [clientSnap, setClientSnap] = useState<ClientDiagnosticsSnapshot>(() =>
    getClientDiagnosticsSnapshot()
  );
  const [backendSnap, setBackendSnap] = useState<BackendTelemetrySnapshot | null>(null);
  const [backendFetchMs, setBackendFetchMs] = useState<number | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [adminRestricted, setAdminRestricted] = useState<boolean>(!isAdmin);
  const [pollingNow, setPollingNow] = useState<boolean>(false);
  const pollInFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runBackendPoll = useCallback(async () => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    setPollingNow(true);
    try {
      if (isAdmin) {
        const [, res] = await Promise.all([probeDiagnosticsPing(), fetchBackendTelemetry()]);
        if (!mountedRef.current) return;
        setBackendFetchMs(res.fetchMs);
        setAdminRestricted(res.adminRestricted);
        setBackendError(res.error);
        setBackendSnap(res.snapshot ?? null);
      } else {
        await probeDiagnosticsPing();
        if (!mountedRef.current) return;
        setBackendSnap(null);
        setAdminRestricted(true);
        setBackendError('dev_tester, house_admin, or super_admin role required');
      }
      if (mountedRef.current) {
        setClientSnap(getClientDiagnosticsSnapshot());
      }
    } finally {
      pollInFlightRef.current = false;
      if (mountedRef.current) {
        setPollingNow(false);
      }
    }
  }, [isAdmin]);

  // 500ms client snapshot refresh (reads mutable ring buffers outside React)
  useEffect(() => {
    if (paused) return;
    setClientSnap(getClientDiagnosticsSnapshot());
    const id = window.setInterval(() => {
      setClientSnap(getClientDiagnosticsSnapshot());
    }, 500);
    return () => window.clearInterval(id);
  }, [paused]);

  // 2000ms on-demand backend ping + admin telemetry poll
  useEffect(() => {
    if (paused) return;
    void runBackendPoll();
    const id = window.setInterval(() => {
      void runBackendPoll();
    }, 2000);
    return () => window.clearInterval(id);
  }, [paused, runBackendPoll]);

  const handleClear = useCallback(() => {
    clearClientDiagnosticsHistory();
    setClientSnap(getClientDiagnosticsSnapshot());
  }, []);

  return {
    paused,
    setPaused,
    clientSnap,
    backendSnap,
    backendFetchMs,
    backendError,
    adminRestricted,
    pollingNow,
    runBackendPoll,
    handleClear,
  };
}
