import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTapCounter, isStealthShortcut } from '@/client/vault/stealth-trigger';
import { createLease } from '@/client/vault/lease';
import { createTransport } from '@/client/vault/transport';
import { instants } from '@/client/vault/time';

const counter = () => createTapCounter({ required: 7, windowMs: 3500 });
const iso = (ms: number) => new Date(ms).toISOString();
const grant = { serverNow: iso(0), expiresAt: iso(180000), lease: 'a'.repeat(43) };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('rank activation', () => {
  it('fires once on tap seven including the window boundary, and starts fresh', () => {
    const taps = counter();
    for (let i = 0; i < 6; i++) expect(taps.tap(i * 500)).toBe(false);
    expect(taps.tap(3500)).toBe(true);
    expect(taps.tap(3501)).toBe(false);
  });

  it('drops expired taps and clears pending taps on reset', () => {
    const taps = counter();
    taps.tap(0);
    for (let i = 0; i < 6; i++) expect(taps.tap(3501 + i)).toBe(false);
    taps.reset();
    expect(taps.tap(3507)).toBe(false);
    expect(taps.tap(100)).toBe(false);
  });

  it('requires the chord and excludes editable targets, IME and repeats', () => {
    const key = { code: 'KeyH', altKey: true, shiftKey: true, ctrlKey: false, repeat: false, isComposing: false, target: null };
    expect(isStealthShortcut(key)).toBe(true);
    expect(isStealthShortcut({ ...key, shiftKey: false, ctrlKey: true })).toBe(true);
    for (const flag of [{ repeat: true }, { isComposing: true }, { shiftKey: false }, { altKey: false }, { altKey: false, ctrlKey: true }, { code: 'KeyJ' }]) {
      expect(isStealthShortcut({ ...key, ...flag })).toBe(false);
    }
    for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { isContentEditable: true }]) {
      expect(isStealthShortcut({ ...key, target: Object.assign(new EventTarget(), target) })).toBe(false);
    }
  });
});

function setup() {
  vi.useFakeTimers();
  vi.stubGlobal('BroadcastChannel', undefined);
  const hide = vi.fn(), close = vi.fn();
  const touch = vi.fn(async () => ({ expiresAt: iso(performance.now() + 180000) }));
  const lease = createLease({ hide, close, touch, visible: () => true });
  lease.accept(grant);
  return { lease, hide, close, touch };
}

describe('volatile lease', () => {
  it('invalidates the generation, aborts and closes only once on lock', () => {
    const { lease, hide, close } = setup();
    const generation = lease.generation;
    lease.lock();
    lease.lock();
    expect(lease.current(generation)).toBe(false);
    expect(lease.generation).toBe(generation + 1);
    expect(lease.signal.aborted).toBe(true);
    expect(lease.token).toBe('');
    expect(hide).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith(grant.lease);
  });

  it('locks exactly after 180 seconds without a running visible crisis', async () => {
    const { hide, touch } = setup();
    await vi.advanceTimersByTimeAsync(179999);
    expect(hide).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(hide).toHaveBeenCalledOnce();
    expect(touch).not.toHaveBeenCalled();
  });

  it('coalesces input into a trailing touch and keeps idle time tied to real interaction', async () => {
    const { lease, hide, touch } = setup();
    lease.interact();
    await vi.advanceTimersByTimeAsync(10000);
    lease.interact();
    await vi.advanceTimersByTimeAsync(19999);
    expect(touch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(touch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(160000);
    expect(hide).toHaveBeenCalledOnce();
  });

  it('suspends idle for a visible crisis and stops heartbeats at due plus two minutes', async () => {
    const { lease, hide, touch } = setup();
    lease.showCrisis(iso(600000));
    await vi.advanceTimersByTimeAsync(719999);
    expect(hide).not.toHaveBeenCalled();
    expect(touch).toHaveBeenCalledTimes(24);
    await vi.advanceTimersByTimeAsync(120001);
    expect(hide).toHaveBeenCalledOnce();
    expect(touch).toHaveBeenCalledTimes(24);
  });

  it('ends the exemption when leaving the crisis and enforces the absolute hour', async () => {
    const first = setup();
    first.lease.showCrisis(iso(600000));
    await vi.advanceTimersByTimeAsync(181000);
    first.lease.showCrisis(null);
    expect(first.hide).toHaveBeenCalledOnce();
    const second = setup();
    second.lease.showCrisis(iso(4000000));
    await vi.advanceTimersByTimeAsync(3600000);
    expect(second.hide).toHaveBeenCalledOnce();
  });

  it('never renews a hidden crisis or sends private fields to other tabs', () => {
    const postMessage = vi.fn();
    vi.stubGlobal('BroadcastChannel', class { postMessage = postMessage; close() {} });
    const touch = vi.fn();
    let visible = true;
    const lease = createLease({ hide: vi.fn(), close: vi.fn(), touch, visible: () => visible });
    lease.accept(grant);
    visible = false;
    lease.showCrisis(iso(600000));
    expect(touch).not.toHaveBeenCalled();
    expect(postMessage.mock.calls).toEqual([[{ type: 'lock' }]]);
  });
});

describe('private transport', () => {
  it('reuses a volatile intent only for an uncertain retry and validates the receipt', async () => {
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('BroadcastChannel', undefined);
    const empty = { qi: 0, stones: 0, essence: 0, contribution: 0 };
    const receipt = { paid: empty, appliedOffsets: empty, bucketCount: 0 };
    const request = vi.fn().mockResolvedValueOnce(Response.json(grant))
      .mockRejectedValueOnce(new Error()).mockResolvedValueOnce(Response.json(receipt))
      .mockResolvedValueOnce(Response.json({ ...receipt, extra: true }))
      .mockResolvedValueOnce(Response.json({ closed: true }));
    vi.stubGlobal('fetch', request);
    const client = createTransport(vi.fn());
    await client.open();
    const claim = { op: 'claim', habitId: null, through: grant.serverNow, attest: true } as const;
    await expect(client.write(claim)).rejects.toThrow();
    expect(await client.write(claim)).toEqual(receipt);
    await expect(client.write(claim)).rejects.toThrow();
    const keys = request.mock.calls.slice(1).map(([, init]) => init.headers['Idempotency-Key']);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[1]);
    client.lease.lock();
  });
  it('discards an in-flight response after panic and closes with the captured lease', async () => {
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('BroadcastChannel', undefined);
    let finish!: (r: Response) => void;
    const request = vi.fn().mockResolvedValueOnce(Response.json(grant))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(Response.json({ closed: true }));
    vi.stubGlobal('fetch', request);
    const client = createTransport(vi.fn());
    expect(await client.open()).toBe(true);
    const late = client.read({ op: 'snapshot' });
    client.lease.lock();
    finish(Response.json({}));
    expect(await late).toBeUndefined();
    expect(request).toHaveBeenLastCalledWith('/api/vault/close', expect.objectContaining({
      keepalive: true, credentials: 'same-origin', headers: expect.objectContaining({ 'X-Vault-Lease': grant.lease }),
    }));
  });

  it.each([401, 403])('locks immediately on %i', async status => {
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('BroadcastChannel', undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(grant))
      .mockResolvedValue(new Response(null, { status })));
    const hide = vi.fn();
    const client = createTransport(hide);
    await client.open();
    expect(await client.read({ op: 'snapshot' })).toBeUndefined();
    expect(hide).toHaveBeenCalledOnce();
  });
});

it('rejects a skipped local time and distinguishes both offsets during a fold', () => {
  expect(instants('2026-03-08T02:30', 'America/New_York')).toEqual([]);
  expect(instants('2026-11-01T01:30', 'America/New_York').map(x => x.offsetMinutes)).toEqual([-240, -300]);
});
