'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  PenaltyBatchItemsSchema,
  PenaltySchema,
  type BatchPreview,
  type HabitCard,
  type Penalty,
  type Preview,
} from '@/domain/vault/contracts';
import type { PreviewChanged } from '@/client/vault/transport';
import type { Ready } from '@/client/vault/volatile-store';
import { duration, localMinute, useClock } from '@/client/vault/time';
import { resources } from '@/domain/vault/rules';
import { formatNumber } from '@/domain/i18n/ar';
import { moods, Stamp, triggers, useOccurrence, Vector } from './Fields';
import s from './vault.module.css';

type Props = { session: Ready; habit: HabitCard; back: () => void };

function Consequences({ preview: p, habit }: { preview: Preview; habit: HabitCard }) {
  const pending = { ...p.voided };
  for (const k of resources) pending[k] += p.reversal[k] - p.carry[k] - p.reopened[k];
  const labels = {
    configured: 'الخسارة المحددة',
    scaled: 'بعد تطبيق النسبة',
    loss: 'الخصم الفعلي',
    reversal: 'استرداد ما صُرف بغير استحقاق',
    reopened: 'تسويات أعيد فتحها',
    carry: 'مبالغ مرحّلة جديدة',
    voided: 'إجمالي الدفعات الملغاة بما فيها المعلّقة',
  } as const;
  return (
    <div className={s.panel}>
      <h3>الأثر على رصيدك</h3>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
        <div key={key}>
          {labels[key]}
          <Vector value={p[key]} />
        </div>
      ))}
      <div>
        منها دفعات معلّقة لم تُستلم
        <Vector value={pending} />
      </div>
      <p>
        حد حماية المرتبة <bdi dir="ltr">{formatNumber(p.floorQi)} Qi</bdi>. لن ينخفض ترتيبك.
      </p>
      <p>
        بعد التسوية <bdi dir="ltr">{formatNumber(p.afterQi)} Qi</bdi> و
        <bdi dir="ltr">{formatNumber(p.afterStones)}</bdi> حجر.
      </p>
      {p.afterStones < 0 && <strong className="text-(--crimson-text)">سيكون رصيد الأحجار سالبًا.</strong>}
      <p>
        إجهاد قلب الداو <bdi dir="ltr">{p.wound}</bdi> نقطة{' '}
        {p.expiresAt && (
          <>
            حتى <Stamp at={p.expiresAt} zone={habit.zone} />
          </>
        )}
      </p>
      {p.questUntil && (
        <p>
          مهمة التعافي من <Stamp at={p.newStart} zone={habit.zone} /> حتى{' '}
          <Stamp at={p.questUntil} zone={habit.zone} />. الإعداد الحالي يتطلب{' '}
          <bdi dir="ltr">{habit.rules.quest_minutes}</bdi> دقيقة من التركيز الثقيل المتصل في جلسة مكتملة.
        </p>
      )}
    </div>
  );
}

function BatchConsequences({
  preview: bp,
  habitsById,
}: {
  preview: BatchPreview;
  habitsById: Map<string, HabitCard>;
}) {
  const c = bp.combined;
  return (
    <div className={s.panel}>
      <h3>
        الأثر الإجمالي (<bdi dir="ltr">{bp.items.length}</bdi> أختام معًا)
      </h3>
      <div className={s.grid}>
        <div>
          <small>إجمالي خصم التشي</small>
          <div className="font-bold text-(--crimson-text)">
            <bdi dir="ltr">{formatNumber(c.totalLossQi + c.totalReversalQi)} Qi</bdi>
          </div>
        </div>
        <div>
          <small>إجمالي خصم الأحجار</small>
          <div className="font-bold text-(--crimson-text)">
            <bdi dir="ltr">{formatNumber(c.totalLossStones + c.totalReversalStones)}</bdi> حجر
          </div>
        </div>
        <div>
          <small>إجهاد قلب الداو الإجمالي</small>
          <div className="font-bold text-(--gold)">
            <bdi dir="ltr">{c.totalWound}</bdi> نقطة
          </div>
        </div>
      </div>
      <p className="m-0">
        حد حماية المرتبة <bdi dir="ltr">{formatNumber(c.floorQi)} Qi</bdi>. بعد التسوية:{' '}
        <bdi dir="ltr">{formatNumber(c.afterQi)} Qi</bdi> و
        <bdi dir="ltr">{formatNumber(c.afterStones)}</bdi> حجر.
      </p>
      {c.afterStones < 0 && <strong className="text-(--crimson-text)">سيكون رصيد الأحجار سالبًا.</strong>}
      <div className="space-y-2 pt-1">
        {bp.items.map((item) => {
          const h = habitsById.get(item.habitId);
          return (
            <div key={item.habitId} className={s.line + ' text-xs'}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{h?.title ?? item.habitId}</strong>
                <span>
                  خصم <bdi dir="ltr">{formatNumber(item.preview.loss.qi + item.preview.reversal.qi)} Qi</bdi> ·{' '}
                  <bdi dir="ltr">{formatNumber(item.preview.loss.stones + item.preview.reversal.stones)}</bdi> حجر · جرح{' '}
                  <bdi dir="ltr">{item.preview.wound}</bdi>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type SingleReview = { mode: 'single'; value: Penalty; preview: Preview; revision: number; changed: boolean };
type BatchReview = {
  mode: 'batch';
  items: Penalty[];
  preview: BatchPreview;
  revisions: Record<string, number>;
  changed: boolean;
};
type Review = SingleReview | BatchReview;

export function PenaltySheet({ session, habit, back }: Props) {
  const { read, write, disabled, offline, lease, snapshot } = session;
  const now = useClock(lease);
  const [near, setNear] = useState(false);
  const { field, selected, setLocalFromInstant } = useOccurrence(habit, now, {
    strictAfterMin: !near,
    allowSameMinuteAsMin: near,
  });
  const [percent, setPercent] = useState(habit.rules.near_default);
  const [wound, setWound] = useState(habit.rules.near_wound);
  const [trigger, setTrigger] = useState<Penalty['trigger']>('other');
  const [mood, setMood] = useState<Penalty['mood']>('other');
  const [note, setNote] = useState('');
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [review, setReview] = useState<Review>();
  const [attempt, retry] = useState(0);
  const [appliedSingle, setAppliedSingle] = useState<{ preview: Preview; occurredAt: string }>();
  const [appliedBatch, setAppliedBatch] = useState<{ preview: BatchPreview; occurredAt: string }>();

  const otherActive = useMemo(
    () => snapshot.habits.filter((h) => !h.archivedAt && h.id !== habit.id),
    [snapshot.habits, habit.id]
  );
  const habitsById = useMemo(
    () => new Map(snapshot.habits.map((h) => [h.id, h])),
    [snapshot.habits]
  );

  const occurredAt = selected?.occurredAt;
  const offsetMinutes = selected?.offsetMinutes;
  const selectedMs = occurredAt ? Date.parse(occurredAt) : undefined;

  const isHabitEligible = (h: HabitCard): boolean => {
    if (selectedMs === undefined) return false;
    const startMs = Date.parse(h.streakStartedAt);
    return near
      ? Math.floor(selectedMs / 60000) >= Math.floor(startMs / 60000)
      : selectedMs > startMs;
  };

  const activeExtraIds = useMemo(
    () => extraIds.filter((id) => {
      const h = habitsById.get(id);
      return !!h && !h.archivedAt && isHabitEligible(h);
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extraIds, habitsById, selectedMs, near]
  );

  const isBatch = activeExtraIds.length > 0;

  const singleValue = useMemo(() => {
    if (isBatch) return undefined;
    return PenaltySchema.safeParse({
      habitId: habit.id,
      expectedRev: habit.revision,
      occurredAt,
      offsetMinutes,
      trigger,
      mood,
      note,
      ...(near ? { kind: 'near', percent, wound } : { kind: 'relapse' }),
    }).data;
  }, [isBatch, habit.id, habit.revision, occurredAt, offsetMinutes, trigger, mood, note, near, percent, wound]);

  const batchItems = useMemo(() => {
    if (!isBatch || !occurredAt || offsetMinutes === undefined) return undefined;
    const targetHabits = [habit, ...activeExtraIds.map((id) => habitsById.get(id)!).filter(Boolean)];
    const raw = targetHabits.map((h) => ({
      habitId: h.id,
      expectedRev: h.revision,
      occurredAt,
      offsetMinutes,
      trigger,
      mood,
      note,
      ...(near ? { kind: 'near' as const, percent, wound } : { kind: 'relapse' as const }),
    }));
    return PenaltyBatchItemsSchema.safeParse(raw).data;
  }, [isBatch, habit, activeExtraIds, habitsById, occurredAt, offsetMinutes, trigger, mood, note, near, percent, wound]);

  const requestKey = useMemo(
    () => JSON.stringify(isBatch ? batchItems : singleValue),
    [isBatch, batchItems, singleValue]
  );

  useEffect(() => {
    if (offline || appliedSingle || appliedBatch) return;
    if (isBatch && !batchItems) return;
    if (!isBatch && !singleValue) return;
    let stale = false;
    const timer = setTimeout(async () => {
      if (isBatch && batchItems) {
        const res = await read({ op: 'previewBatch', items: batchItems }, (error: PreviewChanged) => {
          if (!stale && 'revisions' in error.replacement) {
            setReview({
              mode: 'batch',
              items: batchItems,
              preview: error.replacement.preview,
              revisions: error.replacement.revisions,
              changed: true,
            });
          }
        });
        if (!stale && res) {
          const revisions: Record<string, number> = {};
          for (const it of res.items) revisions[it.habitId] = it.revision;
          setReview({ mode: 'batch', items: batchItems, preview: res, revisions, changed: false });
        }
      } else if (singleValue) {
        const res = await read({ op: 'preview', value: singleValue }, (error: PreviewChanged) => {
          if (!stale && 'revision' in error.replacement && 'loss' in error.replacement.preview) {
            setReview({
              mode: 'single',
              value: singleValue,
              preview: error.replacement.preview,
              revision: error.replacement.revision,
              changed: true,
            });
          }
        });
        if (!stale && res) {
          setReview({ mode: 'single', value: singleValue, preview: res, revision: singleValue.expectedRev, changed: false });
        }
      }
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [requestKey, isBatch, batchItems, singleValue, offline, appliedSingle, appliedBatch, read, attempt]);

  async function copyStamp(iso: string) {
    const text = localMinute(Date.parse(iso), habit.zone).replace('T', ' ');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2000);
    } catch {
      session.notify(`الوقت: ${text}`);
    }
  }

  async function confirm(currentReview: Review) {
    if (currentReview.mode === 'single') {
      const result = await write(
        {
          op: 'penalty',
          value: { ...currentReview.value, expectedRev: currentReview.revision },
          digest: currentReview.preview.digest,
        },
        (error: PreviewChanged) => {
          if ('revision' in error.replacement && 'loss' in error.replacement.preview) {
            setReview({
              mode: 'single',
              value: currentReview.value,
              preview: error.replacement.preview,
              revision: error.replacement.revision,
              changed: true,
            });
          }
        }
      );
      if (result) setAppliedSingle({ preview: result.applied, occurredAt: currentReview.value.occurredAt });
    } else {
      const updatedItems = currentReview.items.map((it) => ({
        ...it,
        expectedRev: currentReview.revisions[it.habitId] ?? it.expectedRev,
      }));
      const result = await write(
        {
          op: 'penaltyBatch',
          items: updatedItems,
          digest: currentReview.preview.digest,
        },
        (error: PreviewChanged) => {
          if ('revisions' in error.replacement) {
            setReview({
              mode: 'batch',
              items: updatedItems,
              preview: error.replacement.preview,
              revisions: error.replacement.revisions,
              changed: true,
            });
          }
        }
      );
      if (result) setAppliedBatch({ preview: result.applied, occurredAt: updatedItems[0]!.occurredAt });
    }
  }

  if (appliedSingle) {
    return (
      <section className={s.panel}>
        <h2>سُجّلت اللحظة وبقي تقدّمك السابق محفوظًا</h2>
        <p>
          أفضل فترة <bdi dir="ltr">{duration(habit.bestSeconds)}</bdi>
        </p>
        <p>
          الوقت الصافي هذا الشهر <bdi dir="ltr">{duration(habit.monthCleanSeconds)}</bdi>
        </p>
        <p>خذ استراحة قصيرة، ثم اختر خطوة واحدة تبعدك عن المثير.</p>
        <Consequences preview={appliedSingle.preview} habit={habit} />
        <div className={s.row}>
          <button type="button" onClick={() => void copyStamp(appliedSingle.occurredAt)}>
            {copiedMsg ? '✓ تم نسخ وقت النكسة' : 'نسخ وقت النكسة'}
          </button>
          <button type="button" className={s.primary} onClick={back}>
            العودة للأختام
          </button>
        </div>
      </section>
    );
  }

  if (appliedBatch) {
    return (
      <section className={s.panel}>
        <h2>
          سُجّلت اللحظة على <bdi dir="ltr">{appliedBatch.preview.items.length}</bdi> أختام معًا وبقي تقدّمك محفوظًا
        </h2>
        <p>خذ استراحة قصيرة، ثم اختر خطوة واحدة تبعدك عن المثير.</p>
        <BatchConsequences preview={appliedBatch.preview} habitsById={habitsById} />
        <div className={s.row}>
          <button type="button" onClick={() => void copyStamp(appliedBatch.occurredAt)}>
            {copiedMsg ? '✓ تم نسخ وقت النكسة' : 'نسخ وقت النكسة'}
          </button>
          <button type="button" className={s.primary} onClick={back}>
            العودة للأختام
          </button>
        </div>
      </section>
    );
  }

  const last = snapshot.lastRelapse;
  const reviewMatches =
    review &&
    ((review.mode === 'single' && !isBatch && review.value === singleValue) ||
      (review.mode === 'batch' && isBatch && review.items === batchItems));

  return (
    <section className={s.stack}>
      <div className={s.row}>
        <button type="button" onClick={back}>
          العودة
        </button>
        <h2>{habit.title}</h2>
      </div>

      {last && (
        <div
          className={s.panel + ' gap-2'}
          style={{ borderColor: 'var(--jade-border)', background: 'var(--surface)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              وقت آخر {last.kind === 'relapse' ? 'انتكاسة' : 'انزلاق'} ({last.habitTitle}):{' '}
              <strong>
                <Stamp at={last.occurredAt} zone={habit.zone} />
              </strong>
            </span>
          </div>
          <div className={s.row}>
            <button
              type="button"
              className="text-xs"
              disabled={session.busy}
              onClick={() => setLocalFromInstant(last.occurredAt)}
            >
              استخدام وقت آخر نكسة
            </button>
            <button
              type="button"
              className="text-xs"
              onClick={() => void copyStamp(last.occurredAt)}
            >
              {copiedMsg ? '✓ تم النسخ' : 'نسخ الوقت'}
            </button>
          </div>
        </div>
      )}

      <fieldset className={s.panel} disabled={session.busy}>
        <div className={s.row}>
          <button type="button" aria-pressed={!near} onClick={() => setNear(false)}>
            انتكاسة كاملة
          </button>
          <button type="button" aria-pressed={near} onClick={() => setNear(true)}>
            إنذار انزلاق (دون كسر الستريك)
          </button>
        </div>
        {near && (
          <>
            <div className={s.row}>
              {[15, 25, 50, 75].map((p) => (
                <button key={p} type="button" aria-pressed={percent === p} onClick={() => setPercent(p)}>
                  <bdi dir="ltr">{p}%</bdi>
                </button>
              ))}
            </div>
            <label>
              نسبة مخصصة <bdi dir="ltr">1–100%</bdi>
              <input
                dir="ltr"
                type="number"
                autoComplete="off"
                min={1}
                max={100}
                value={percent || ''}
                onChange={(e) => setPercent(Number(e.target.value))}
              />
            </label>
            <label>
              <input type="checkbox" checked={wound} onChange={(e) => setWound(e.target.checked)} />
              تطبيق إجهاد القلب
            </label>
          </>
        )}
        {field}

        {otherActive.length > 0 && (
          <div className={s.line + ' space-y-2'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-sm">تطبيق نفس النكسة على أختام إضافية معًا (اختياري)</h3>
              {otherActive.length > 1 && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className="text-xs"
                    onClick={() => setExtraIds(otherActive.filter(isHabitEligible).map((h) => h.id))}
                  >
                    تحديد المتاح
                  </button>
                  {extraIds.length > 0 && (
                    <button type="button" className="text-xs" onClick={() => setExtraIds([])}>
                      إلغاء التحديد
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {otherActive.map((h) => {
                const eligible = isHabitEligible(h);
                const checked = eligible && extraIds.includes(h.id);
                return (
                  <label
                    key={h.id}
                    className="rounded-xl border px-2.5 py-1.5 text-sm"
                    style={{
                      borderColor: checked ? 'var(--jade)' : 'var(--hairline)',
                      background: checked ? 'var(--jade-wash)' : 'var(--surface)',
                      opacity: eligible ? 1 : 0.55,
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={!eligible}
                      checked={checked}
                      onChange={(e) =>
                        setExtraIds((prev) =>
                          e.target.checked ? [...prev, h.id] : prev.filter((x) => x !== h.id)
                        )
                      }
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{h.title}</span>
                      {!eligible && (
                        <small className="block text-[11px] text-(--crimson-text)">
                          بدأ بعد الوقت المختار (<Stamp at={h.streakStartedAt} zone={h.zone} />)
                        </small>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <h3>المثير</h3>
        <div className={s.row}>
          {(Object.keys(triggers) as Penalty['trigger'][]).map((key) => (
            <button key={key} type="button" aria-pressed={key === trigger} onClick={() => setTrigger(key)}>
              {triggers[key]}
            </button>
          ))}
        </div>
        <h3>الحالة النفسية</h3>
        <div className={s.row}>
          {(Object.keys(moods) as Penalty['mood'][]).map((key) => (
            <button key={key} type="button" aria-pressed={key === mood} onClick={() => setMood(key)}>
              {moods[key]}
            </button>
          ))}
        </div>
        <label>
          ملاحظة خاصة (اختيارية)
          <textarea
            autoComplete="off"
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value.replace(/[\p{Cc}\p{Cf}]/gu, ' '))}
          />
        </label>
      </fieldset>

      {reviewMatches && !offline ? (
        <>
          {review.changed && (
            <p role="alert" className={s.notice}>
              تغيّرت المعاينة. راجع الأرقام الجديدة قبل التأكيد مجددًا.
            </p>
          )}
          {review.mode === 'single' ? (
            <Consequences preview={review.preview} habit={habit} />
          ) : (
            <BatchConsequences preview={review.preview} habitsById={habitsById} />
          )}
          <button type="button" disabled={disabled} className={s.primary} onClick={() => void confirm(review)}>
            {review.mode === 'batch'
              ? `راجعت الأثر وأؤكد التسجيل على ${review.items.length} أختام`
              : 'راجعت الأثر وأؤكد التسجيل'}
          </button>
        </>
      ) : (
        <p>
          {(isBatch ? batchItems : singleValue)
            ? 'بانتظار معاينة مؤكدة من الخادم.'
            : 'راجع الوقت والنسبة لإظهار المعاينة.'}
        </p>
      )}
      {(isBatch ? batchItems : singleValue) && !offline && session.notice && (
        <button
          type="button"
          onClick={() => {
            session.notify('');
            setReview(undefined);
            retry((n) => n + 1);
          }}
        >
          إعادة المعاينة
        </button>
      )}
    </section>
  );
}
