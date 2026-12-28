import type { HabitRules } from './rules'
export { applyDaoHeartModifiers } from '../dao-heart'

export function calculatePenalty(rules:HabitRules, qi:number, stones:number, floorQi:number,
  event: {kind:'relapse'} | {kind:'near'; percent:number; wound:boolean}) {
  const percent = event.kind === 'near' ? event.percent : 100
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new RangeError('Invalid percentage')
  const available = Math.max(0,qi-floorQi)
  const lossQi = Math.min(available,Math.round(rules.loss_qi*percent/100))
  const lossStones = Math.round(rules.loss_stones*percent/100)
  return {
    available, lossQi, lossStones, afterQi:qi-lossQi, afterStones:stones-lossStones,
    wound:event.kind === 'relapse' || event.wound ? rules.wound_points*percent/100 : 0
  }
}
