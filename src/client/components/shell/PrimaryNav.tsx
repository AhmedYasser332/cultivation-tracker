'use client';

import { useLayoutEffect, useRef } from 'react';
import { IconBook, IconCompass, IconGlobe, IconScroll, IconShield, IconSliders } from '../icons';
import { useCultivationNavigation, useCultivationData } from '@/client/store/cultivation-provider';
import { useSectClaims } from '@/client/hooks/use-sect-claims';
import { APP_TABS } from '@/domain/shortcuts';
import { prewarmCultivatorStage } from '../inner-world/stage/prewarm';

const icons = {
  sanctum: IconCompass, world: IconGlobe, sect: IconShield,
  shop: IconBook, ledger: IconScroll, settings: IconSliders,
};

export function PrimaryNav({ variant }: { variant: 'inline' | 'dock' }) {
  const { activeTab, setActiveTab } = useCultivationNavigation();
  const { data } = useCultivationData();
  const queue = useSectClaims();
  const claimable = data?.sectSnapshot?.missions.filter(queue.canEnqueue).length ?? 0;
  const dock = variant === 'dock';

  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = nav.current;
    if (!dock || !el) return;
    const root = document.documentElement.style;
    const measure = () => root.setProperty('--dock-height', el.offsetHeight + 'px');
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty('--dock-height');
    };
  }, [dock]);

  return (
    <nav ref={nav} aria-label="التنقل الرئيسي" dir="rtl"
      className={dock
        ? 'fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-(--sky-border) bg-(--sky-bg) px-[12px] pt-1 pb-[calc(4px+env(safe-area-inset-bottom))]'
        : 'flex min-w-0 flex-1 justify-start gap-0.5 ps-2'}>
      {APP_TABS.map(({ id, label }, i) => {
        const Icon = icons[id];
        const active = activeTab === id;
        const count = id === 'sect' ? claimable : id === 'settings' ? data?.pendingCoolingOff.length : 0;
        return (
          <button key={id} type="button" tabIndex={active ? 0 : -1}
            aria-current={active ? 'page' : undefined} aria-keyshortcuts={String(i + 1)}
            onClick={() => setActiveTab(id)}
            onPointerEnter={id === 'world' ? prewarmCultivatorStage : undefined}
            onFocus={id === 'world' ? prewarmCultivatorStage : undefined}
            onKeyDown={event => {
              if (event.repeat || event.nativeEvent.isComposing || event.metaKey || event.altKey || event.ctrlKey) return;
              const n = APP_TABS.length;
              const move: Record<string, number> = {
                ArrowLeft: (i + 1) % n, ArrowRight: (i + n - 1) % n, Home: 0, End: n - 1,
              };
              const index = move[event.key];
              if (index === undefined) return;
              event.preventDefault();
              const target = event.currentTarget.parentElement?.querySelectorAll('button')[index];
              setActiveTab(APP_TABS[index]!.id);
              target?.focus({ preventScroll: true });
            }}
            className={`tap-target relative flex items-center justify-center gap-1 rounded-xl font-semibold transition-colors hover:bg-(--sky-surface)
              ${dock ? 'min-h-[56px] flex-col py-1 text-[.71rem] leading-tight' : 'px-1 text-xs xl:px-2 xl:text-sm'}
              ${active ? 'bg-(--sky-surface) text-(--sky-ink) shadow-[inset_0_-2px_var(--sky-gold)]' : 'text-(--sky-muted)'}`}>
            <Icon size={17} className={`${dock ? '' : 'hidden 2xl:block'} ${active ? 'text-(--sky-gold)' : ''}`} />
            <span className="min-w-0">{label}</span>
            {!dock && <kbd aria-hidden="true" className="hidden 2xl:block rounded border border-(--sky-border) px-1 text-[10px]">{i + 1}</kbd>}
            {!!count && <span className={`min-w-4 rounded-full bg-(--sky-gold) px-1 text-[10px] font-bold leading-4 text-(--sky-bg) ${dock ? 'absolute end-1 top-1' : 'ms-0.5'}`}>{count}</span>}
          </button>
        );
      })}
    </nav>
  );
}
