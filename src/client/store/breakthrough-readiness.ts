import type { BootstrapSnapshot } from '@/client/types/bootstrap';
import { computeRealmProgress } from '@/domain/realms';

export function breakthroughReadiness(data: BootstrapSnapshot) {
  const { realmProgress, accountState, settings, activeEffects, innerWorld } = data;
  const pillActive = Boolean(activeEffects?.bottleneck_pill_active) || (data.bottleneckBonusQi ?? 0) > 0 || (data.bottleneckHeartReduction ?? 0) > 0;
  const bonus = pillActive ? (data.bottleneckBonusQi ?? 200) : 0;
  const heartReduction = pillActive ? (data.bottleneckHeartReduction ?? 10) : 0;
  const qi = Number(accountState.cumulative_qi) + bonus;
  const progress = pillActive
    ? computeRealmProgress(qi, accountState.current_realm_rank, data.realms, settings.progression.realm_pacing_scale)
    : realmProgress;
  const heart = data.effectiveDaoHeart?.effectiveScorePct ?? accountState.dao_heart_score;
  const required = settings.progression.require_dao_heart_for_breakthrough
    ? Math.max(0, settings.progression.min_breakthrough_dao_heart - heartReduction) : 0;
  const horizon = innerWorld?.foundationGatesEnabled && progress.nextRealm && (
    (innerWorld.fledglingColorLevel != null && progress.nextRealm.rank > innerWorld.fledglingCeilingRank) ||
    (innerWorld.immortalPotentialTier != null && progress.nextRealm.rank > innerWorld.immortalCeilingRank)
  );
  const blocked = horizon ? 'أعد صقل الأساس لفتح الأفق التالي' : heart < required ? 'قلب الداو دون الحد المطلوب' : null;
  return { progress, bonus, heartReduction, heart, required, blocked, surplus: Math.max(0, qi - (progress.nextThreshold ?? qi)) };
}
