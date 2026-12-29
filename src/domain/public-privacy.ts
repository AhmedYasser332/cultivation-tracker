const privateKey = /^(?:vault|relapse|inner_demon|innerDemon|habit|streak|crisis|covenant$|whisper$|wound|reasons$)/i
const strictPrivateKey = /^(?:vault|relapse|inner_demon|innerDemon|crisis|covenant$|whisper$|wound)/i
const externalUserMapKeys = new Set(['mohasbaCatalog','action_rules','actions_json','periods_json','mohasba_settings_json'])
const credentials = /^(?:sessions|connector_secrets|auth_rate_limits|lease_hash|token_hash|session_hash|leases)$/i
const wardKeys = new Set(['inner_demon_ward','innerDemonWardActive'])
export const maskedTitles = new Set(['ثبات ختم داخلي','تصدّع ختم داخلي','صدّ هجمة داخلية','إنذار انزلاق ختم'])

type Options = {rawBackup?:boolean; forbiddenValues?:readonly string[]}
export function assertPublicZeroLeak(value:unknown, options:Options={}) {
  const reject = ():never => { throw new Error('PRIVATE_DATA') }
  function checkText(text:string) {
    if (options.forbiddenValues?.some(v => v && text.includes(v))) reject()
  }
  function visit(item:unknown,depth:number,inExternalMap:boolean) {
    if (depth>80) reject()
    if (typeof item==='string') {
      checkText(item)
      if (/^\/?api\/vault(?:\/|$)/i.test(item)) reject()
      return
    }
    if (!item || typeof item!=='object') return
    if (Array.isArray(item)) {
      for (const child of item) visit(child,depth+1,inExternalMap)
      return
    }
    const row = item as Record<string,unknown>
    if (row.kind==='inner_balance' && (row.source!=='tribulation' || !maskedTitles.has(String(row.title)) ||
        row.external_id!=null || JSON.stringify(row.metadata_json)!=='{}')) reject()
    const keyMatcher = inExternalMap ? strictPrivateKey : privateKey
    for (const [key,child] of Object.entries(row)) {
      checkText(key)
      if (credentials.test(key) || (keyMatcher.test(key) && !(options.rawBackup && wardKeys.has(key)))) reject()
      if ((key==='sealPendingHint' || key==='sealWhisperDue') && typeof child!=='boolean') reject()
      if (key==='heartStrainPoints' && (typeof child!=='number' || !Number.isFinite(child) || child<0 || child>25)) reject()
      visit(child,depth+1,inExternalMap || externalUserMapKeys.has(key))
    }
  }
  visit(value,0,false)
}
