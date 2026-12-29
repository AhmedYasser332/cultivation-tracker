'use client';

import { useMemo, useRef, useState } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconAlert, IconPlus, IconRefresh, IconTrash } from '@/client/components/icons';
import { AppDialog } from '@/client/components/overlays/AppDialog';
import { family, packSize, validVersion, versionFor } from '@/domain/shop/effects';
import type { EditResult, GameEffect, ItemQuote, ShopVersion } from '@/domain/shop/model';
import { splitChange } from '@/domain/shop/policy';
import { CovenantDiff } from './CovenantDiff';
import { EffectRowEditor } from './EffectRowEditor';
import { ItemLimitsForm } from './ItemLimitsForm';
import { createDefaultEffect, formatShortDueAt, NON_STONE_ALLOWED_KINDS } from './shop-labels';

interface Props {
  open: boolean;
  quote: ItemQuote | null; // null = create new Category 6 custom item
  shopLocked: boolean;
  gateInitialized: boolean;
  settingsVersion: number;
  pendingDueAt: string | null;
  gapQi: number | null;
  pacingScale: number;
  landmarkLevels: readonly number[];
  isOffline: boolean;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
}

function emptyCustomDraft(): ShopVersion {
  return {
    title: '',
    description: '',
    currency: 'stones',
    price: 25,
    daily_limit: null,
    weekly_limit: null,
    cooldown_minutes: 0,
    min_contribution: 0,
    enabled: true,
    effect_spec: {
      v: 1,
      real_world_treat: null,
      effects: [],
    },
  };
}

function cloneVersion(v: ShopVersion): ShopVersion {
  return JSON.parse(JSON.stringify(v)) as ShopVersion;
}

export function EffectComposerDialog(props: Props) {
  if (!props.open) return null;
  const resetKey = props.quote
    ? `${props.quote.itemId}:${props.quote.rev}:${props.quote.price}`
    : 'new-custom';
  return <EffectComposerDialogBody key={resetKey} {...props} />;
}

function EffectComposerDialogBody({
  open,
  quote,
  shopLocked,
  gateInitialized,
  settingsVersion,
  pendingDueAt,
  gapQi,
  pacingScale,
  landmarkLevels,
  isOffline,
  onClose,
  onSaved,
}: Props) {
  const isCreate = !quote;
  const isCustom = !quote || quote.category === 6;
  const itemId = quote?.itemId ?? 'custom';
  const isPack = packSize(itemId) > 0;

  const [draft, setDraft] = useState<ShopVersion>(() => (quote ? cloneVersion(quote.version) : emptyCustomDraft()));
  const [packGateCost, setPackGateCost] = useState(() => (quote && isPack ? String(quote.price) : ''));
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [coupledError, setCoupledError] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  const initialSerialized = useMemo(
    () =>
      JSON.stringify({
        version: quote ? quote.version : emptyCustomDraft(),
        packGateCost: quote && packSize(quote.itemId) > 0 ? String(quote.price) : '',
      }),
    [quote]
  );

  const isDirty = useMemo(
    () => JSON.stringify({ version: draft, packGateCost }) !== initialSerialized,
    [draft, packGateCost, initialSerialized]
  );

  const trimmedGateCost = packGateCost.trim();
  const parsedGateCost = isPack && trimmedGateCost.length > 0 ? Number(trimmedGateCost) : null;
  const gateCostValid =
    !isPack ||
    (parsedGateCost !== null &&
      Number.isInteger(parsedGateCost) &&
      parsedGateCost >= 1 &&
      parsedGateCost <= packSize(itemId) * 1000);
  const gateCostChanged = Boolean(isPack && quote && (!gateCostValid || parsedGateCost !== quote.price));
  const gatePriceGuarded = Boolean(
    gateCostChanged &&
      gateCostValid &&
      quote &&
      parsedGateCost !== null &&
      parsedGateCost < quote.price &&
      (gateInitialized || shopLocked)
  );

  const needsSplit = useMemo(() => {
    if (!isPack || !quote || !gatePriceGuarded) return false;
    try {
      splitChange(quote.version, draft, shopLocked, true);
      return false;
    } catch {
      return true;
    }
  }, [isPack, quote, gatePriceGuarded, draft, shopLocked]);

  const usedFamilies = useMemo(
    () => new Set(draft.effect_spec.effects.map((e) => family(e.kind))),
    [draft.effect_spec.effects]
  );

  function requestClose() {
    if (busy) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }

  function updateEffects(updater: (prev: GameEffect[]) => GameEffect[]) {
    setDraft((prev) => ({
      ...prev,
      effect_spec: { ...prev.effect_spec, effects: updater(prev.effect_spec.effects) },
    }));
  }

  function handleAddEffect() {
    if (draft.effect_spec.effects.length >= 8) return;
    const candidateKind =
      draft.currency === 'stones'
        ? (['grant_qi_realm_gap_pct', 'boost_dao_heart_today', 'grant_world_essence_scaled', 'grant_sect_contribution', 'arm_session_qi_multiplier'] as const).find(
            (k) => !usedFamilies.has(family(k))
          )
        : (['boost_density_today', 'arm_landmark_discount', 'arm_foundation_discount', 'unlock_dao_title'] as const).find(
            (k) => !usedFamilies.has(family(k)) && NON_STONE_ALLOWED_KINDS.has(k)
          );
    if (!candidateKind) {
      setErrorMsg('كل عائلات التأثيرات المتاحة لهذه العملة مضافة بالفعل.');
      return;
    }
    setErrorMsg(null);
    updateEffects((prev) => [...prev, createDefaultEffect(candidateKind)]);
  }

  async function submitEdit(mode: 'full' | 'gate_only' | 'item_only') {
    if (busy || isOffline) return;
    setErrorMsg(null);
    setCoupledError(false);

    const normalizedTreat = draft.effect_spec.real_world_treat?.trim() || null;
    const candidate: ShopVersion = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description.trim(),
      price: isPack ? null : draft.price,
      effect_spec: {
        v: 1,
        real_world_treat: normalizedTreat,
        effects: draft.effect_spec.effects,
      },
    };

    const payloadVersion = mode === 'gate_only' && quote ? quote.version : candidate;
    const check = versionFor(itemId).safeParse(payloadVersion);
    if (!check.success || !validVersion(itemId, payloadVersion)) {
      if (!payloadVersion.title) titleRef.current?.focus();
      setErrorMsg(
        !payloadVersion.title
          ? 'يرجى إدخال اسم العنصر (مع الالتزام باللغة السليمة).'
          : payloadVersion.effect_spec.real_world_treat === null && payloadVersion.effect_spec.effects.length === 0
            ? 'أضف تأثيراً ميكانيكياً واحداً على الأقل أو اكتب وصف مكافأة واقعية.'
            : 'تحقق من توافق التأثيرات مع العملة والحدود (الحد الأسبوعي ≥ اليومي، وعدم تكرار نفس عائلة التأثير).'
      );
      return;
    }

    if (isPack && mode !== 'item_only' && gateCostChanged && !gateCostValid) {
      setErrorMsg(`يرجى إدخال سعر صحيح لباقة البوابة بين 1 و ${packSize(itemId) * 1000} حجر.`);
      return;
    }

    const sendGateChange =
      isPack &&
      mode !== 'item_only' &&
      gateCostChanged &&
      gateCostValid &&
      parsedGateCost !== null
        ? { expectedSettingsVersion: settingsVersion, cost: parsedGateCost }
        : undefined;

    setBusy(mode);
    try {
      const body = isCreate
        ? { op: 'create' as const, value: check.data }
        : {
            op: 'edit' as const,
            itemId: quote.itemId,
            expectedRev: quote.rev,
            value: check.data,
            ...(sendGateChange ? { gateChange: sendGateChange } : {}),
          };

      const res = await apiFetchJson<EditResult>('/api/shop/catalog', {
        method: 'POST',
        body,
        idempotencyIntent: `shop_edit:${itemId}:${quote?.rev ?? 0}:${mode}:${JSON.stringify(body)}`,
      });
      const msg =
        res.state === 'pending' && res.dueAt
          ? `تمت جدولة التعديل في فترة تهدئة 24 ساعة (يُطبّق في ${formatShortDueAt(res.dueAt)})`
          : res.state === 'mixed' && res.dueAt
            ? `طُبّق التشديد فوراً وجُدول التخفيف لمدة 24 ساعة (${formatShortDueAt(res.dueAt)})`
            : isCreate
              ? 'تمت إضافة المكافأة المخصصة بنجاح'
              : 'تم حفظ تعديلات العنصر بنجاح';
      await onSaved(msg);
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError && err.payload.error === 'COUPLED_PENDING_SPLIT_REQUIRED') {
        setCoupledError(true);
        setErrorMsg('لا يمكن جدولة تخفيض سعر البوابة وتخفيف خصائص العنصر في طلب واحد — اختر حفظ كل منهما على حدة.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ التعديلات');
      }
    } finally {
      setBusy(null);
    }
  }

  async function submitSimpleOp(op: 'reset' | 'archive' | 'cancel') {
    if (!quote || busy || isOffline) return;
    setBusy(op);
    setErrorMsg(null);
    try {
      const res = await apiFetchJson<EditResult>('/api/shop/catalog', {
        method: 'POST',
        body: { op, itemId: quote.itemId, expectedRev: quote.rev },
        idempotencyIntent: `shop_${op}:${quote.itemId}:${quote.rev}`,
      });
      const msg =
        op === 'archive'
          ? 'تم حذف العنصر من المتجر (يمكنك استعادته لاحقاً من العناصر المحذوفة)'
          : op === 'cancel'
            ? 'تم إلغاء التعديل المعلّق لهذا العنصر'
            : res.state === 'pending' && res.dueAt
              ? `جُدولت استعادة الافتراضي في تهدئة 24 ساعة (${formatShortDueAt(res.dueAt)})`
              : res.state === 'mixed' && res.dueAt
                ? `طُبّق جزء من الافتراضي فوراً وجُدول الباقي (${formatShortDueAt(res.dueAt)})`
                : 'تمت استعادة الإعدادات الافتراضية للعنصر';
      await onSaved(msg);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تنفيذ العملية');
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppDialog
      open={open}
      onClose={requestClose}
      title={isCreate ? 'إضافة مكافأة مخصصة بتأثيرات حقيقية' : `محرر العنصر — ${quote.version.title}`}
      maxWidth={680}
    >
      <div className="flex max-h-[75vh] flex-col gap-4 text-sm">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pe-1">
          {confirmDiscard ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs"
              style={{
                background: 'var(--gold-wash)',
                borderColor: 'var(--gold-border)',
                color: 'var(--ink)',
              }}
            >
              <span>لديك تعديلات غير محفوظة — هل تريد تجاهلها وإغلاق المحرر؟</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="ct-surface-btn tap-target rounded-lg border px-3 py-1 font-semibold"
                >
                  متابعة التعديل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscard(false);
                    onClose();
                  }}
                  className="tap-target rounded-lg px-3 py-1 font-bold"
                  style={{ background: 'var(--crimson-text)', color: '#fff' }}
                >
                  تجاهل وإغلاق
                </button>
              </div>
            </div>
          ) : null}

          {pendingDueAt && quote ? (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
              style={{ background: 'var(--gold-wash)', borderColor: 'var(--gold-border)', color: 'var(--ink)' }}
            >
              <span>
                يوجد تعديل معلّق لهذا العنصر يُطبّق في <strong className="tabular">{formatShortDueAt(pendingDueAt)}</strong>
              </span>
              <button
                type="button"
                disabled={busy !== null || isOffline}
                onClick={() => void submitSimpleOp('cancel')}
                className="ct-surface-btn tap-target rounded-lg border px-2.5 py-1 text-xs font-semibold"
              >
                إلغاء التعديل المعلّق
              </button>
            </div>
          ) : null}

          {errorMsg ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border p-3 text-xs"
              style={{
                background: 'var(--crimson-wash)',
                borderColor: 'var(--crimson-border)',
                color: 'var(--crimson-text)',
              }}
            >
              <IconAlert size={16} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          {/* Title & Description */}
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

          {/* Currency, Price, Limits */}
          <ItemLimitsForm
            itemId={itemId}
            draft={draft}
            packGateCost={packGateCost}
            onPackGateCostChange={setPackGateCost}
            onChange={(patch) => setDraft((p) => ({ ...p, ...patch }))}
          />

          {/* Real-world treat */}
          <label className="block text-xs">
            <span className="mb-1 block font-semibold" style={{ color: 'var(--ink)' }}>
              مكافأة واقعية مرفقة (اختياري — أو وحيدة بدون تأثيرات ميكانيكية)
            </span>
            <input
              type="text"
              maxLength={240}
              value={draft.effect_spec.real_world_treat ?? ''}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  effect_spec: {
                    ...p.effect_spec,
                    real_world_treat: e.target.value.length > 0 ? e.target.value : null,
                  },
                }))
              }
              placeholder="مثال: مشاهدة حلقة مفضلة أو خروج مع الأصدقاء"
              className="tap-target w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink)',
              }}
            />
          </label>

          {/* Structured Effects List */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold" style={{ color: 'var(--ink)' }}>
                التأثيرات الميكانيكية الفعلية (<bdi dir="ltr">{draft.effect_spec.effects.length}/8</bdi>)
              </span>
              <button
                type="button"
                disabled={draft.effect_spec.effects.length >= 8}
                onClick={handleAddEffect}
                className="ct-surface-btn tap-target inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                <IconPlus size={14} />
                <span>إضافة تأثير</span>
              </button>
            </div>

            {draft.effect_spec.effects.length === 0 ? (
              <p
                className="m-0 rounded-xl border border-dashed p-3 text-center text-xs"
                style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-muted)' }}
              >
                لا توجد تأثيرات ميكانيكية بعد — يمكنك إضافة تأثير واحد أو أكثر، أو الاكتفاء بالمكافأة الواقعية أعلاه.
              </p>
            ) : (
              <div className="space-y-2">
                {draft.effect_spec.effects.map((eff, idx) => (
                  <EffectRowEditor
                    key={`${eff.kind}-${idx}`}
                    index={idx}
                    total={draft.effect_spec.effects.length}
                    effect={eff}
                    itemId={itemId}
                    currency={draft.currency}
                    usedFamilies={usedFamilies}
                    gapQi={gapQi}
                    landmarkLevels={landmarkLevels}
                    onChange={(next) =>
                      updateEffects((prev) => prev.map((row, i) => (i === idx ? next : row)))
                    }
                    onMove={(delta) =>
                      updateEffects((prev) => {
                        const target = idx + delta;
                        if (target < 0 || target >= prev.length) return prev;
                        const copy = [...prev];
                        [copy[idx], copy[target]] = [copy[target]!, copy[idx]!];
                        return copy;
                      })
                    }
                    onRemove={() => updateEffects((prev) => prev.filter((_, i) => i !== idx))}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Covenant Diff & Weekly Budget */}
          <CovenantDiff
            before={quote?.version ?? null}
            after={draft}
            shopLocked={shopLocked}
            gateCostChanged={gateCostChanged}
            gatePriceGuarded={gatePriceGuarded}
            gapQi={gapQi}
            pacingScale={pacingScale}
          />
        </div>

        {/* Sticky Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          style={{ borderColor: 'var(--hairline)' }}
        >
          <div className="flex flex-wrap gap-2">
            {quote && !isCustom ? (
              <button
                type="button"
                disabled={busy !== null || isOffline}
                onClick={() => void submitSimpleOp('reset')}
                className="ct-surface-btn tap-target inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-45"
              >
                <IconRefresh size={14} />
                <span>استعادة الافتراضي</span>
              </button>
            ) : null}
            {quote && !isPack ? (
              confirmArchive ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy !== null || isOffline}
                    onClick={() => void submitSimpleOp('archive')}
                    className="tap-target rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-45"
                    style={{ background: 'var(--crimson-text)', color: '#fff' }}
                  >
                    {busy === 'archive' ? 'جارٍ الحذف...' : 'تأكيد الحذف'}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirmArchive(false)}
                    className="ct-surface-btn tap-target rounded-xl border px-2.5 py-2 text-xs font-semibold"
                  >
                    تراجع
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null || isOffline}
                  onClick={() => setConfirmArchive(true)}
                  className="tap-target inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-45"
                  style={{
                    background: 'var(--crimson-wash)',
                    borderColor: 'var(--crimson-border)',
                    color: 'var(--crimson-text)',
                  }}
                >
                  <IconTrash size={14} />
                  <span>حذف من المتجر</span>
                </button>
              )
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={requestClose}
              className="ct-surface-btn tap-target rounded-xl border px-4 py-2 text-xs font-semibold"
            >
              إغلاق
            </button>

            {needsSplit || coupledError ? (
              <>
                <button
                  type="button"
                  disabled={busy !== null || isOffline}
                  onClick={() => void submitEdit('gate_only')}
                  className="ct-surface-btn tap-target rounded-xl border px-3.5 py-2 text-xs font-bold disabled:opacity-45"
                >
                  {busy === 'gate_only' ? 'جارٍ الحفظ...' : 'حفظ سعر البوابة وحده'}
                </button>
                <button
                  type="button"
                  disabled={busy !== null || isOffline}
                  onClick={() => void submitEdit('item_only')}
                  className="tap-target rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-45"
                  style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
                >
                  {busy === 'item_only' ? 'جارٍ الحفظ...' : 'حفظ تعديل العنصر وحده'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy !== null || isOffline}
                onClick={() => void submitEdit('full')}
                className="tap-target rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-45"
                style={{ background: 'var(--jade)', color: 'var(--jade-contrast)' }}
              >
                {busy ? 'جارٍ الحفظ...' : isCreate ? 'إنشاء المكافأة' : 'حفظ التعديلات'}
              </button>
            )}
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
