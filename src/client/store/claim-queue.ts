import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import type { SectMissionEvaluation as Mission } from '@/domain/sect';
import { emitStageEvent } from './stage-events';

export type ClaimOutcome = 'awarded' | 'already_claimed' | 'expired' | 'failed';
export type ClaimPhase = 'expired' | 'queued' | 'sending' | 'retrying' | 'acknowledged' | 'uncertain' | 'failed';
export interface ClaimIntent {
  key: string;
  missionId: string;
  periodType: 'daily' | 'weekly';
  titleAr: string;
  outcome?: ClaimOutcome;
  intent: string;
  phase: ClaimPhase;
  attempts: number;
  error?: string;
}

interface Receipt {
  outcome: ClaimOutcome;
  claimKey: string;
  qiAwarded: number;
  stonesAwarded: number;
  essenceAwarded: number;
  contributionAwarded: number;
}

type Result = { outcome: 'awarded'; receipt: Receipt } | { outcome: Exclude<ClaimOutcome, 'awarded'> };

interface ClaimServices {
  refreshBootstrap: (silent: boolean) => Promise<unknown>;
  playFeedbackSound: () => void;
  pushToast: (message: string, tone: 'warning' | 'success') => void;
  isCurrent: (key: string) => boolean;
}

const backoff = [500, 1500];

export function createClaimQueue(services: ClaimServices) {
  const rows = new Map<string, ClaimIntent>();
  const pending: string[][] = [];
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
    const batch: string[] = [];
    for (const m of missions) {
      if (!canEnqueue(m)) continue;
      rows.set(m.claimKey, {
        key: m.claimKey, missionId: m.id, titleAr: m.titleAr, periodType: m.periodType,
        intent: 'sect-claim:' + m.claimKey, phase: 'queued', attempts: 0,
      });
      batch.push(m.claimKey);
    }
    if (batch.length) {
      pending.push(batch);
      start();
      notify();
    }
  }

  async function send(row: ClaimIntent): Promise<Result> {
    while (true) {
      row = update({ ...row, outcome: undefined, attempts: row.attempts + 1 }, 'sending');
      try {
        const receipt = await apiFetchJson<Receipt>('/api/sect/missions/claim', {
          method: 'POST',
          body: { missionId: row.missionId, periodType: row.periodType, expectedClaimKey: row.key },
          idempotencyIntent: row.intent,
        });
        if (receipt?.outcome !== 'awarded' || receipt.claimKey !== row.key ||
            ![receipt.qiAwarded, receipt.stonesAwarded, receipt.essenceAwarded, receipt.contributionAwarded]
              .every(Number.isSafeInteger)) {
          update({ ...row, outcome: 'failed' }, 'uncertain');
          return { outcome: 'failed' };
        }
        update({ ...row, outcome: 'awarded' }, 'acknowledged');
        return { outcome: 'awarded', receipt };
      } catch (err) {
        const { status, payload, message } = err instanceof ApiRequestError
          ? err : new ApiRequestError(0, { error: 'NETWORK_ERROR' });
        if (status === 401) {
          stopped = true;
          pending.length = 0;
          rows.clear();
          notify();
          return { outcome: 'failed' };
        }
        if (status === 409 && (payload.claimKey == null || payload.claimKey === row.key)) {
          if (payload.error === 'ALREADY_CLAIMED') {
            update({ ...row, outcome: 'already_claimed' }, 'acknowledged');
            return { outcome: 'already_claimed' };
          }
          if (payload.error === 'CLAIM_EXPIRED') {
            update({ ...row, outcome: 'expired' }, 'expired');
            return { outcome: 'expired' };
          }
        }
        const transient = payload.ambiguous || status === 0 || status === 408 || status === 429 || status >= 500;
        const delay = backoff[row.attempts - 1];
        const retryAfterMs = (payload.retryAfterSeconds ?? 0) * 1000;
        if (transient && delay !== undefined && retryAfterMs <= 5_000) {
          row = update(row, 'retrying');
          await new Promise(resolve => setTimeout(resolve, Math.max(delay, retryAfterMs)));
          continue;
        }
        update({ ...row, outcome: 'failed' }, transient ? 'uncertain' : 'failed', message);
        return { outcome: 'failed' };
      }
    }
  }

  async function drain() {
    while (pending.length) {
      const batch = pending.shift()!;
      const counts = { awarded: 0, already_claimed: 0, expired: 0, failed: 0 };
      const deltas = { qi: 0, stones: 0, essence: 0, contribution: 0 };
      for (const key of batch) {
        const result = await send(rows.get(key)!);
        if (stopped) return;
        counts[result.outcome]++;
        if (result.outcome !== 'awarded') continue;
        deltas.qi += result.receipt.qiAwarded;
        deltas.stones += result.receipt.stonesAwarded;
        deltas.essence += result.receipt.essenceAwarded;
        deltas.contribution += result.receipt.contributionAwarded;
      }
      if (counts.awarded) {
        services.playFeedbackSound();
        emitStageEvent('claim', {
          titleAr: batch.length === 1 ? rows.get(batch[0]!)!.titleAr : 'مكافآت الطائفة',
          subtitleAr: 'تم استلام المكافأة', deltas,
        });
      }
      if (batch.length > 1 || !counts.awarded) {
        const summary = [
          counts.awarded && 'تم استلام مكافآت ' + counts.awarded,
          counts.already_claimed && 'سبق استلامها ' + counts.already_claimed,
          counts.expired && 'انتهت مدتها ' + counts.expired,
          counts.failed && 'تعذّر تأكيدها ' + counts.failed,
        ].filter(Boolean).join(' · ');
        services.pushToast(summary, counts.awarded === batch.length ? 'success' : 'warning');
      }
    }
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
