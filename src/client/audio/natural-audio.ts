import { NATURAL_SOUNDS_CATALOG } from '@/domain/themes';
import type { NaturalSoundId } from '@/domain/types';

/**
 * Zero-music natural non-musical sound player reusing Mohasba's curated natural WAV library (NFR-06).
 * Strictly OFF by default until explicitly enabled by the owner in Settings.
 */
export function playNaturalSound(soundId: NaturalSoundId, volume = 0.7): void {
  if (typeof window === 'undefined') return;
  const meta = NATURAL_SOUNDS_CATALOG.find((s) => s.id === soundId);
  if (!meta) return;

  try {
    const audio = new Audio(meta.file);
    audio.volume = Math.max(0, Math.min(1, volume));
    void audio.play().catch(() => undefined);
  } catch {
    // Ignore autoplay restriction cleanly
  }
}
