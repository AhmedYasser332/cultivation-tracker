'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetchJson, ApiRequestError } from '@/client/api/client';
import { IconEye, IconEyeOff, IconLock } from '@/client/components/icons';
import { sanitizeReturnTo } from '@/client/lib/return-to';

function getSafeReturnTo(): string {
  if (typeof window === 'undefined') return '/';
  const params = new URLSearchParams(window.location.search);
  return sanitizeReturnTo(params.get('returnTo'), window.location.origin);
}

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const cooldownSec =
    cooldownUntilMs !== null ? Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000)) : 0;

  useEffect(() => {
    if (cooldownUntilMs === null) return;
    const syncClock = () => {
      const current = Date.now();
      if (current >= cooldownUntilMs) {
        setCooldownUntilMs(null);
      } else {
        setNowMs(current);
      }
    };
    syncClock();
    const id = window.setInterval(syncClock, 500);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [cooldownUntilMs]);

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (submitting || cooldownSec > 0 || !password.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      await apiFetchJson('/api/auth/login', {
        method: 'POST',
        body: { password },
        skipAuthRedirect: true,
      });
      window.location.assign(getSafeReturnTo());
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 429 && err.payload.retryAfterSeconds) {
          const retryMs = Math.ceil(err.payload.retryAfterSeconds) * 1000;
          const now = Date.now();
          setNowMs(now);
          setCooldownUntilMs(now + retryMs);
          setErrorMsg('تجاوزت الحد المسموح لمحاولات الدخول — يرجى الانتظار قبل إعادة المحاولة');
        } else if (err.status === 401) {
          setErrorMsg('كلمة المرور غير صحيحة');
        } else {
          setErrorMsg(err.message || 'تعذر تسجيل الدخول');
        }
      } else {
        setErrorMsg('تعذر الاتصال بالخادم');
      }
      setSubmitting(false);
    }
  }

  return (
    <main
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-10"
      style={{ background: 'var(--sky-bg)', color: 'var(--sky-ink)' }}
    >
      {/* Subtle Mountain Silhouette Horizon */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full opacity-90"
      >
        <path
          d="M0 160 L190 95 L380 145 L620 68 L870 138 L1130 82 L1310 130 L1440 96 L1440 240 L0 240 Z"
          fill="var(--mtn-1)"
        />
        <path
          d="M0 192 L240 134 L480 176 L760 112 L1040 168 L1280 124 L1440 164 L1440 240 L0 240 Z"
          fill="var(--mtn-2)"
        />
      </svg>

      <section
        className="relative z-10 w-full max-w-md rounded-2xl border p-6 sm:p-8"
        style={{
          background: 'var(--sky-surface)',
          borderColor: 'var(--sky-border)',
          boxShadow: 'var(--shadow)',
        }}
      >
        <div className="mb-6 flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
            style={{
              background: 'var(--sky-bg)',
              borderColor: 'var(--sky-border)',
              color: 'var(--sky-accent)',
            }}
          >
            <IconLock size={20} />
          </div>
          <div>
            <h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--sky-ink)' }}>
              بوابة محراب الصقل
            </h1>
            <p className="m-0 mt-0.5 text-sm" style={{ color: 'var(--sky-muted)' }}>
              أدخل كلمة المرور الرئيسية لفتح سجل الصقل والأحجار الروحية
            </p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="owner-password"
              className="mb-1.5 block text-sm font-medium"
              style={{ color: 'var(--sky-ink)' }}
            >
              كلمة المرور الرئيسية
            </label>
            <div className="relative flex items-center">
              <input
                id="owner-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting || cooldownSec > 0}
                placeholder="أدخل كلمة المرور..."
                className="tap-target w-full rounded-xl border px-3.5 pe-12 text-base"
                style={{
                  background: 'var(--sky-bg)',
                  borderColor: 'var(--sky-border)',
                  color: 'var(--sky-ink)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="tap-target absolute end-0 inline-flex items-center justify-center rounded-xl"
                style={{ color: 'var(--sky-muted)' }}
              >
                {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </button>
            </div>
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-2.5 text-sm"
              style={{
                background: 'var(--crimson-wash)',
                borderColor: 'var(--crimson-border)',
                color: 'var(--sky-ink)',
              }}
            >
              <div>{errorMsg}</div>
              {cooldownSec > 0 ? (
                <div className="tabular mt-1 font-semibold">
                  الوقت المتبقي: <bdi dir="ltr">{cooldownSec}s</bdi>
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting || cooldownSec > 0 || !password.trim()}
            className="tap-target w-full rounded-xl border px-4 py-3 text-base font-semibold"
            style={
              submitting || cooldownSec > 0 || !password.trim()
                ? {
                    background: 'var(--sky-bg)',
                    borderColor: 'var(--sky-border)',
                    color: 'var(--sky-muted)',
                    cursor: 'not-allowed',
                  }
                : {
                    background: 'var(--jade)',
                    borderColor: 'var(--jade)',
                    color: 'var(--jade-contrast)',
                  }
            }
          >
            {submitting
              ? 'جارٍ التحقق...'
              : cooldownSec > 0
                ? `انتظر ${cooldownSec} ثانية`
                : 'دخول المحراب'}
          </button>
        </form>
      </section>
    </main>
  );
}
