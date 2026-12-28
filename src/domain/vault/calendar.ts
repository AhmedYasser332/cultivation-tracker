import { addDaysIso, getIsoDayOfWeek } from '../dao-heart'
import type { HabitRules } from './rules'

type Event = { occurredAt:string; kind:'near'|'relapse'|'resist'|'offline_resist'|'salve'|'redemption' }
type Schedule = { startsAt:string; savings:HabitRules['savings'] }
type Input = {
  month:string; zone:string; trackedAt:string; now:string; archivedAt?:string|null
  events:Event[]; schedule?:Schedule[]
}

// Search for the first instant of a civil date, including dates with no local midnight.
function startOfDate(date:string, local:(ms:number)=>string) {
  const midnight = Date.parse(date+'T00:00:00Z')
  let lo = midnight-86400000, hi = midnight+86400000
  while (lo < hi) {
    const mid = Math.floor((lo+hi)/2)
    if (local(mid) < date) lo=mid+1
    else hi=mid
  }
  return lo
}

export function buildCalendar({month,zone,trackedAt,now,archivedAt,events,schedule=[]}:Input) {
  const formatter = new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
  const local = (ms:number) => formatter.format(ms)
  const start = Date.parse(trackedAt), stop = Date.parse(archivedAt ?? now)
  const today = local(Date.parse(now))
  const counts = new Map<string,{ relapse:number; near:number; resisted:number }>()
  const ends:number[] = []
  for (const e of events) {
    const at = Date.parse(e.occurredAt)
    if (at < start || at > stop || e.kind === 'salve' || e.kind === 'redemption') continue
    const day = local(at)
    const row = counts.get(day) ?? { relapse:0, near:0, resisted:0 }
    if (e.kind === 'relapse') ends.push(at)
    row[e.kind === 'relapse' || e.kind === 'near' ? e.kind : 'resisted']++
    counts.set(day,row)
  }

  const first = month+'-01'
  const gridStart = addDaysIso(first,-getIsoDayOfWeek(first))
  const days = Array.from({length:42}, (_,i) => {
    const date = addDaysIso(gridStart,i)
    const n = counts.get(date) ?? { relapse:0, near:0, resisted:0 }
    const state = !date.startsWith(month) ? 'blank' : date > today ? 'future'
      : date < local(start) || date > local(stop) ? 'blank'
      : n.relapse ? 'relapse' : n.near ? 'near' : n.resisted ? 'resisted' : 'clean'
    return { date,state,counts:n,provisional:date === today && !archivedAt }
  })

  const periods = schedule.map(s => ({ start:Date.parse(s.startsAt), savings:s.savings }))
    .sort((a,b) => a.start-b.start)
  const currencies = new Set(periods.flatMap(p => p.savings ? [p.savings.currency] : []))
  if (currencies.size > 1) throw new Error('Mixed currencies')
  let clean = 0, monthClean = 0, minor = 0, minutes = 0
  let from = startOfDate(local(start),local)
  for (let d=local(start); from<stop; d=addDaysIso(d,1)) {
    const to = startOfDate(addDaysIso(d,1),local)
    if (to>from && !counts.get(d)?.relapse) {
      const a = Math.max(start,from), b = Math.min(stop,to)
      clean += b-a
      if (d.startsWith(month)) monthClean += b-a
      periods.forEach(({start,savings},i) => {
        if (!savings) return
        const fraction = Math.max(0,Math.min(b,periods[i+1]?.start ?? b)-Math.max(a,start))/(to-from)
        minor += savings.minorUnitsPerDay*fraction
        minutes += savings.minutesPerDay*fraction
      })
    }
    from=to
  }
  let last = start, best = 0
  for (const end of ends.sort((a,b) => a-b)) {
    best=Math.max(best,end-last)
    last=end
  }
  return {
    days,cleanSeconds:clean/1000,monthCleanSeconds:monthClean/1000,
    cleanRate:stop > start ? 100*clean/(stop-start) : null,
    bestSeconds:Math.max(best,stop-last)/1000,liveSeconds:archivedAt ? null : (stop-last)/1000,
    averageSeconds:ends.length ? (last-start)/ends.length/1000 : null,
    savedMinor:currencies.size ? Math.round(minor) : null,
    savedMinutes:currencies.size ? Math.round(minutes) : null
  }
}
