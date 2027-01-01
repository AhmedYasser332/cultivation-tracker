'use client';

import { useId, useState, useEffect } from 'react';
import { useCultivationData, useCultivationUi } from '@/client/store/cultivation-provider';
import { APP_TABS } from '@/domain/shortcuts';
import { matchesArabicQuery } from '@/domain/i18n/ar';
import { SETTINGS_SECTIONS } from '../settings/settings-nav-config';
import { AppDialog } from './AppDialog';

interface Command {
  label: string;
  keywords: string;
  run: () => void;
  disabled?: boolean;
}

const tabs = ['المحراب', 'العالم الداخلي', 'قاعة الطائفة', 'المتجر', 'السجل', 'الإعدادات'];
const synonyms = ['home', 'inner world', 'sect hall', 'store', 'history', 'preferences'];
const sections = {
  connectors: 'sources sync', gate: 'novel economy البوابة والاقتصاد', appearance: 'theme sound font',
  seclusion: 'focus', sect_tribulation: 'sect tribulation', inner_world: 'inner world', realms_backup: 'ranks backup',
};

export function CommandPalette() {
  const { navigateTo, setOverlay, setAtlasOpen, openShopInventory } = useCultivationUi();
  const { triggerSync, syncing, isOffline } = useCultivationData();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const id = useId();
  const close = () => setOverlay(null);
  const commands: Command[] = [
    ...APP_TABS.map(({ id }, i) => ({
      label: tabs[i]!, keywords: id + ' ' + synonyms[i], run: () => navigateTo({ tab: id }),
    })),
    { label: 'المخزن', keywords: 'inventory shop', run: openShopInventory },
    { label: 'مزامنة الآن', keywords: 'sync now', disabled: syncing || isOffline, run: () => void triggerSync() },
    { label: 'تسجيل جلسة يدوية', keywords: 'manual session', disabled: isOffline, run: () => setOverlay('manual') },
    { label: 'منتقي الثيمات (12)', keywords: 'themes picker', run: () => setOverlay('themes') },
    { label: 'أطلس المراتب', keywords: 'atlas ranks', run: () => setAtlasOpen(true) },
    { label: 'مركز تشخيص المزامنة', keywords: 'diagnostics sync', run: () => setOverlay('diagnostics') },
    { label: 'اختصارات لوحة المفاتيح', keywords: 'keyboard shortcuts help', run: () => setOverlay('shortcuts') },
    ...SETTINGS_SECTIONS.map(sec => ({
      label: 'الإعدادات · ' + sec.navLabelAr,
      keywords: [sec.key, sections[sec.key], sec.keywords, sec.subtitleAr, 'settings'].join(' '),
      run: () => navigateTo({ tab: 'settings', settingsSection: sec.key }),
    })),
  ];
  const results = commands.filter(item => matchesArabicQuery(item.label + ' ' + item.keywords, query));
  const selected = results[index]?.disabled ? results.findIndex(item => !item.disabled) : index;
  useEffect(() => {
    document.getElementById(id + '-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [id, selected, query]);

  function execute(item?: Command) {
    if (!item || item.disabled) return;
    close();
    item.run();
  }

  return (
    <AppDialog open title="لوحة الأوامر" onClose={close}>
      <input data-command-palette data-initial-focus role="combobox" aria-expanded="true" aria-controls={id}
        aria-activedescendant={results[selected] ? id + '-' + selected : undefined}
        className="tap-target sticky top-0 z-10 w-full rounded-xl border border-(--hairline) bg-(--surface) px-3"
        aria-label="البحث عن أمر" placeholder="ابحث عن صفحة أو إجراء…" value={query}
        onChange={e => { setQuery(e.target.value); setIndex(0); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); execute(results[selected]); }
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const step = e.key === 'ArrowDown' ? 1 : -1;
          for (let i = 1; i <= results.length; i++) {
            const next = (selected + i * step + results.length) % results.length;
            if (!results[next]?.disabled) { setIndex(next); break; }
          }
        }} />
      <div id={id} role="listbox" aria-label="الأوامر" className="mt-2 space-y-1">
        {results.map((item, i) => (
          <button key={item.label} id={id + '-' + i} role="option" aria-selected={selected === i}
            disabled={item.disabled} tabIndex={-1} onClick={() => execute(item)}
            className="tap-target w-full scroll-mt-14 rounded-xl px-3 text-start text-sm hover:bg-(--surface) aria-selected:bg-(--jade-wash) aria-selected:text-(--jade) disabled:opacity-50">
            {item.label}
          </button>
        ))}
      </div>
      {!results.length && <p role="status">لا توجد أوامر مطابقة</p>}
    </AppDialog>
  );
}
