import { emitStageEvent } from '@/client/store/stage-events';
import type { ChapterAgreement } from '@/domain/validation';
import { apiFetchJson } from './client';

export async function unlockChapter(slug: string, chapter: number, agreement: ChapterAgreement) {
  const res = await apiFetchJson<{ paymentMethod?: string; charged?: number; alreadyUnlocked?: boolean }>(
    `/api/shop/chapters/${encodeURIComponent(slug)}/${chapter}/unlock`,
    {
      method: 'POST', body: agreement,
      idempotencyIntent: `unlock:${slug}:${chapter}:${JSON.stringify(agreement)}`,
    }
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
