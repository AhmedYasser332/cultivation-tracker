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

type Shortcut = Pick<KeyboardEvent, 'altKey' | 'shiftKey' | 'code' | 'repeat' | 'isComposing' | 'target'> & {
  ctrlKey?: boolean;
};

export function isStealthShortcut(ev: Shortcut) {
  const target = ev.target as HTMLElement | null;
  const chord = ev.altKey && (ev.shiftKey || Boolean(ev.ctrlKey));
  return chord && ev.code === 'KeyH' && !ev.repeat && !ev.isComposing &&
    !target?.isContentEditable && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '');
}
