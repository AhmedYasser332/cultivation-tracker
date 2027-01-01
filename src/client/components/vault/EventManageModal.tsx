'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  EventEditInputSchema,
  type EventDeletePreview,
  type EventEditInput,
  type EventEditPreview,
  type HabitCard,
  type Penalty,
  type VaultHistoryResult,
} from '@/domain/vault/contracts';
import type { PreviewChanged } from '@/client/vault/transport';
import type { Ready } from '@/client/vault/volatile-store';
import { instants, localMinute, localTime, useClock } from '@/client/vault/time';
import { formatNumber } from '@/domain/i18n/ar';
import { moods, Stamp, triggers, useOccurrence, Vector } from './Fields';
import s from './vault.module.css';

type EventRow = VaultHistoryResult['events'][number];

interface Props {
  session: Ready;
  event: EventRow;
  habit: HabitCard;
  hasNewerRelapse: boolean;
  initialMode: 'edit' | 'delete';
  onClose: () => void;
  onChanged: () => void;
}

function exactOffsetFor(iso: string, zone: string): { occurredAt: string; offsetMinutes: number } | undefined {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return undefined;
  const full = localTime(ms, zone);
  const opts = instants(full, zone);
  if (opts.length === 1) return opts[0];
  return opts.find((o) => Math.abs(Date.parse(o.occurredAt) - ms) < 1000) ?? opts[0];
}

export function EventManageModal({
  session,
  event,
  habit,
  hasNewerRelapse,
  initialMode,
  onClose,
  onChanged,
}: Props) {
  const { read, write, disabled, offline, lease, snapshot } = session;
  const now = useClock(lease);
  const canEdit = event.kind === 'relapse' || event.kind === 'near' || event.kind === 'offline_resist';
  const [mode, setMode] = useState<'edit' | 'delete'>(canEdit ? initialMode : 'delete');

  // Delete preview state
  const [delReview, setDelReview] = useState<{
    preview: EventDeletePreview;
    revision: number;
    changed: boolean;
  }>();

  // Edit form state
  const [kind, setKind] = useState<'relapse' | 'near' | 'offline_resist'>(
    event.kind === 'near' ? 'near' : event.kind === 'offline_resist' ? 'offline_resist' : 'relapse'
  );
  const [percent, setPercent] = useState<number>(event.percent ?? habit.rules.near_default);
  const [wound, setWound] = useState<boolean>(event.woundEnabled ?? habit.rules.near_wound);
  const [trigger, setTrigger] = useState<Penalty['trigger']>(event.trigger ?? 'other');
  const [mood, setMood] = useState<Penalty['mood']>(event.mood ?? 'other');
  const [note, setNote] = useState<string>(event.note ?? '');
  const [editReview, setEditReview] = useState<{
    value: EventEditInput;
    preview: EventEditPreview;
    revision: number;
    changed: boolean;
  }>();

  const initialMs = Date.parse(event.occurredAt);
  const minMs = habit.trackedAt ? Date.parse(habit.trackedAt) : 0;
  const { field, selected, touched, setLocalFromInstant } = useOccurrence(habit, now, {
    minMs,
    initialMs,
    allowSameMinuteAsMin: true,
    label: `وقت الحدث حسب ${habit.zone}`,
  });

  // C11: Preserve original exact instant (including legacy seconds) when user didn't touch the timestamp field!
  const originalInstant = useMemo(
    () => exactOffsetFor(event.occurredAt, habit.zone),
    [event.occurredAt, habit.zone]
  );
  const effectiveTime = touched ? selected : (originalInstant ?? selected);
  const structuralLocked = event.kind === 'relapse' && hasNewerRelapse;

  const editValue = useMemo<EventEditInput | undefined>(() => {
    if (mode !== 'edit' || !effectiveTime) return undefined;
    if (kind === 'offline_resist') {
      return EventEditInputSchema.safeParse({
        eventId: event.id,
        expectedRev: habit.revision,
        kind: 'offline_resist',
        occurredAt: effectiveTime.occurredAt,
        offsetMinutes: effectiveTime.offsetMinutes,
      }).data;
    }
    return EventEditInputSchema.safeParse({
      eventId: event.id,
      expectedRev: habit.revision,
      kind,
      occurredAt: effectiveTime.occurredAt,
      offsetMinutes: effectiveTime.offsetMinutes,
      trigger,
      mood,
      note,
      ...(kind === 'near' ? { percent, wound } : {}),
    }).data;
  }, [mode, effectiveTime, event.id, habit.revision, kind, trigger, mood, note, percent, wound]);

  // Fetch delete preview
  useEffect(() => {
    if (mode !== 'delete' || offline) return;
    let stale = false;
    const t = setTimeout(async () => {
      const res = await read(
        { op: 'previewEventDelete', eventId: event.id, expectedRev: habit.revision },
        (err: PreviewChanged) => {
          if (!stale && 'revision' in err.replacement && 'mergedStreak' in err.replacement.preview) {
            setDelReview({
              preview: err.replacement.preview,
              revision: err.replacement.revision,
              changed: true,
            });
          }
        }
      );
      if (!stale && res) setDelReview({ preview: res, revision: habit.revision, changed: false });
    }, 150);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [mode, event.id, habit.revision, offline, read]);

  // Fetch edit preview
  useEffect(() => {
    if (mode !== 'edit' || !editValue || offline) return;
    let stale = false;
    const t = setTimeout(async () => {
      const res = await read({ op: 'previewEventEdit', value: editValue }, (err: PreviewChanged) => {
        if (!stale && 'revision' in err.replacement && 'metadataOnly' in err.replacement.preview) {
          setEditReview({
            value: editValue,
            preview: err.replacement.preview,
            revision: err.replacement.revision,
            changed: true,
          });
        }
      });
      if (!stale && res) {
        setEditReview({ value: editValue, preview: res, revision: habit.revision, changed: false });
      }
    }, 350);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [mode, editValue, habit.revision, offline, read]);

  async function confirmDelete() {
    if (!delReview) return;
    const res = await write(
      {
        op: 'deleteEvent',
        eventId: event.id,
        expectedRev: delReview.revision,
        digest: delReview.preview.digest,
      },
      (err: PreviewChanged) => {
        if ('revision' in err.replacement && 'mergedStreak' in err.replacement.preview) {
          setDelReview({
            preview: err.replacement.preview,
            revision: err.replacement.revision,
            changed: true,
          });
        }
      }
    );
    if (res) {
      session.notify('تم حذف الحدث وعكس أثره بالكامل.');
      onChanged();
      onClose();
    }
  }

  async function confirmEdit() {
    if (!editReview) return;
    const res = await write(
      {
        op: 'editEvent',
        value: { ...editReview.value, expectedRev: editReview.revision },
        digest: editReview.preview.digest,
      },
      (err: PreviewChanged) => {
        if ('revision' in err.replacement && 'metadataOnly' in err.replacement.preview) {
          setEditReview({
            value: editReview.value,
            preview: err.replacement.preview,
            revision: err.replacement.revision,
            changed: true,
          });
        }
      }
    );
    if (res) {
      session.notify('تم حفظ تعديل الحدث فورًا.');
      onChanged();
      onClose();
    }
  }

  const last = snapshot.lastRelapse;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-2 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إدارة الحدث"
      onClick={(e) => {
        if (e.target === e.currentTarget && !session.busy) onClose();
      }}
    >
      <div
        className={s.panel + ' max-h-[90dvh] w-full max-w-xl overflow-y-auto'}
        style={{ background: 'var(--canvas)', borderColor: 'var(--hairline-strong)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0">
            إدارة الحدث — {habit.title}
          </h3>
          <button type="button" disabled={session.busy} onClick={onClose}>
            إغلاق
          </button>
        </div>

        <div className={s.row}>
          {canEdit && (
            <button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>
              تعديل الحدث
            </button>
          )}
          <button
            type="button"
            aria-pressed={mode === 'delete'}
            onClick={() => setMode('delete')}
            style={mode === 'delete' ? { borderColor: 'var(--crimson)', color: 'var(--crimson-text)' } : undefined}
          >
            حذف والتراجع الكامل
          </button>
        </div>

        {mode === 'delete' ? (
          <div className={s.stack}>
            <p className="m-0 text-sm">
              سيتم حذف هذا الحدث المسجّل في <Stamp at={event.occurredAt} zone={habit.zone} /> فورًا (دون انتظار قفل العهد) مع عكس أثره المالي وإعادة دمج الفترة إن كان انتكاسة.
            </p>
            {delReview ? (
              <div className={s.panel}>
                {delReview.changed && (
                  <p role="alert" className={s.notice}>
                    تغيّرت المعاينة. راجع الأرقام قبل التأكيد.
                  </p>
                )}
                <strong>معاينة أثر الحذف</strong>
                <div>
                  استرداد:
                  <Vector value={delReview.preview.refund} />
                </div>
                {(delReview.preview.clawback.qi > 0 ||
                  delReview.preview.clawback.stones > 0 ||
                  delReview.preview.clawback.essence > 0) && (
                  <div>
                    خصم مكافآت الفترة الملغاة:
                    <Vector value={delReview.preview.clawback} />
                  </div>
                )}
                <p className="m-0 text-sm">
                  الرصيد بعد الحذف: <bdi dir="ltr">{formatNumber(delReview.preview.afterQi)} Qi</bdi> و
                  <bdi dir="ltr">{formatNumber(delReview.preview.afterStones)}</bdi> حجر.
                </p>
                {delReview.preview.woundRemoved > 0 && (
                  <p className="m-0 text-xs" style={{ color: 'var(--jade)' }}>
                    سيتم إزالة <bdi dir="ltr">{delReview.preview.woundRemoved}</bdi> نقطة من إجهاد قلب الداو.
                  </p>
                )}
                {delReview.preview.mergedStreak && (
                  <p className="m-0 text-xs" style={{ color: 'var(--jade)' }}>
                    سيتم دمج الفترة السابقة مع الحالية تلقائيًا وإعادة حساب الأيام المستحقة.
                  </p>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void confirmDelete()}
                  style={{ background: 'var(--crimson)', color: '#fff', borderColor: 'transparent' }}
                >
                  تأكيد الحذف والعكس الفوري
                </button>
              </div>
            ) : (
              <p className="m-0 text-sm">
                {session.notice
                  ? 'تعذّر تجهيز معاينة الحذف لهذا الحدث (قد يرتبط بانتكاسة أحدث أو بمساهمة طائفة مصروفة).'
                  : 'جارٍ حساب أثر الحذف…'}
              </p>
            )}
          </div>
        ) : (
          <fieldset className={s.stack} disabled={session.busy}>
            {structuralLocked && (
              <p className={s.notice + ' m-0 text-xs'}>
                توجد انتكاسة أحدث على هذا الختم — يمكنك تعديل المثير والحالة والملاحظة فورًا، أما تعديل وقت أو نوع هذه الانتكاسة فيتطلب حذف الانتكاسة الأحدث أولاً.
              </p>
            )}

            {event.kind !== 'offline_resist' && (
              <div className={s.row}>
                <button
                  type="button"
                  disabled={structuralLocked}
                  aria-pressed={kind === 'relapse'}
                  onClick={() => setKind('relapse')}
                >
                  انتكاسة كاملة
                </button>
                <button
                  type="button"
                  disabled={structuralLocked}
                  aria-pressed={kind === 'near'}
                  onClick={() => setKind('near')}
                >
                  إنذار انزلاق
                </button>
              </div>
            )}

            {kind === 'near' && (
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

            {!structuralLocked && (
              <>
                {last && last.eventId !== event.id && (
                  <button
                    type="button"
                    className="text-xs"
                    onClick={() => setLocalFromInstant(last.occurredAt)}
                  >
                    استخدام وقت آخر نكسة ({localMinute(Date.parse(last.occurredAt), habit.zone).replace('T', ' ')})
                  </button>
                )}
                {field}
              </>
            )}

            {event.kind !== 'offline_resist' && (
              <>
                <h4 className="m-0 text-sm font-bold">المثير</h4>
                <div className={s.row}>
                  {(Object.keys(triggers) as Penalty['trigger'][]).map((key) => (
                    <button key={key} type="button" aria-pressed={key === trigger} onClick={() => setTrigger(key)}>
                      {triggers[key]}
                    </button>
                  ))}
                </div>
                <h4 className="m-0 text-sm font-bold">الحالة النفسية</h4>
                <div className={s.row}>
                  {(Object.keys(moods) as Penalty['mood'][]).map((key) => (
                    <button key={key} type="button" aria-pressed={key === mood} onClick={() => setMood(key)}>
                      {moods[key]}
                    </button>
                  ))}
                </div>
                <label>
                  ملاحظة خاصة
                  <textarea
                    autoComplete="off"
                    maxLength={2000}
                    value={note}
                    onChange={(e) => setNote(e.target.value.replace(/[\p{Cc}\p{Cf}]/gu, ' '))}
                  />
                </label>
              </>
            )}

            {editReview && editReview.value === editValue ? (
              <div className={s.panel}>
                {editReview.changed && (
                  <p role="alert" className={s.notice}>
                    تغيّرت المعاينة. راجع الأرقام الجديدة قبل التأكيد.
                  </p>
                )}
                {editReview.preview.metadataOnly ? (
                  <p className="m-0 text-xs" style={{ color: 'var(--jade)' }}>
                    تعديل وصفي/توقيتي فقط — بدون أي أثر مالي على الرصيد.
                  </p>
                ) : (
                  <>
                    <div className="text-xs">
                      صافي التغيّر على الرصيد: <bdi dir="ltr">{editReview.preview.netDelta.qi >= 0 ? '+' : ''}{formatNumber(editReview.preview.netDelta.qi)} Qi</bdi> ·{' '}
                      <bdi dir="ltr">{editReview.preview.netDelta.stones >= 0 ? '+' : ''}{formatNumber(editReview.preview.netDelta.stones)}</bdi> حجر
                    </div>
                    <p className="m-0 text-sm">
                      بعد التعديل: <bdi dir="ltr">{formatNumber(editReview.preview.afterQi)} Qi</bdi> و
                      <bdi dir="ltr">{formatNumber(editReview.preview.afterStones)}</bdi> حجر · إجهاد{' '}
                      <bdi dir="ltr">{editReview.preview.wound}</bdi> نقطة.
                    </p>
                    {editReview.preview.salvesPreserved > 0 && (
                      <small style={{ color: 'var(--jade)' }}>
                        تم الحفاظ على <bdi dir="ltr">{editReview.preview.salvesPreserved}</bdi> بلسم تم شراؤه سابقًا.
                      </small>
                    )}
                  </>
                )}
                <button type="button" disabled={disabled} className={s.primary} onClick={() => void confirmEdit()}>
                  حفظ التعديل فورًا
                </button>
              </div>
            ) : (
              <p className="m-0 text-sm">
                {editValue ? 'جارٍ حساب أثر التعديل…' : 'راجع الوقت والقيم لإظهار المعاينة.'}
              </p>
            )}
          </fieldset>
        )}
      </div>
    </div>
  );
}
