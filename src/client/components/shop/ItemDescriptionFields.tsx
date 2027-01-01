import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { ShopVersion } from '@/domain/shop/model';

export function ItemDescriptionFields({ draft, setDraft, titleRef }: {
  draft: ShopVersion;
  setDraft: Dispatch<SetStateAction<ShopVersion>>;
  titleRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="grid grid-cols-1 gap-3">
      <label className="text-xs">
        <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
          اسم العنصر (1–120 حرفاً)
        </span>
        <input
          ref={titleRef}
          type="text"
          maxLength={120}
          value={draft.title}
          onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
          placeholder="مثال: جلسة قهوة مختصة + دفعة تشي"
          className="tap-target w-full rounded-xl border px-3 py-2 text-sm"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        />
      </label>

      <label className="text-xs">
        <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
          وصف مختصر (اختياري)
        </span>
        <textarea
          rows={2}
          maxLength={400}
          value={draft.description}
          onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
          placeholder="اشرح متى تستخدم هذا العنصر أو الغرض منه..."
          className="w-full rounded-xl border px-3 py-2 text-sm"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink)',
          }}
        />
      </label>
    </div>
  );
}
