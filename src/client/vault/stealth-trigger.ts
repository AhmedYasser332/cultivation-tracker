export function createTapCounter({ required, windowMs }: { required: number; windowMs: number }) {
  const times: number[] = [];
  const reset = () => { times.length = 0; };
  return {
    reset,
    size() { return times.length; },
    tap(now = performance.now()) {
      if (times.length && now < times[times.length - 1]!) reset();
      while (times.length && now - times[0]! > windowMs) times.shift();
      times.push(now);
      if (times.length < required) return false;
      reset();
      return true;
    },
  };
}

export interface LongPressOptions<E = Event> {
  holdMs: number;
  maxDriftPx: number;
  onTrigger: (event: E) => void;
}

/**
 * Pure single-pointer silent long-press controller for mobile stealth entry.
 * Cancels cleanly on multi-touch, drag beyond maxDriftPx, pointer up/cancel, or external cancel().
 * Exposes consumeTriggered() so the trailing click after pointerup never reopens Atlas.
 */
export function createLongPressController<E = Event>({
  holdMs,
  maxDriftPx,
  onTrigger,
}: LongPressOptions<E>) {
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let triggered = false;
  let pendingEvent: E | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const cancel = () => {
    clearTimer();
    activePointerId = null;
    pendingEvent = null;
  };

  return {
    start(pointerId: number, x: number, y: number, nativeEvent: E) {
      // Multi-touch cancels any active long-press
      if (activePointerId !== null && activePointerId !== pointerId) {
        cancel();
        return;
      }
      clearTimer();
      activePointerId = pointerId;
      startX = x;
      startY = y;
      triggered = false;
      pendingEvent = nativeEvent;
      timer = setTimeout(() => {
        timer = null;
        if (activePointerId === null || pendingEvent === null) return;
        const ev = pendingEvent;
        activePointerId = null;
        pendingEvent = null;
        triggered = true;
        onTrigger(ev);
      }, holdMs);
    },
    move(pointerId: number, x: number, y: number) {
      if (activePointerId === null || activePointerId !== pointerId) return;
      if (Math.hypot(x - startX, y - startY) > maxDriftPx) {
        cancel();
      }
    },
    end(pointerId: number) {
      if (activePointerId === pointerId) cancel();
    },
    cancel,
    consumeTriggered() {
      if (!triggered) return false;
      triggered = false;
      return true;
    },
  };
}

type Shortcut = Pick<KeyboardEvent, 'altKey' | 'shiftKey' | 'code' | 'repeat' | 'isComposing' | 'target'> & {
  ctrlKey?: boolean;
};

export function isStealthShortcut(ev: Shortcut) {
  const target = ev.target as HTMLElement | null;
  const chord = ev.altKey && (ev.shiftKey || Boolean(ev.ctrlKey));
  return chord && ev.code === 'KeyH' && !ev.repeat && !ev.isComposing &&
    !target?.isContentEditable && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '');
}
