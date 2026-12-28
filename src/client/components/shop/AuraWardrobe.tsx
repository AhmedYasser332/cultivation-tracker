'use client';

import { useState } from 'react';
import { apiFetchJson } from '@/client/api/client';
import { IconCheck, IconSparkles } from '@/client/components/icons';
import { PRESET_DAO_TITLES } from '@/domain/pavilion';
import { AURA_META } from './shop-labels';

type AuraCode = keyof typeof AURA_META;

interface Props {
  ownedAuras: string[];
  equippedAura: string | null;
  daoTitleUnlocked: boolean;
  equippedDaoTitle: string | null;
  isOffline: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
}

export function AuraWardrobe({
  ownedAuras,
  equippedAura,
  daoTitleUnlocked,
  equippedDaoTitle,
  isOffline,
  onRefresh,
  onToast,
}: Props) {
  const [busyAura, setBusyAura] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState(equippedDaoTitle ?? '');
  const [savingTitle, setSavingTitle] = useState(false);

  async function handleEquipAura(code: AuraCode | null) {
    if (busyAura || isOffline) return;
    setBusyAura(code ?? 'none');
    try {
      await apiFetchJson('/api/shop/aura', {
        method: 'PATCH',
        body: { code },
        idempotencyIntent: `shop_aura:${code ?? 'none'}`,
      });
      onToast(
        code ? `تم تجهيز هالة «${AURA_META[code].titleAr}» على الصاقل ثلاثي الأبعاد` : 'تم إخفاء الهالة',
        'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذر تبديل الهالة', 'danger');
    } finally {
      setBusyAura(null);
    }
  }

  async function handleSaveTitle(nextTitle: string | null) {
    if (savingTitle || isOffline) return;
    setSavingTitle(true);
    try {
      await apiFetchJson('/api/account/title', {
        method: 'PATCH',
        body: { title: nextTitle },
      });
      setTitleInput(nextTitle ?? '');
      onToast(nextTitle ? `تم اعتماد اللقب: ${nextTitle}` : 'تمت إزالة اللقب المخصص', 'success');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذر حفظ اللقب', 'danger');
    } finally {
      setSavingTitle(false);
    }
  }

  return (
    <section
      aria-label="خزانة الهالات ولقب الداو"
      className="space-y-4 rounded-2xl border p-4 sm:p-5"
      style={{ background: 'var(--surface-lift)', borderColor: 'var(--jade-border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconSparkles size={18} style={{ color: 'var(--jade)' }} />
          <h3 className="m-0 text-base font-bold" style={{ color: 'var(--ink)' }}>
            خزانة هالات الـ 3D والهيبة
          </h3>
        </div>
        <span className="tabular text-xs" style={{ color: 'var(--ink-muted)' }}>
          المملوكة: <bdi dir="ltr">{ownedAuras.length}/5</bdi>
        </span>
      </div>

      {ownedAuras.length === 0 ? (
        <p className="m-0 text-xs" style={{ color: 'var(--ink-muted)' }}>
          اقتنِ أي هالة من البطاقات أعلاه لتجهيزها فوراً على الصاقل ثلاثي الأبعاد في تبويب العالم.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isOffline || busyAura !== null}
            onClick={() => void handleEquipAura(null)}
            aria-pressed={equippedAura === null}
            className="tap-target rounded-xl border px-3 py-2 text-xs font-semibold"
            style={{
              background: equippedAura === null ? 'var(--jade-wash)' : 'var(--surface)',
              borderColor: equippedAura === null ? 'var(--jade-border)' : 'var(--hairline-strong)',
              color: equippedAura === null ? 'var(--jade)' : 'var(--ink)',
            }}
          >
            بدون هالة
          </button>
          {(ownedAuras as AuraCode[]).map((code) => {
            const meta = AURA_META[code];
            if (!meta) return null;
            const active = equippedAura === code;
            return (
              <button
                key={code}
                type="button"
                disabled={isOffline || busyAura !== null}
                onClick={() => void handleEquipAura(code)}
                aria-pressed={active}
                className="tap-target inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold"
                style={{
                  background: active ? 'var(--jade-wash)' : 'var(--surface)',
                  borderColor: active ? meta.hex : 'var(--hairline-strong)',
                  color: 'var(--ink)',
                }}
              >
                <span className="size-2.5 rounded-full" style={{ background: meta.hex }} />
                <span>{meta.titleAr}</span>
                {active ? <IconCheck size={13} style={{ color: 'var(--jade)' }} /> : null}
              </button>
            );
          })}
        </div>
      )}

      {daoTitleUnlocked ? (
        <div className="space-y-2 border-t pt-3" style={{ borderColor: 'var(--hairline)' }}>
          <div className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
            لقب الداو المخصص
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              maxLength={40}
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="اكتب لقبك (حتى 40 حرفاً)"
              aria-label="لقب الداو المخصص"
              className="tap-target min-w-[200px] flex-1 rounded-xl border px-3 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
            <button
              type="button"
              disabled={isOffline || savingTitle}
              onClick={() => void handleSaveTitle(titleInput.trim() || null)}
              className="tap-target rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-45"
              style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
            >
              حفظ اللقب
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_DAO_TITLES.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={isOffline || savingTitle}
                onClick={() => void handleSaveTitle(preset)}
                className="ct-surface-btn tap-target rounded-lg border px-2.5 py-1 text-[11px] font-medium"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
