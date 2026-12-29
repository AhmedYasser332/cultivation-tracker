import type { BootstrapSnapshot } from '@/client/types/bootstrap'
import { assertPublicZeroLeak } from '@/domain/public-privacy'

const current = 'ct_offline_snapshot_v2'
const legacy = 'ct_offline_snapshot_v1'
const allowed = [
  'serverNow','todayIso','authRequired','accountState','settings','settingsVersion','realmProgress',
  'realms','todayBlocks','last7dBlocks','manualStonesUsedToday','personalBests','pendingQuarantineCount',
  'novelGateQuickState','syncStatus','innerWorld','sectSnapshot','journeyHeatmap','staminaBadges',
  'tribulationStatus','behavioralStatus','effectiveDaoHeart','effectiveScore','effectiveBonusPct',
  'availableContribution','equippedAura','effectsRevision','shopRevision','graceMinutes',
  'baseMicroBreakGraceMinutes','graceByDate','densityBonusBp','todayPavilionFlags','inventoryCount'
] as const satisfies readonly (keyof BootstrapSnapshot)[]

type Cache = Pick<Storage,'getItem'|'setItem'|'removeItem'>
export const offlineHints = {sealPendingHint:false,sealWhisperDue:false,heartStrainPoints:0} as const

function project(data:BootstrapSnapshot) {
  const fields = Object.fromEntries(allowed.map(k => [k,data[k]])) as Pick<BootstrapSnapshot,typeof allowed[number]>
  // Never persist live timers, change queues, raw effect payloads or connector details.
  const safe = {
    ...fields,
    inventoryCount: typeof data.inventoryCount === 'number' ? data.inventoryCount : 0,
    activeShopEffects: [],
    accountState:{...data.accountState,toggl_active_entry_json:null,active_effects_json:{}},
    syncStatus:{...data.syncStatus,recentRuns:[]},activeSeclusion:null,pendingCoolingOff:[],
    customRewards:[],connectorsSummary:[],togglProjects:[],mohasbaCatalog:null
  }
  assertPublicZeroLeak(safe)
  return safe
}

export function writeOfflineSnapshot(data:BootstrapSnapshot,storage?:Cache) {
  try {
    const cache=storage ?? window.localStorage
    cache.removeItem(legacy)
    cache.setItem(current,JSON.stringify(project(data),(key,value) =>
      Object.hasOwn(offlineHints,key) ? undefined : value))
  } catch { clearOfflineSnapshot(storage) }
}

export function readOfflineSnapshot(storage?:Cache):BootstrapSnapshot|null {
  try {
    const cache=storage ?? window.localStorage
    cache.removeItem(legacy)
    const raw=cache.getItem(current)
    if (!raw) return null
    const data=JSON.parse(raw)
    if (!data?.settings?.account || !data.accountState || !data.realmProgress ||
      !Array.isArray(data.realms) || !Array.isArray(data.todayBlocks)) throw new Error()
    return {...project(data),...offlineHints}
  } catch {
    clearOfflineSnapshot(storage)
    return null
  }
}

export function clearOfflineSnapshot(storage?:Cache) {
  try {
    const cache=storage ?? window.localStorage
    cache.removeItem(legacy)
    cache.removeItem(current)
  } catch { /* Storage may be disabled. */ }
}
