import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClaimQueue } from '@/client/store/claim-queue';
import { emitStageEvent } from '@/client/store/stage-events';
import type { SectMissionEvaluation as Mission } from '@/domain/sect';

vi.mock('@/client/store/stage-events', () => ({ emitStageEvent: vi.fn() }));

function mission(id: string): Mission {
  return {
    id, claimKey: 'daily:2026-12-28:' + id, periodType: 'daily', periodKey: '2026-12-28',
    titleAr: id, descriptionAr: '', currentValue: 1, targetValue: 1, unitAr: '',
    completed: true, claimed: false, rewards: { qi: 10, stones: 2, essence: 1, contribution: 3 },
  };
}

const response = (status = 200, body = {}) => Response.json(body, { status });
function award(id: string) {
  return response(200, {
    outcome: 'awarded', claimKey: mission(id).claimKey,
    qiAwarded: 0, stonesAwarded: 7, essenceAwarded: 4, contributionAwarded: 6,
  });
}
const request = vi.fn<typeof fetch>();
function setup() {
  const refreshBootstrap = vi.fn<() => Promise<void>>(async () => {});
  const playFeedbackSound = vi.fn();
  const pushToast = vi.fn();
  const queue = createClaimQueue({ refreshBootstrap, playFeedbackSound, pushToast, isCurrent: () => true });
  return { queue, refreshBootstrap, playFeedbackSound, pushToast };
}

function sentIds() {
  return request.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).missionId);
}

beforeEach(() => {
  vi.useFakeTimers();
  const storage = new Map<string, string>();
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (k: string) => storage.get(k),
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
    location: { pathname: '/', search: '', replace: vi.fn() },
  });
  vi.stubGlobal('fetch', request);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('sect mission claim queue', () => {
  it('reserves five rapid clicks synchronously and drains one at a time with one refresh', async () => {
    const { queue, refreshBootstrap, playFeedbackSound } = setup();
    let active = 0;
    let peak = 0;
    request.mockImplementation(async (_, options) => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 20));
      active--;
      return award(JSON.parse(String(options?.body)).missionId);
    });
    const missions = ['a', 'b', 'c', 'd', 'e'].map(mission);
    missions.forEach(queue.enqueueClaim);
    queue.enqueueClaim(mission('b'));
    expect(missions.map(m => queue.get(m.claimKey)?.phase)).toEqual(Array(5).fill('queued'));
    await vi.advanceTimersByTimeAsync(1);
    expect(queue.get(mission('a').claimKey)?.phase).toBe('sending');
    queue.enqueueClaim(mission('a'));
    expect(refreshBootstrap).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(peak).toBe(1);
    expect(sentIds()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(request.mock.calls[0]?.[0]).toBe('/api/sect/missions/claim');
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({ missionId: 'a', periodType: 'daily', expectedClaimKey: mission('a').claimKey });
    expect(playFeedbackSound).toHaveBeenCalledTimes(5);
    expect(emitStageEvent).toHaveBeenCalledTimes(5);
    expect(emitStageEvent).toHaveBeenCalledWith('claim', expect.objectContaining({
      deltas: { qi: 0, stones: 7, essence: 4, contribution: 6 },
    }));
    expect(refreshBootstrap).toHaveBeenCalledExactlyOnceWith(true);
    expect(queue.hasActive()).toBe(false);
    queue.reconcile(missions);
    expect(queue.canEnqueue(mission('a'))).toBe(false);
    queue.reconcile(missions.map(m => ({ ...m, claimed: true })));
    expect(queue.get(mission('a').claimKey)).toBeUndefined();
  });

  it('keeps the UUID across 503 and network retries, rolls back just the 400 row and continues', async () => {
    const { queue, pushToast, refreshBootstrap } = setup();
    request.mockResolvedValueOnce(response(503)).mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(award('a')).mockResolvedValueOnce(response(400))
      .mockResolvedValueOnce(response(409, { error: 'ALREADY_CLAIMED' }));
    queue.enqueueClaimAll(['a', 'b', 'c'].map(mission));
    await vi.advanceTimersByTimeAsync(499);
    expect(queue.get(mission('a').claimKey)?.phase).toBe('retrying');
    expect(sentIds()).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1500);
    expect(sentIds()).toEqual(['a', 'a']);
    await vi.runAllTimersAsync();
    expect(sentIds()).toEqual(['a', 'a', 'a', 'b', 'c']);
    const keys = request.mock.calls.map(([, options]) => new Headers(options?.headers).get('Idempotency-Key'));
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys.slice(0, 3)).size).toBe(1);
    expect(keys[3]).not.toEqual(keys[0]);
    expect(queue.get(mission('a').claimKey)?.phase).toBe('acknowledged');
    expect(queue.get(mission('b').claimKey)?.phase).toBe('failed');
    expect(queue.canEnqueue(mission('b'))).toBe(true);
    expect(queue.get(mission('c').claimKey)?.phase).toBe('acknowledged');
    expect(pushToast).toHaveBeenCalledWith(expect.any(String), 'warning');
    expect(refreshBootstrap).toHaveBeenCalledTimes(1);
  });

  it('summarizes all outcomes once and celebrates only confirmed server amounts', async () => {
    const { queue, pushToast, playFeedbackSound } = setup();
    request.mockResolvedValueOnce(award('a'))
      .mockResolvedValueOnce(response(409, { error: 'ALREADY_CLAIMED' }))
      .mockResolvedValueOnce(response(409, { error: 'CLAIM_EXPIRED' }))
      .mockResolvedValueOnce(response(200, {}));
    const missions = ['a', 'b', 'c', 'd'].map(mission);
    queue.enqueueClaimAll(missions);
    await vi.runAllTimersAsync();
    expect(missions.map(m => queue.get(m.claimKey)?.outcome)).toEqual(['awarded','already_claimed','expired','failed']);
    expect(playFeedbackSound).toHaveBeenCalledTimes(1);
    expect(emitStageEvent).toHaveBeenCalledExactlyOnceWith('claim', expect.objectContaining({
      deltas: { qi: 0, stones: 7, essence: 4, contribution: 6 },
    }));
    expect(pushToast).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/سبق.*انتهت.*تعذّر/), 'warning');
  });

  it('freezes display order, skipping pending, duplicate, incomplete and claimed keys', async () => {
    const { queue } = setup();
    request.mockImplementation(async () => response());
    const order = ['d', 'c', 'b', 'a', 'd'].map(mission);
    queue.enqueueClaim(mission('b'));
    queue.enqueueClaimAll([...order, { ...mission('e'), claimed: true }, { ...mission('f'), completed: false }]);
    order.reverse();
    order.forEach(m => { m.id = 'changed'; });
    await vi.runAllTimersAsync();
    expect(sentIds()).toEqual(['b', 'd', 'c', 'a']);
  });

  it('respects retry-after and holds an uncertain row after two retries', async () => {
    const { queue } = setup();
    request.mockImplementation(async () => response(429, { retryAfterSeconds: 3 }));
    queue.enqueueClaim(mission('a'));
    await vi.advanceTimersByTimeAsync(5999);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.runAllTimersAsync();
    expect(request).toHaveBeenCalledTimes(3);
    expect(queue.get(mission('a').claimKey)?.phase).toBe('uncertain');
  });

  it('rechecks arrivals during refresh and stops on auth failure', async () => {
    const { queue, refreshBootstrap } = setup();
    refreshBootstrap.mockImplementationOnce(async () => queue.enqueueClaimAll(['b', 'c'].map(mission)));
    request.mockResolvedValueOnce(response()).mockResolvedValueOnce(response(401));
    queue.enqueueClaim(mission('a'));
    await vi.runAllTimersAsync();
    expect(sentIds()).toEqual(['a', 'b']);
    expect(queue.hasActive()).toBe(false);
    expect(queue.canEnqueue(mission('c'))).toBe(false);
    expect(queue.get(mission('c').claimKey)).toBeUndefined();
  });
});
