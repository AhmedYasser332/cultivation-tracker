const channelName = 'ct_vault_lock_signal';
const interval = 30_000;
const ttl = 180_000;

export function broadcastLock() {
  try {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage({ type: 'lock' });
    channel.close();
  } catch { /* Restricted browser context. Local locking is unconditional. */ }
}

export function listenForLock(lock: () => void) {
  try {
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = event => { if (event.data?.type === 'lock') lock(); };
    return () => channel.close();
  } catch { return () => {}; }
}

type Grant = { lease: string; serverNow: string; expiresAt: string };
type Hooks = {
  hide: () => void;
  touch: () => Promise<{ expiresAt: string } | undefined>;
  close: (token: string) => void;
  visible?: () => boolean;
};

export function createLease({ hide, touch, close, visible = () => !document.hidden }: Hooks) {
  const controller = new AbortController();
  let generation = 0;
  let token = '';
  let expiresAt = 0;
  let absolute = 0;
  let serverOffsetMs = 0;
  let idleAt = 0;
  let crisisUntil = 0;
  let lastTouch = -Infinity;
  let trailing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = () => performance.now() + serverOffsetMs;
  const current = (id: number) => generation === id && !controller.signal.aborted;

  function lock(broadcast = true) {
    if (controller.signal.aborted) return;
    const captured = token;
    token = '';
    generation++;
    clearTimeout(timer);
    controller.abort();
    hide();
    if (broadcast) broadcastLock();
    if (captured) close(captured);
  }

  async function renew() {
    const id = generation;
    try {
      const result = await touch();
      if (!current(id) || !result) return;
      expiresAt = Math.max(expiresAt, Date.parse(result.expiresAt));
      schedule();
    } catch { /* Network failure cannot extend the last confirmed lease. */ }
  }

  function schedule() {
    clearTimeout(timer);
    if (!token) return;
    const time = now();
    const running = time < crisisUntil && visible();
    const deadline = Math.min(expiresAt, running ? crisisUntil : idleAt);
    const perf = performance.now();
    if (perf >= absolute) return lock();
    if (!visible() || time >= deadline) return lock();
    if ((trailing || running) && perf - lastTouch >= interval) {
      lastTouch = perf;
      trailing = false;
      void renew();
    }
    const next = trailing || running ? interval - (perf - lastTouch) : Infinity;
    timer = setTimeout(schedule, Math.max(1, Math.ceil(Math.min(next, deadline - time, absolute - perf))));
  }

  return {
    lock, now, current, signal: controller.signal,
    get generation() { return generation; },
    get token() { return token; },
    accept(grant: Grant) {
      if (controller.signal.aborted || token) return false;
      token = grant.lease;
      serverOffsetMs = Date.parse(grant.serverNow) - performance.now();
      absolute = performance.now() + 3_600_000;
      idleAt = Date.parse(grant.serverNow) + ttl;
      expiresAt = Date.parse(grant.expiresAt);
      schedule();
      return !!token;
    },
    calibrate(serverNow: string) {
      serverOffsetMs = Date.parse(serverNow) - performance.now();
      schedule();
    },
    interact() {
      if (!token) return;
      if (now() >= idleAt && now() >= crisisUntil) return lock();
      idleAt = now() + ttl;
      // Coalesce bursts into one trailing renewal even if interaction stops.
      trailing = true;
      schedule();
    },
    showCrisis(dueAt: string | null) {
      crisisUntil = dueAt ? Date.parse(dueAt) + 120_000 : 0;
      schedule();
    },
  };
}

export type Lease = ReturnType<typeof createLease>;
