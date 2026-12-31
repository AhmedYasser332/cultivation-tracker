import type { HabitRules } from './rules'
import { DEFAULT_VAULT_SCALING, roundDivBigInt, type VaultScalingNums } from './curve'
export { applyDaoHeartModifiers } from '../dao-heart'

export function calculatePenalty(
  rules: HabitRules,
  qi: number,
  stones: number,
  floorQi: number,
  event: { kind: 'relapse' } | { kind: 'near'; percent: number; wound: boolean },
  scaling: Pick<VaultScalingNums, 'realmGap'> = DEFAULT_VAULT_SCALING
) {
  const percent = event.kind === 'near' ? event.percent : 100
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new RangeError('Invalid percentage')
  const available = Math.max(0, qi - floorQi)
  const scaledLossQi =
    (rules.qi_unit ?? 'fixed') === 'bp'
      ? Math.max(
          1,
          roundDivBigInt(
            BigInt(rules.loss_qi) * BigInt(Math.max(1, Math.round(scaling.realmGap))) * BigInt(percent),
            BigInt(1_000_000)
          )
        )
      : roundDivBigInt(BigInt(rules.loss_qi) * BigInt(percent), BigInt(100))
  const lossQi = Math.min(available, scaledLossQi)
  const lossStones = roundDivBigInt(BigInt(rules.loss_stones) * BigInt(percent), BigInt(100))
  return {
    available,
    lossQi,
    lossStones,
    afterQi: qi - lossQi,
    afterStones: stones - lossStones,
    wound: event.kind === 'relapse' || event.wound ? (rules.wound_points * percent) / 100 : 0,
  }
}
