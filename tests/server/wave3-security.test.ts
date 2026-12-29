import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {resetEnvCacheForTests} from '@/server/config/env'
import {decryptPrivateBackup,encryptPrivateBackup,generateVaultLeaseToken,hashVaultLease,readVaultLeaseHeader} from '@/server/security/vault'
import {assertPublicZeroLeak} from '@/domain/public-privacy'
import {clearOfflineSnapshot,readOfflineSnapshot,writeOfflineSnapshot} from '@/client/store/offline-snapshot'
import type {BootstrapSnapshot} from '@/client/types/bootstrap'
import {maskInnerBalance} from '@/server/services/ledger-service'
import {POST as read} from '@/app/api/vault/read/route'
import {POST as open} from '@/app/api/vault/open/route'
import {POST as restore} from '@/app/api/vault/restore/route'
import {dbRpc} from '@/server/db/rpc'
import {getSupabaseAdmin} from '@/server/db/supabase'

vi.mock('@/server/db/supabase',()=>({getSupabaseAdmin:vi.fn()}))
const origin='http://127.0.0.1:3001'
beforeEach(()=>{
  for (const [key,value] of Object.entries({
    APP_ORIGIN:origin,AUTH_REQUIRED:'false',SUPABASE_URL:origin,SUPABASE_SERVICE_ROLE_KEY:'a'.repeat(40),
    APP_ENCRYPTION_KEY:'a'.repeat(64),VAULT_BACKUP_KEY:'',CRON_SECRET:'b'.repeat(40),CULTIVATION_GATE_SECRET:'c'.repeat(40)
  })) vi.stubEnv(key,value)
  resetEnvCacheForTests()
})
afterEach(()=>{
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  resetEnvCacheForTests()
})

describe('leases and authenticated archives',()=>{
  it('uses unique 256-bit tokens and canonical base64url headers',()=>{
    const tokens=new Set(Array.from({length:128},generateVaultLeaseToken))
    expect(tokens.size).toBe(128)
    const raw=generateVaultLeaseToken()
    expect(Buffer.from(raw,'base64url')).toHaveLength(32)
    expect(hashVaultLease(raw)).toMatch(/^[a-f0-9]{64}$/)
    for (const token of [raw,raw+'=',raw.slice(1),'*'.repeat(43)]) {
      expect(readVaultLeaseHeader(new Request(origin,{headers:{'X-Vault-Lease':token}}))).toBe(token===raw?raw:null)
    }
  })
  it.each(['','b'.repeat(64)])('checks header, nonce, ciphertext, tag and key',key=>{
    vi.stubEnv('VAULT_BACKUP_KEY',key)
    const doc={format:2,private:{title:'private-sentinel'}}
    const bytes=encryptPrivateBackup(doc)
    expect(bytes.includes('private-sentinel')).toBe(false)
    expect(decryptPrivateBackup(bytes)).toEqual(doc)
    expect(bytes.equals(encryptPrivateBackup(doc))).toBe(false)
    for (const i of [0,bytes.indexOf(125)+2,bytes.length-20,bytes.length-1]) {
      const changed=Buffer.from(bytes)
      changed[i]=changed[i]!^1
      expect(()=>decryptPrivateBackup(changed)).toThrow('INVALID_ARCHIVE')
    }
    vi.stubEnv('VAULT_BACKUP_KEY','c'.repeat(64))
    resetEnvCacheForTests()
    expect(()=>decryptPrivateBackup(bytes)).toThrow('INVALID_ARCHIVE')
  })
})

describe('public projections',()=>{
  it.each(['VaUlTRecord','RELAPSE','inner_demon_events','innerDemonWardActive','habitId','streak',
    'crisisId','covenant','whisper','wound','reasons','sessions','auth_rate_limits','connector_secrets'])('rejects nested %s',key=>{
    expect(()=>assertPublicZeroLeak({a:[{nested:{[key]:null}}]})).toThrow('PRIVATE_DATA')
  })
  it('rejects sentinels even in ordinary keys and nested receipt values',()=>{
    const forbiddenValues=['synthetic-secret-title','a95c3781-74bd-49c8-9493-42bc0207f164']
    for (const v of forbiddenValues) {
      expect(()=>assertPublicZeroLeak({a:[{response_body:{text:v}}]},{forbiddenValues})).toThrow('PRIVATE_DATA')
      expect(()=>assertPublicZeroLeak({[v]:true},{forbiddenValues})).toThrow('PRIVATE_DATA')
    }
  })
  it('permits only the neutral hints and exact raw backup exceptions',()=>{
    assertPublicZeroLeak({sealPendingHint:true,sealWhisperDue:false,heartStrainPoints:2.5})
    assertPublicZeroLeak({inner_demon_ward:{},innerDemonWardActive:true},{rawBackup:true})
    assertPublicZeroLeak({mohasbaCatalog:{actions_json:[{id:'habit_fajr',streak_count:7}]},settings:{mohasba:{action_rules:{habit_fajr:{base_qi:10}}}}})
    expect(()=>assertPublicZeroLeak({mohasbaCatalog:{actions_json:[{vault_secret:1}]}})).toThrow('PRIVATE_DATA')
    expect(()=>assertPublicZeroLeak({inner_demon_ward:{vault:0}},{rawBackup:true})).toThrow()
    expect(()=>assertPublicZeroLeak({heartStrainPoints:'private'})).toThrow()
  })
  it('masks unknown titles and drops metadata, external IDs and enrichment',()=>{
    const row={kind:'inner_balance',source:'manual',title:'private',metadata_json:{habitId:'secret'},
      external_id:'secret',projects:['secret'],qi_delta:5}
    expect(maskInnerBalance(row)).toMatchObject({title:'توازن داخلي',metadata_json:{},external_id:null,source:'tribulation',qi_delta:5})
    expect(JSON.stringify(maskInnerBalance(row))).not.toContain('secret')
    for (const title of ['ثبات ختم داخلي','تصدّع ختم داخلي','صدّ هجمة داخلية','إنذار انزلاق ختم']) {
      expect(maskInnerBalance({...row,title}).title).toBe(title)
    }
  })
  it('removes legacy storage on read, write and clear and drops private hints offline',()=>{
    const data=new Map<string,string>()
    const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k)}
    const legacy='ct_offline_snapshot_v1'
    data.set(legacy,'old')
    writeOfflineSnapshot({settings:{account:{}},accountState:{},realmProgress:{},realms:[],todayBlocks:[],
      sealPendingHint:true,sealWhisperDue:true,heartStrainPoints:9,extra:'secret'} as unknown as BootstrapSnapshot,storage)
    expect(data.has(legacy)).toBe(false)
    expect(data.get('ct_offline_snapshot_v2')).not.toMatch(/secret|sealPendingHint|sealWhisperDue|heartStrainPoints/)
    data.set(legacy,'old')
    expect(readOfflineSnapshot(storage)).toMatchObject({sealPendingHint:false,sealWhisperDue:false,heartStrainPoints:0})
    expect(data.has(legacy)).toBe(false)
    data.set(legacy,'old')
    clearOfflineSnapshot(storage)
    expect(data.size).toBe(0)
  })
})

describe('private transport',()=>{
  const request=(body:string,headers:Record<string,string>={})=>new Request(origin,{
    method:'POST',body,headers:{origin,'content-type':'application/json','x-vault-lease':generateVaultLeaseToken(),...headers}
  })
  it('rejects foreign origin, missing lease, invalid inputs and oversized streams before RPC',async()=>{
    for (const [req,status] of [
      [request('{}',{origin:'https://foreign.invalid'}),403],[request('{}',{'x-vault-lease':''}),403],
      [request('{"op":"history","habitId":"bad"}'),400],[request('{"op":"snapshot","other":1}'),400],
      [request('{"op":"history","habitId":"11111111-1111-4111-8111-111111111111","day":"2026-13-40"}'),400],
      [request('{"op":"history","habitId":"11111111-1111-4111-8111-111111111111","includeBuckets":"no"}'),400],
      [request('a'.repeat(32769)),413]
    ] as const) {
      const res=await read(req)
      expect(res.status).toBe(status)
      expect(res.headers.get('cache-control')).toBe('private, no-store')
      expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    }
    expect(getSupabaseAdmin).not.toHaveBeenCalled()
  })
  it('fails closed outside development and with a missing required cookie',async()=>{
    vi.stubEnv('APP_ORIGIN','https://example.org')
    expect((await open(request('{}',{origin:'https://example.org'}))).status).toBe(403)
    vi.stubEnv('AUTH_REQUIRED','true')
    vi.stubEnv('OWNER_PASSWORD_HASH','scrypt$16384$8$1$abcd$abcd')
    resetEnvCacheForTests()
    expect((await read(request('{}',{origin:'https://example.org'}))).status).toBe(401)
    expect(getSupabaseAdmin).not.toHaveBeenCalled()
  })
  it('binds loopback development leases to a server-managed foreign key',async()=>{
    const upsert=vi.fn().mockResolvedValue({error:null})
    const from=vi.fn(()=>({upsert}))
    vi.mocked(getSupabaseAdmin).mockReturnValue({from} as unknown as ReturnType<typeof getSupabaseAdmin>)
    const issue=vi.spyOn(dbRpc,'vaultOpen').mockResolvedValue({
      status:200,body:{expiresAt:'2026-01-01T00:03:00Z',serverNow:'2026-01-01T00:00:00Z'}
    })
    const res=await open(request('{}'))
    expect(res.status).toBe(200)
    expect(from).toHaveBeenCalledWith('sessions')
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({token_hash:'open-access-mode'}),{onConflict:'token_hash'})
    const body=await res.json()
    expect(issue.mock.calls[0]?.[0].leaseHash).toBe(hashVaultLease(body.lease))
    expect(issue.mock.calls[0]?.[0]).not.toHaveProperty('raw')
    expect(body).not.toHaveProperty('leaseHash')
  })
  it('enforces the encrypted restore size cap before reading or decrypting',async()=>{
    const res=await restore(request('x',{'content-type':'application/octet-stream','idempotency-key':'restore-2',
      'content-length':String(8*1024*1024+1)}))
    expect(res.status).toBe(413)
    expect(getSupabaseAdmin).not.toHaveBeenCalled()
  })
  it('redacts exceptions and verifies the archive before restore',async()=>{
    vi.spyOn(dbRpc,'vaultRead').mockRejectedValue(new Error('secret-sentinel'))
    const res=await read(request('{"op":"snapshot"}'))
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('secret-sentinel')
    const bad=await restore(request('secret-sentinel',{'content-type':'application/octet-stream','idempotency-key':'restore-1'}))
    expect(bad.status).toBe(400)
    expect(getSupabaseAdmin).not.toHaveBeenCalled()
  })
  it('accepts only a typed replacement preview for a stale digest',async()=>{
    vi.spyOn(dbRpc,'vaultRead').mockResolvedValue({status:409,body:{error:'PREVIEW_CHANGED',preview:{secret:'sentinel'}}})
    const res=await read(request('{"op":"snapshot"}'))
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('sentinel')
  })
})
