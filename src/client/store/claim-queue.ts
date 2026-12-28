import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import type { SectMissionEvaluation as Mission } from '@/domain/sect';
import { emitStageEvent } from './stage-events';

export type ClaimPhase = 'queued' | 'sending' | 'retrying' | 'acknowledged' | 'uncertain' | 'failed';
export interface ClaimIntent {
  key: string;
  missionId: string;
  periodType: 'daily' | 'weekly';
  titleAr: string;
  rewards: Mission['rewards'];
  intent: string;
  phase: ClaimPhase;
  attempts: number;
  error?: string;
}

interface Receipt {
  qiAwarded?: number;
  stonesAwarded?: number;
  essenceAwarded?: number;
  contributionAwarded?: number;
}

interface ClaimServices {
  refreshBootstrap: (silent: boolean) => Promise<unknown>;
  playFeedbackSound: () => void;
  pushToast: (message: string, tone: 'warning' | 'success') => void;
  isCurrent: (key: string) => boolean;
}

const backoff = [500, 1500];

export function createClaimQueue(services: ClaimServices) {
  const rows = new Map<string, ClaimIntent>();
  const pending: string[] = [];
  const subscribers = new Set<() => void>();
  let worker: Promise<void> | null = null;
  let stopped = false;
  let version = 0;

  function notify() {
    version++;
    subscribers.forEach(listener => listener());
  }

  function update(row: ClaimIntent, phase: ClaimPhase, error?: string) {
    const next = { ...row, phase, error };
    rows.set(row.key, next);
    notify();
    return next;
  }

  function canEnqueue(mission: Mission) {
    const phase = rows.get(mission.claimKey)?.phase;
    return !stopped && mission.completed && !mission.claimed &&
      (!phase || phase === 'failed' || phase === 'uncertain') &&
      services.isCurrent(mission.claimKey);
  }

  function enqueueClaimAll(missions: readonly Mission[]) {
    // Reserve the entire display-order snapshot before publishing to React.
    const before = pending.length;
    for (const m of missions) {
      if (!canEnqueue(m)) continue;
      rows.set(m.claimKey, {
        key: m.claimKey, missionId: m.id, titleAr: m.titleAr, periodType: m.periodType,
        rewards: { ...m.rewards }, intent: 'sect-claim:' + m.claimKey, phase: 'queued', attempts: 0,
      });
      pending.push(m.claimKey);
    }
    if (pending.length > before) {
      start();
      notify();
    }
  }

  async function send(row: ClaimIntent) {
    while (true) {
      if (!services.isCurrent(row.key)) {
        update(row, 'failed', 'تغيّرت أهلية المهمة أو انقطع الاتصال');
        return false;
      }
      row = update({ ...row, attempts: row.attempts + 1 }, 'sending');
      let receipt: Receipt;
      try {
        receipt = await apiFetchJson<Receipt>('/api/sect/missions/claim', {
          method: 'POST',
          body: { missionId: row.missionId, periodType: row.periodType },
          idempotencyIntent: row.intent,
        });
      } catch (err) {
        const { status, payload, message } = err instanceof ApiRequestError
          ? err : new ApiRequestError(0, { error: 'NETWORK_ERROR' });
        if (status === 401) {
          // apiFetchJson handles the login redirect. Never replay a previous session.
          stopped = true;
          pending.length = 0;
          rows.clear();
          notify();
          return false;
        }
        if (status === 409 && payload.error === 'ALREADY_CLAIMED' &&
            (payload.claimKey == null || payload.claimKey === row.key)) {
          receipt = payload as Receipt;
        } else {
          const transient = status === 0 || status === 408 || status === 429 || status >= 500;
          const delay = backoff[row.attempts - 1];
          const retryAfterMs = (payload.retryAfterSeconds ?? 0) * 1000;
          if (transient && delay !== undefined && retryAfterMs <= 5_000) {
            row = update(row, 'retrying');
            await new Promise(resolve => setTimeout(resolve, Math.min(5_000, Math.max(delay, retryAfterMs))));
            continue;
          }
          update(row, transient ? 'uncertain' : 'failed', message);
          services.pushToast(row.titleAr + (transient ? ' — تعذر تأكيد الاستلام' : ' — تعذر استلام المكافأة'), 'warning');
          return false;
        }
      }

      update(row, 'acknowledged');
      services.playFeedbackSound();
      emitStageEvent('claim', {
        titleAr: row.titleAr, subtitleAr: 'تم استلام مكافأة الطائفة',
        deltas: {
          qi: receipt.qiAwarded ?? row.rewards.qi,
          stones: receipt.stonesAwarded ?? row.rewards.stones,
          essence: receipt.essenceAwarded ?? row.rewards.essence,
          contribution: receipt.contributionAwarded ?? row.rewards.contribution,
        },
      });
      return true;
    }
  }

  async function drain() {
    let successes = 0;
    while (pending.length) {
      const row = rows.get(pending.shift()!);
      if (row && await send(row)) successes++;
    }
    if (stopped) return;
    if (successes > 1) services.pushToast('تم استلام مكافآت ' + successes + ' مهام', 'success');
    await services.refreshBootstrap(true);
  }

  function start() {
    if (worker || stopped) return;
    // Claim ownership before any synchronous subscriber can enqueue again.
    worker = Promise.resolve().then(drain).catch(() => {
      services.pushToast('تعذر تحديث حالة المهام', 'warning');
    }).finally(() => {
      worker = null;
      if (pending.length) start();
    });
  }

  return {
    enqueueClaim: (mission: Mission) => enqueueClaimAll([mission]),
    enqueueClaimAll,
    canEnqueue,
    hasActive: () => worker !== null,
    get: (key: string) => rows.get(key),
    version: () => version,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    reconcile(missions: readonly Mission[]) {
      let changed = false;
      for (const [key, row] of rows) {
        if (row.phase === 'sending' || row.phase === 'retrying' || row.phase === 'queued') continue;
        const current = missions.find(m => m.claimKey === key);
        if (!current || current.claimed) {
          rows.delete(key);
          changed = true;
        }
      }
      if (changed) notify();
    },
  };
}

export type ClaimQueue = ReturnType<typeof createClaimQueue>;
