import { durationParts } from '@/client/vault/time';
import type { VaultViewMode } from '@/domain/vault/contracts';
import s from './vault.module.css';

const pad = (n: number) => String(n).padStart(2, '0');

export function SealDuration({ seconds, mode }: { seconds: number; mode: VaultViewMode }) {
  const { days, hours, minutes } = durationParts(seconds);
  const units = [
    { n: days, label: 'يوم', dual: 'يومان', plural: 'أيام', short: 'ي' },
    { n: hours, label: 'ساعة', dual: 'ساعتان', plural: 'ساعات', short: 'س' },
    { n: minutes, label: 'دقيقة', dual: 'دقيقتان', plural: 'دقائق', short: 'د' },
  ].map(u => ({
    ...u,
    name: u.n === 2 ? u.dual : u.n === 0 || (u.n >= 3 && u.n <= 10) ? u.plural : u.label,
  }));
  const minimal = mode === 'minimal';
  const blocks = mode === 'cards' || mode === 'grid';
  const visible = blocks || days ? units : units.slice(minimal && !hours ? 2 : 1);
  const label = visible.map(u => (u.n === 2 ? u.dual : `${u.n} ${u.name}`)).join(' و');

  return (
    <span dir="rtl" role="group" aria-label={label}
      className={blocks ? s.durationBlocks : minimal ? s.durationMinimal : s.durationInline}>
      {visible.map(({ n, short, name, dual, label }, index) => (
        <span aria-hidden="true" key={short} className={blocks && !index && !days ? s.zeroDays : undefined}>
          {!blocks && index > (minimal ? 1 : 0) && ' · '}
          {minimal && !index && n === 2 ? dual : (
            <>
              <bdi dir="ltr">{blocks || index ? pad(n) : n}</bdi>
              {blocks ? <span>{label}</span> : ' ' + (minimal && !index ? name : short)}
            </>
          )}
        </span>
      ))}
    </span>
  );
}
