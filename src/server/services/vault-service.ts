import {z} from 'zod'
import {
  VaultCommandSchema, VaultQuerySchema, VaultResults, changedPreview, PairedArchiveSchema
} from '@/domain/vault/contracts'
import {assertPublicZeroLeak} from '@/domain/public-privacy'
import {SettingsConfigSchema} from '@/domain/validation'
import {validateRealmsList} from '@/domain/realms'
import {dbRpc,type RpcStatusBody} from '@/server/db/rpc'
import {requireIdempotencyKey,jsonNoStore} from '@/server/security/auth'
import {decryptPrivateBackup,encryptPrivateBackup,requireVaultSessionAndLease} from '@/server/security/vault'
import {intentHash} from './shop-catalog-service'

const groups = {
  open:'open',close:'close',read:'vaultRead',write:'vaultWrite',export:'backup',restore:'backup'
} as const
const headers = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}
const archiveLimit = 8*1024*1024
const invalid = () => jsonNoStore({error:'VALIDATION_ERROR'},400)
const tooLarge = () => jsonNoStore({error:'TOO_LARGE'},413)
const unavailable = () => jsonNoStore({error:'UNAVAILABLE'},503)
const codes = new Set(['LOCKED','IDEMPOTENCY_MISMATCH','REFRESH_REQUIRED','NOT_FOUND','VALIDATION_ERROR','WORKSPACE_NOT_EMPTY'])

async function readBody(req:Request,binary:boolean) {
  const type = req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (type !== (binary ? 'application/octet-stream' : 'application/json')) return invalid()
  const limit = binary ? archiveLimit : 32768
  if (Number(req.headers.get('content-length')) > limit) return tooLarge()
  const reader = req.body?.getReader()
  if (!reader) return invalid()
  let length = 0
  const parts:Uint8Array[] = []
  while (true) {
    const {value,done} = await reader.read()
    if (done) break
    length += value.byteLength
    if (length>limit) {
      await reader.cancel()
      return tooLarge()
    }
    parts.push(value)
  }
  return Buffer.concat(parts)
}

function errorResponse({status,body}:RpcStatusBody) {
  if (status===409 && body.error==='PREVIEW_CHANGED') {
    return jsonNoStore(changedPreview.parse(body),409)
  }
  return typeof body.error==='string' && codes.has(body.error)
    ? jsonNoStore({error:body.error},status) : unavailable()
}

function archive(raw:unknown) {
  const doc = PairedArchiveSchema.parse(raw)
  assertPublicZeroLeak(doc.public,{rawBackup:true})
  if (!validateRealmsList(doc.public.realm_definitions).ok ||
      doc.public.settings_versions.some(v => !SettingsConfigSchema.safeParse(v.config_json).success)) {
    throw new Error('INVALID_ARCHIVE')
  }
  return doc
}

async function handle(route:keyof typeof groups,req:Request):Promise<Response> {
  if (new URL(req.url).search) return invalid()
  const admission = await requireVaultSessionAndLease(req,groups[route])
  if (admission instanceof Response) return admission
  const {raw:lease,...auth} = admission
  const idem = route==='write' || route==='restore' ? requireIdempotencyKey(req) : {ok:true as const,key:''}
  if (!idem.ok) return idem.response
  const bytes = await readBody(req,route==='restore')
  if (bytes instanceof Response) return bytes
  let result:RpcStatusBody
  let operation:keyof typeof VaultResults
  if (route==='restore') {
    let doc
    try { doc=archive(decryptPrivateBackup(bytes)) } catch { return invalid() }
    result=await dbRpc.vaultRestore(auth,doc,idem.key,intentHash(doc))
    operation='restore'
  } else {
    let raw:unknown
    try { raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) } catch { return invalid() }
    if (route==='write') {
      const checked=VaultCommandSchema.safeParse(raw)
      if (!checked.success) return invalid()
      operation=checked.data.op
      result=await dbRpc.vaultWrite(auth,checked.data,idem.key,intentHash(checked.data))
    } else if (route==='read') {
      const checked=VaultQuerySchema.safeParse(raw)
      if (!checked.success) return invalid()
      operation=checked.data.op
      result=await dbRpc.vaultRead(auth,checked.data)
    } else {
      if (!z.strictObject({}).safeParse(raw).success) return invalid()
      if (route==='export') {
        result=await dbRpc.vaultExport(auth)
        if (result.status!==200) return errorResponse(result)
        const bytes=encryptPrivateBackup(archive(result.body))
        if (bytes.byteLength>archiveLimit) return tooLarge()
        return new Response(new Uint8Array(bytes),{headers:{
          ...headers,'Content-Type':'application/octet-stream',
          'Content-Disposition':'attachment; filename="archive-v2.bin"'
        }})
      }
      operation=route
      result=await (route==='open' ? dbRpc.vaultOpen(auth) : dbRpc.vaultClose(auth))
    }
  }
  if (result.status!==200) return errorResponse(result)
  const body=VaultResults[operation].parse(result.body)
  return jsonNoStore(route==='open' ? {...body,lease} : body)
}

export function vaultHandler(route:keyof typeof groups) {
  return async (req:Request) => {
    let response:Response
    try { response=await handle(route,req) } catch { response=unavailable() }
    for (const [k,v] of Object.entries(headers)) response.headers.set(k,v)
    return response
  }
}
