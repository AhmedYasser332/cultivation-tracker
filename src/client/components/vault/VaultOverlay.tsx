'use client';

import { useLayoutEffect, useRef } from 'react';
import { useVaultSession, type Ready, type SessionProps } from '@/client/vault/volatile-store';
import { LiveSeals } from './LiveSeals';
import { PrivateHistory } from './PrivateHistory';
import { SealSettings } from './SealSettings';
import s from './vault.module.css';

const tabs = { live: 'الأختام الحية', analytics: 'السجل والتحليلات', settings: 'إعدادات الأختام' } as const;
const views = { live: LiveSeals, analytics: PrivateHistory, settings: SealSettings };

export default function VaultOverlay(props: SessionProps) {
  const session = useVaultSession(props);
  const { snapshot, activeSubTab, panicHide, notice, offline, loading } = session;
  const root = useRef<HTMLDivElement>(null);
  const hide = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const dialog = root.current!;
    const focus = () => hide.current?.focus({ preventScroll: true });
    const contain = (e: FocusEvent) => { if (!dialog.contains(e.target as Node)) focus(); };
    function trap(e: KeyboardEvent) {
      if (e.key !== 'Tab') return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button,input,select,textarea,summary,[tabindex="0"]'
      )).filter(el => !el.matches(':disabled') && el.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (!dialog.contains(document.activeElement) ||
          document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    }
    focus();
    document.addEventListener('focusin', contain);
    window.addEventListener('keydown', trap, true);
    return () => {
      document.removeEventListener('focusin', contain);
      window.removeEventListener('keydown', trap, true);
    };
  }, []);

  const View = views[activeSubTab];
  return <div ref={root} role="dialog" aria-modal="true" aria-label="أختام الصمود"
    dir="rtl" className={s.root} spellCheck={false}>
    <header className={s.band}>
      <div className={s.wrap}>
        <div className={s.row}>
          <button ref={hide} className={s.hide} onClick={panicHide}>إخفاء</button>
          <h1 className="font-display text-xl font-bold">أختام الصمود</h1>
          {!!snapshot?.wound && <span className="ms-auto text-sm text-(--sky-gold)">
            إجهاد قلب الداو: <bdi dir="ltr">{snapshot.wound}</bdi> نقطة
          </span>}
        </div>
        <nav aria-label="أقسام الأختام">
          {(Object.keys(tabs) as (keyof typeof tabs)[]).map(tab =>
            <button key={tab} aria-pressed={activeSubTab === tab} onClick={() => {
              session.setTab(tab);
              session.notify('');
              root.current?.scrollTo(0, 0);
            }}>{tabs[tab]}</button>)}
        </nav>
      </div>
    </header>
    <div className={s.wrap + ' ' + s.stack}>
      {offline && <p className={s.notice}>انقطع الاتصال. المعروض آخر قراءة، ويتوقف الحفظ حتى عودة الاتصال.</p>}
      {notice && <p role="status" className={s.notice}>{notice}</p>}
      {(offline || notice || !snapshot) && <button disabled={loading || session.busy}
        onClick={() => { session.notify(''); void session.refresh(); }}>{loading ? 'جارٍ التحديث…' : 'تحديث العرض'}</button>}
      {snapshot && <View session={{ ...session, snapshot } satisfies Ready} />}
    </div>
  </div>;
}
