'use client';

import { useMemo, useState } from 'react';
import type { Ready } from '@/client/vault/volatile-store';
import type { HabitCard, VaultViewMode } from '@/domain/vault/contracts';
import { resources } from '@/domain/vault/rules';
import { ClaimTray, useClaim } from './ClaimTray';
import { CrisisScreen } from './CrisisScreen';
import { PenaltySheet } from './PenaltySheet';
import { SealLayoutBar, type QuickSortKind } from './SealLayoutBar';
import { SealItemView } from './SealCardViews';
import s from './vault.module.css';

function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

function pendingScore(h: HabitCard): number {
  return resources.reduce((sum, k) => sum + h.pending[k], 0);
}

export function LiveSeals({ session }: { session: Ready }) {
  const [screen, setScreen] = useState<'crisis' | 'penalty' | null>(null);
  const [optimisticMode, setOptimisticMode] = useState<VaultViewMode | null>(null);
  const [reordering, setReordering] = useState(false);
  const [draftOrder, setDraftOrder] = useState<string[] | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const { snapshot, selectHabit, setTab, selectedHabitId } = session;
  const active = useMemo(() => snapshot.habits.filter((h) => !h.archivedAt), [snapshot.habits]);
  const viewMode: VaultViewMode = optimisticMode ?? snapshot.viewMode ?? 'cards';

  const orderedActive = useMemo(() => {
    if (!draftOrder) return active;
    const rank = new Map(draftOrder.map((id, idx) => [id, idx]));
    return [...active].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
  }, [active, draftOrder]);

  const orderDirty = useMemo(() => {
    if (!draftOrder) return false;
    const serverIds = active.map((h) => h.id);
    if (draftOrder.length !== serverIds.length) return true;
    return draftOrder.some((id, i) => id !== serverIds[i]);
  }, [active, draftOrder]);

  const current = active.find((h) => h.id === selectedHabitId);
  const claim = useClaim(session);

  if (screen && current) {
    const Screen = screen === 'crisis' ? CrisisScreen : PenaltySheet;
    return <Screen session={session} habit={current} back={() => setScreen(null)} />;
  }

  const handleSelectMode = async (mode: VaultViewMode) => {
    if (mode === viewMode || session.busy) return;
    setOptimisticMode(mode);
    try {
      await session.write({ op: 'layout', viewMode: mode });
    } finally {
      setOptimisticMode(null);
    }
  };

  const handleToggleReorder = () => {
    if (reordering) {
      setReordering(false);
      setDraftOrder(null);
      setDragFrom(null);
      setDragOver(null);
    } else {
      setDraftOrder(active.map((h) => h.id));
      setReordering(true);
    }
  };

  const handleMove = (from: number, to: number) => {
    setDraftOrder((prev) => moveItem(prev ?? active.map((h) => h.id), from, to));
  };

  const handleQuickSort = (kind: QuickSortKind) => {
    const sorted = [...orderedActive].sort((a, b) => {
      if (kind === 'longest') return Date.parse(a.streakStartedAt) - Date.parse(b.streakStartedAt);
      if (kind === 'pending') return pendingScore(b) - pendingScore(a) || a.title.localeCompare(b.title, 'ar');
      return a.title.localeCompare(b.title, 'ar');
    });
    setDraftOrder(sorted.map((h) => h.id));
  };

  const handleSaveOrder = async () => {
    if (!draftOrder || !orderDirty) {
      setReordering(false);
      setDraftOrder(null);
      return;
    }
    const res = await session.write({ op: 'layout', habitOrder: draftOrder });
    if (res) {
      setReordering(false);
      setDraftOrder(null);
      setDragFrom(null);
      setDragOver(null);
    }
  };

  const listClass =
    viewMode === 'grid'
      ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
      : viewMode === 'minimal'
        ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3'
        : viewMode === 'compact'
          ? 'space-y-2'
          : 'space-y-4';

  const cardActions = {
    disabled: session.disabled,
    onClaim: (id: string) => void claim.submit(id),
    onCrisis: (id: string) => {
      selectHabit(id);
      setScreen('crisis');
    },
    onPenalty: (id: string) => {
      selectHabit(id);
      setScreen('penalty');
    },
    onAnalytics: (id: string) => {
      selectHabit(id);
      session.patchView({ activeSubTab: 'analytics', scopeAll: false });
    },
  };

  return (
    <>
      {snapshot.habits.length > 0 && <ClaimTray session={session} claim={claim} />}

      {active.length > 0 && (
        <SealLayoutBar
          viewMode={viewMode}
          onSelectMode={(m) => void handleSelectMode(m)}
          reordering={reordering}
          onToggleReorder={handleToggleReorder}
          orderDirty={orderDirty}
          saving={session.busy}
          onSaveOrder={() => void handleSaveOrder()}
          onCancelOrder={handleToggleReorder}
          onQuickSort={handleQuickSort}
          canReorder={active.length > 1}
        />
      )}

      {!active.length && (
        <section className={s.panel}>
          <h2>ابدأ بخطوة صغيرة</h2>
          <p>اختر ما تريد تركه، ودوّن لنفسك سببًا للثبات. يمكنك ضبط الأهداف قبل البدء.</p>
          <button
            className={s.primary}
            onClick={() => {
              selectHabit(null);
              setTab('settings');
            }}
          >
            إضافة {snapshot.habits.length ? 'ختم جديد' : 'أول ختم'}
          </button>
        </section>
      )}

      {orderedActive.length > 0 && (
        <div className={listClass}>
          {orderedActive.map((h, index) => (
            <SealItemView
              key={h.id}
              habit={h}
              viewMode={viewMode}
              lease={session.lease}
              scaling={snapshot.scaling}
              actions={cardActions}
              reorder={{
                active: reordering,
                index,
                total: orderedActive.length,
                dragging: dragFrom === index,
                dragOver: dragOver === index && dragFrom !== null && dragFrom !== index,
                onMove: handleMove,
                onDragStart: (i) => {
                  setDragFrom(i);
                  setDragOver(i);
                },
                onDragOver: (i) => setDragOver(i),
                onDrop: (to) => {
                  if (dragFrom !== null && dragFrom !== to) handleMove(dragFrom, to);
                  setDragFrom(null);
                  setDragOver(null);
                },
                onDragEnd: () => {
                  setDragFrom(null);
                  setDragOver(null);
                },
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
