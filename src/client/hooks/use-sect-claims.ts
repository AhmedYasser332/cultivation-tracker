'use client';

import { useSyncExternalStore } from 'react';
import { useCultivationData } from '@/client/store/cultivation-provider';

export function useSectClaims(key?: string) {
  const { claimQueue } = useCultivationData();
  // A row subscribes only to its phase. Aggregates observe all transitions.
  const snapshot = () => key ? claimQueue.get(key)?.phase : claimQueue.version();
  useSyncExternalStore(claimQueue.subscribe, snapshot, snapshot);
  return claimQueue;
}
