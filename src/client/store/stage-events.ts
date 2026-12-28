'use client';

import type { StageActionDeltas, StageActionKind, StageEvent } from '@/client/components/inner-world/stage/recipes';

export interface StageActionEvent extends StageEvent {
  titleAr: string;
  subtitleAr?: string;
  deltas?: StageActionDeltas;
}

const subscribers = new Set<(event: StageActionEvent) => void>();
let serial = 0;
let unseen: StageActionEvent | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;
const lifetime = 20_000;

export function emitStageEvent(kind: StageActionKind, detail: Omit<StageActionEvent, 'kind' | 'atMs' | 'key'>) {
  const event = { ...detail, kind, key: ++serial, atMs: Date.now() };
  unseen = event;
  clearTimeout(expiry);
  expiry = setTimeout(() => consumeWorldEvent(event.key), lifetime);
  for (const receive of subscribers) receive(event);
  return event;
}

export function subscribeStageEvents(receive: (event: StageActionEvent) => void) {
  subscribers.add(receive);
  return () => { subscribers.delete(receive); };
}

export function getLatestUnseenWorldEvent() {
  if (unseen && Date.now() - unseen.atMs >= lifetime) consumeWorldEvent(unseen.key);
  return unseen;
}

export function consumeWorldEvent(key: number) {
  if (unseen?.key !== key) return;
  clearTimeout(expiry);
  unseen = null;
}
