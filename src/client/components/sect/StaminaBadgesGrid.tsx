'use client';

import { IconCheck, IconLock } from '@/client/components/icons';
import type { StaminaBadgeStatus } from '@/domain/gamification';

export function StaminaBadgesGrid({ badges }: { badges: StaminaBadgeStatus[] }) {
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return (
    <section
      className="space-y-3 rounded-2xl border p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--hairline)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
            أوسمة الجلد والانضباط
          </h3>
          <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
            تُفتح تلقائياً عند بلوغ محطات التركيز المتواصل والانضباط
          </p>
        </div>
        <span
          className="tabular rounded-full px-2.5 py-0.5 text-xs font-bold"
          style={{ background: 'var(--jade-wash)', color: 'var(--jade)' }}
        >
          <bdi dir="ltr">
            {unlockedCount}/{badges.length}
          </bdi>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className="flex items-start gap-2.5 rounded-xl border p-3"
            style={{
              background: badge.unlocked ? 'var(--jade-wash)' : 'var(--surface)',
              borderColor: badge.unlocked ? 'var(--jade-border)' : 'var(--hairline)',
              opacity: badge.unlocked ? 1 : 0.72,
            }}
          >
            <div
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
              style={{
                background: badge.unlocked ? 'var(--jade)' : 'var(--surface-lift)',
                color: badge.unlocked ? 'var(--jade-contrast)' : 'var(--ink-muted)',
              }}
            >
              {badge.unlocked ? <IconCheck size={14} /> : <IconLock size={13} />}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                {badge.titleAr}
              </div>
              <div className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--ink-muted)' }}>
                {badge.descriptionAr}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
