'use client';

export type VaultKindOption =
  | 'daily'
  | 'minor'
  | 'major'
  | 'resist'
  | 'offline_resist'
  | 'near'
  | 'relapse'
  | 'redemption'
  | 'salve';

export type VaultStatusFilter = 'all' | 'claimed' | 'pending' | 'voided';
export type VaultDatePreset = 'all' | '7d' | '30d' | 'month' | 'custom';

const KIND_CHIPS: Array<{ id: VaultKindOption; label: string }> = [
  { id: 'daily', label: 'يومي' },
  { id: 'minor', label: 'هدف صغير' },
  { id: 'major', label: 'هدف كبير' },
  { id: 'resist', label: 'صدّ هجمة' },
  { id: 'offline_resist', label: 'صمود سابق' },
  { id: 'near', label: 'انزلاق' },
  { id: 'relapse', label: 'انتكاسة' },
  { id: 'redemption', label: 'تعافٍ' },
];

export function VaultLedgerFilterBar({
  searchInput,
  onSearchChange,
  status,
  onStatusChange,
  datePreset,
  onDatePresetChange,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  selectedKinds,
  onToggleKind,
  onClearKinds,
}: {
  searchInput: string;
  onSearchChange: (v: string) => void;
  status: VaultStatusFilter;
  onStatusChange: (v: VaultStatusFilter) => void;
  datePreset: VaultDatePreset;
  onDatePresetChange: (v: VaultDatePreset) => void;
  dateFrom: string;
  onDateFromChange: (v: string) => void;
  dateTo: string;
  onDateToChange: (v: string) => void;
  selectedKinds: VaultKindOption[];
  onToggleKind: (k: VaultKindOption) => void;
  onClearKinds: () => void;
}) {
  return (
    <div className="space-y-2.5 rounded-xl border p-3" style={{ borderColor: 'var(--hairline)' }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          type="search"
          autoComplete="off"
          placeholder="بحث باسم الختم أو المرتبة أو الملاحظة أو اليوم..."
          value={searchInput}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {([
            ['all', 'كل الحالات'],
            ['pending', 'بانتظار الاستلام'],
            ['claimed', 'مستلم'],
            ['voided', 'ملغى'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={status === id} onClick={() => onStatusChange(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {([
          ['all', 'كل التواريخ'],
          ['7d', 'آخر 7 أيام'],
          ['30d', 'آخر 30 يوم'],
          ['month', 'هذا الشهر'],
          ['custom', 'نطاق مخصص'],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={datePreset === id} onClick={() => onDatePresetChange(id)}>
            {label}
          </button>
        ))}
      </div>

      {datePreset === 'custom' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label>
            من تاريخ
            <input dir="ltr" type="date" value={dateFrom} onChange={(e) => onDateFromChange(e.target.value)} />
          </label>
          <label>
            إلى تاريخ
            <input dir="ltr" type="date" value={dateTo} onChange={(e) => onDateToChange(e.target.value)} />
          </label>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={selectedKinds.length === 0} onClick={onClearKinds}>
          كل الأنواع
        </button>
        {KIND_CHIPS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={selectedKinds.includes(c.id)}
            onClick={() => onToggleKind(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}
