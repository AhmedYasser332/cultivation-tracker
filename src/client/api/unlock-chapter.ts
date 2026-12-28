import { emitStageEvent } from '@/client/store/stage-events';
import { apiFetchJson } from './client';

export async function unlockChapter(slug: string, chapter: number) {
  const res = await apiFetchJson<{ paymentMethod?: string; charged?: number; alreadyUnlocked?: boolean }>(
    `/api/shop/chapters/${encodeURIComponent(slug)}/${chapter}/unlock`,
    { method: 'POST', idempotencyIntent: `unlock:${slug}:${chapter}` }
  );
  if (!res.alreadyUnlocked) {
    const currency = res.paymentMethod === 'credit' ? 'credits' : 'stones';
    emitStageEvent('claim', {
      titleAr: `تم فتح الفصل ${chapter}`,
      subtitleAr: res.paymentMethod === 'debt' ? 'بالاستدانة الطارئة' : undefined,
      deltas: { [currency]: -(res.charged ?? 0) },
    });
  }
  return res;
}
