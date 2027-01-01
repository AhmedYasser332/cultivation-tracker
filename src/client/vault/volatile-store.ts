import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { VaultKindOption, VaultDatePreset, VaultStatusFilter } from '../components/vault/VaultLedgerFilterBar';
import type { VaultCommand, VaultQuery, VaultSnapshot } from '@/domain/vault/contracts';
import { PreviewChanged, RequestFailed, type Result, type Transport } from './transport';

export type Tab = 'live' | 'analytics' | 'settings';
export type SessionProps = { client: Transport; onPublicBalanceMutated: () => void };
export type Session = ReturnType<typeof useVaultSession>;
export type Ready = Session & { snapshot: VaultSnapshot };

interface Navigation {
  selectedHabitId: string | null;
  activeSubTab: Tab;
  scopeAll: boolean | null;
  month: string;
  day: string;
  selectedKinds: VaultKindOption[];
  status: VaultStatusFilter;
  datePreset: VaultDatePreset;
  dateFrom: string;
  dateTo: string;
  searchInput: string;
}

function initialNavigation(): Navigation {
  return {
    selectedHabitId: null, activeSubTab: 'live', scopeAll: null, month: '', day: '',
    selectedKinds: [], status: 'all', datePreset: 'all', dateFrom: '', dateTo: '', searchInput: '',
  };
}

// Each overlay owns one instance. An expired lease cannot repopulate it.
export function createVaultNavigation() {
  let state = initialNavigation();
  const listeners = new Set<() => void>();
  let closed = false;
  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    patch(values: Partial<Navigation>) {
      if (closed) return;
      state = { ...state, ...values };
      for (const listener of listeners) listener();
    },
    wipe() {
      closed = true;
      state = initialNavigation();
      listeners.clear();
    },
  };
}

export function useVaultSession({ client, onPublicBalanceMutated }: SessionProps) {
  const { lease } = client;
  const [snapshot, setSnapshot] = useState<VaultSnapshot | null>(null);
  const [navigation] = useState(createVaultNavigation);
  const view = useSyncExternalStore(navigation.subscribe, navigation.get, navigation.get);
  const { activeSubTab, selectedHabitId } = view;
  const selectHabit = useCallback((id: string | null) => navigation.patch({ selectedHabitId: id, day: '' }), [navigation]);
  const setTab = useCallback((tab: Tab) => navigation.patch({ activeSubTab: tab }), [navigation]);
  useEffect(() => {
    lease.signal.addEventListener('abort', navigation.wipe, { once: true });
    return () => lease.signal.removeEventListener('abort', navigation.wipe);
  }, [lease, navigation]);
  const [notice, notify] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [allowances, setAllowances] = useState<Record<string, number>>({});
  const [mutationVersion, setMutationVersion] = useState(0);
  const writing = useRef(false);
  const version = useRef(0);
  const lastRefreshAt = useRef(0);
  const panicHide = useCallback(() => lease.lock(), [lease]);

  const report = useCallback((error: unknown) => {
    if (lease.signal.aborted) return;
    const status = error instanceof RequestFailed ? error.status : 400;
    if (!status) setOffline(true);
    notify(status === 429 ? 'تمهّل قليلاً ثم أعد المحاولة.' :
      status === 409 ? 'تغيّرت البيانات أو تعذّر تنفيذ الطلب. حدّث العرض قبل المحاولة.' :
      status === 400 ? 'تعذّر اعتماد البيانات. راجع القيم والتوقيت.' :
      'تعذّر تأكيد العملية. حدّث العرض للتحقق من النتيجة قبل المحاولة.');
  }, [lease]);

  const read = useCallback(async <Q extends VaultQuery>(query: Q, changed?: (error: PreviewChanged) => void) => {
    try { return await client.read(query); }
    catch (error) {
      if (error instanceof PreviewChanged && changed) changed(error);
      else report(error);
    }
  }, [client, report]);

  const refresh = useCallback(async () => {
    const id = ++version.current;
    setLoading(true);
    const data = await read({ op: 'snapshot' });
    if (lease.signal.aborted || id !== version.current) return;
    if (data) {
      lease.calibrate(data.serverNow);
      if (lease.signal.aborted) return;
      lastRefreshAt.current = Date.now();
      setSnapshot(data);
      setOffline(false);
    } else setOffline(true);
    setLoading(false);
  }, [lease, read]);

  useEffect(() => {
    const wake = () => { if (!document.hidden && !writing.current) void refresh(); };
    const wakeOnFocus = () => {
      if (document.hidden || writing.current) return;
      if (Date.now() - lastRefreshAt.current < 15_000) return;
      void refresh();
    };
    const disconnect = () => setOffline(true);
    const interact = (event: Event) => { if (event.isTrusted) lease.interact(); };
    const inputs = ['pointerdown', 'keydown', 'wheel', 'touchmove', 'input'];
    inputs.forEach(type => window.addEventListener(type, interact, { capture: true, passive: true }));
    window.addEventListener('online', wake);
    window.addEventListener('focus', wakeOnFocus);
    window.addEventListener('offline', disconnect);
    const initial = setTimeout(wake, 0);
    return () => {
      clearTimeout(initial);
      inputs.forEach(type => window.removeEventListener(type, interact, true));
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wakeOnFocus);
      window.removeEventListener('offline', disconnect);
    };
  }, [lease, refresh]);

  // Reconcile at the next day boundary only, including when a card sits open.
  useEffect(() => {
    if (!snapshot || offline || busy || loading) return;
    const period = 86_400_000;
    const next = Math.min(...snapshot.habits.filter(h => !h.archivedAt).map(h => {
      const start = Date.parse(h.streakStartedAt);
      return start + (1 + Math.floor((Date.parse(snapshot.serverNow) - start) / period)) * period;
    }));
    if (!Number.isFinite(next) || next - lease.now() > 3_600_000) return;
    const timer = setTimeout(refresh, Math.max(1000, next - lease.now() + 250));
    return () => clearTimeout(timer);
  }, [snapshot, lease, offline, busy, loading, refresh]);

  async function run<T>(action: () => Promise<T>) {
    if (writing.current || offline || lease.signal.aborted) return;
    writing.current = true;
    setBusy(true);
    notify('');
    try { return await action(); }
    catch (error) { report(error); }
    finally {
      writing.current = false;
      if (!lease.signal.aborted) setBusy(false);
    }
  }

  function write<C extends VaultCommand>(command: C, changed?: (error: PreviewChanged) => void) {
    return run(async (): Promise<Result<C['op']> | undefined> => {
      try {
        const result = await client.write(command);
        if (!result || lease.signal.aborted) return;
        if ('remainingThisWeek' in result) {
          const id = command.op === 'resisted' ? command.habitId :
            'crisisId' in command && snapshot?.habits.find(h => h.crisis?.id === command.crisisId)?.id;
          if (id) setAllowances(old => ({ ...old, [id]: result.remainingThisWeek }));
        }
        if (['claim', 'penalty', 'penaltyBatch', 'deleteEvent', 'editEvent', 'setTrackedAt', 'finish', 'resisted'].includes(command.op)) {
          onPublicBalanceMutated();
        }
        if ('target' in result) {
          notify(result.state === 'applied' ? 'حُفظ التعديل.' : 'أُدرج التعديل المؤجّل في قائمة الانتظار.');
        }
        setMutationVersion((v) => v + 1);
        await refresh();
        if (!lease.signal.aborted) return result;
      } catch (error) {
        if (error instanceof PreviewChanged && changed) changed(error);
        else throw error;
      }
    });
  }

  function restore(file: File) {
    return run(async () => {
      if (await client.restore(file) && !lease.signal.aborted) {
        panicHide();
        onPublicBalanceMutated();
      }
    });
  }

  function download() {
    return run(async () => {
      const blob = await client.exportArchive();
      if (!blob || lease.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'archive-v2.bin';
      link.rel = 'noopener';
      link.style.display = 'none';
      let revoked = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const revoke = () => {
        if (revoked) return;
        revoked = true;
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        lease.signal.removeEventListener('abort', revoke);
        URL.revokeObjectURL(url);
      };
      lease.signal.addEventListener('abort', revoke, { once: true });
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
      }
      timer = setTimeout(revoke, 15_000);
    });
  }

  return {
    view, patchView: navigation.patch, snapshot, selectedHabitId, selectHabit, activeSubTab, setTab, notice, notify, loading, busy,
    offline, allowances, mutationVersion, disabled: busy || offline || loading, panicHide, lease, refresh, read, write, restore, download,
  };
}
