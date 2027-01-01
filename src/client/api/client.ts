export interface ApiErrorPayload {
  error?: string;
  code?: string;
  ambiguous?: boolean;
  detail?: string;
  retryAfterSeconds?: number;
  requiredStones?: number;
  stoneBalance?: number;
  creditBalance?: number;
  currentSettingsVersion?: number;
  [key: string]: unknown;
}

const ARABIC_ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'البيانات المدخلة غير صالحة — تحقق من القيم وحاول مجدداً',
  USE_SHOP_CATALOG: 'تعديل عناصر وأسعار المتجر يتم من محرر التأثيرات داخل تبويب المتجر',
  MISSING_IDEMPOTENCY_KEY: 'مفتاح منع التكرار مفقود — أعد المحاولة',
  COUPLED_PENDING_SPLIT_REQUIRED: 'يلزم فصل تعديل سعر البوابة عن تعديل خصائص العنصر في طلبين منفصلين',
  STALE_ITEM: 'تغيّر إصدار العنصر — تم تحديث العرض، حاول مرة أخرى',
  STALE_LOCK: 'تغيّرت حالة قفل العهد — أعد تحديث الصفحة وحاول مجدداً',
  STALE_QUOTE: 'تغيّر السعر أو الرصيد قبل التأكيد — راجع العرض المحدّث',
  TOO_LARGE: 'حجم الطلب أكبر من الحد المسموح',
  RATE_LIMITED: 'طلبات كثيرة متتالية — انتظر لحظات ثم أعد المحاولة',
  UNAVAILABLE: 'الخدمة غير متاحة مؤقتاً — أعد المحاولة بعد قليل',
};

export class ApiRequestError extends Error {
  readonly status: number;
  readonly payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload) {
    super(
      payload.detail ??
        (payload.error ? ARABIC_ERROR_MESSAGES[payload.error] ?? payload.error : `HTTP ${status}`)
    );
    this.status = status;
    this.payload = payload;
  }
}

const IDEM_STORAGE_PREFIX = 'ct_idem:';
const IDEM_TTL_MS = 23 * 3_600_000;

interface StoredIdemEntry {
  key: string;
  ts: number;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ct-${Date.now()}-${Math.random().toString(16).slice(2, 14)}`;
}

/**
 * sessionStorage-persisted Idempotency-Key lifecycle (docs/03-ux-flows.md §3.4):
 * - Keeps & reuses exact UUID on network error / 408 / 409 / 429 / 5xx / 401
 * - Discards & rotates UUID ONLY on terminal 2xx / 400 / 402 / 403 / 404 / 422
 */
export function getOrCreateIdempotencyKey(intentKey: string): string {
  if (typeof window === 'undefined') return generateUuid();
  try {
    const raw = window.sessionStorage.getItem(`${IDEM_STORAGE_PREFIX}${intentKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredIdemEntry;
      if (parsed.key && Date.now() - parsed.ts < IDEM_TTL_MS) {
        return parsed.key;
      }
    }
    const fresh: StoredIdemEntry = { key: generateUuid(), ts: Date.now() };
    window.sessionStorage.setItem(`${IDEM_STORAGE_PREFIX}${intentKey}`, JSON.stringify(fresh));
    return fresh.key;
  } catch {
    return generateUuid();
  }
}

export function clearIdempotencyKey(intentKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`${IDEM_STORAGE_PREFIX}${intentKey}`);
  } catch {
    // Ignore storage restriction
  }
}

function shouldDiscardIdempotencyKey(status: number): boolean {
  if (status >= 200 && status < 300) return true;
  return status === 400 || status === 402 || status === 403 || status === 404 || status === 422;
}

export async function apiFetchJson<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyIntent?: string;
    skipAuthRedirect?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let idemKey: string | null = null;
  if (options.idempotencyIntent) {
    idemKey = getOrCreateIdempotencyKey(options.idempotencyIntent);
    headers['Idempotency-Key'] = idemKey;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      signal: options.signal,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    // Network error -> intentionally KEEP idempotency key for safe retry!
    throw new ApiRequestError(0, {
      error: 'NETWORK_ERROR',
      detail: 'تعذر تأكيد العملية — أعد المحاولة بأمان دون تكرار الخصم أو التسجيل',
    });
  }

  let payload: ApiErrorPayload = {};
  try {
    if (res.status !== 204) {
      const text = await res.text();
      if (text !== '' || res.headers.get('content-length') !== '0') payload = JSON.parse(text);
    }
  } catch {
    if (res.ok) {
      throw new ApiRequestError(res.status, {
        error: 'AMBIGUOUS_RESPONSE', code: 'AMBIGUOUS_RESPONSE', ambiguous: true,
        detail: 'تعذّر تأكيد استجابة الخادم — جارٍ التحقق من نتيجة العملية قبل إعادة المحاولة.',
      });
    }
  }

  if (options.idempotencyIntent && shouldDiscardIdempotencyKey(res.status)) {
    clearIdempotencyKey(options.idempotencyIntent);
  }

  if (res.status === 401 && !options.skipAuthRedirect && typeof window !== 'undefined') {
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
    if (!window.location.pathname.startsWith('/login')) {
      window.location.replace(`/login?returnTo=${returnTo}`);
    }
  }

  if (!res.ok) {
    throw new ApiRequestError(res.status, payload);
  }

  return payload as T;
}

// Keep free-text titles and notes out of persisted intent names.
export async function manualEntryIntent(payload: unknown) {
  const raw = JSON.stringify(payload);
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (subtle) {
    const bytes = new TextEncoder().encode(raw);
    const digest = await subtle.digest('SHA-256', bytes);
    return 'manual:' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback for non-HTTPS LAN dev contexts without SubtleCrypto.
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x01000193);
  }
  return 'manual:' + (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
