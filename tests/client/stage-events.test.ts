import { afterEach, expect, it, vi } from 'vitest';
import { consumeWorldEvent, emitStageEvent, getLatestUnseenWorldEvent, subscribeStageEvents } from '@/client/store/stage-events';

afterEach(() => {
  const event = getLatestUnseenWorldEvent();
  if (event) consumeWorldEvent(event.key);
  vi.useRealTimers();
});

it('publishes every action synchronously, retaining only the latest until consumed', () => {
  const receive = vi.fn();
  const unsubscribe = subscribeStageEvents(receive);
  const first = emitStageEvent('pill', { titleAr: 'حبة' });
  const second = emitStageEvent('claim', { titleAr: 'مكافأة', deltas: { stones: 25 } });
  unsubscribe();
  expect(receive.mock.calls).toEqual([[first], [second]]);
  consumeWorldEvent(first.key);
  expect(getLatestUnseenWorldEvent()).toEqual(second);
  consumeWorldEvent(second.key);
  expect(getLatestUnseenWorldEvent()).toBeNull();
  emitStageEvent('deed', { titleAr: 'عمل' });
  expect(receive).toHaveBeenCalledTimes(2);
});

it('expires an unseen action after twenty seconds', () => {
  vi.useFakeTimers();
  const action = emitStageEvent('deed', { titleAr: 'عمل' });
  vi.advanceTimersByTime(19999);
  expect(getLatestUnseenWorldEvent()).toBe(action);
  vi.advanceTimersByTime(1);
  expect(getLatestUnseenWorldEvent()).toBeNull();
});
