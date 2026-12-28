import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { getEnv, isLoopbackOrigin } from '@/server/config/env'
import { getSupabaseAdmin } from '@/server/db/supabase'
import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from './auth'
import { sha256Hex } from './crypto'
import { rateLimit, type RateGroup } from './rate-limit'

export const generateVaultLeaseToken = () => randomBytes(32).toString('base64url')
export const hashVaultLease = (raw:string) => sha256Hex(raw)

export function readVaultLeaseHeader(req:Request) {
  const raw = req.headers.get('X-Vault-Lease')
  if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null
  return Buffer.from(raw,'base64url').toString('base64url') === raw ? raw : null
}

export async function requireVaultSessionAndLease(req:Request, group:RateGroup|'close'='vaultRead') {
  const csrf = requireOwnerMutation(req)
  if (csrf) return csrf
  const auth = await requireOwnerSession(req)
  if (!auth.ok) return auth.response
  const sessionHash = auth.tokenHash
  const limited = group !== 'close' && rateLimit(req,sessionHash,group)
  if (limited) return limited
  const raw = group === 'open' ? generateVaultLeaseToken() : readVaultLeaseHeader(req)
  const locked = () => jsonNoStore({error:'LOCKED'},403)
  if (!raw) return locked()

  // The synthetic owner only exists for local development. SQL always requires the real FK.
  if (sessionHash === 'open-access-mode') {
    const env = getEnv()
    if (env.AUTH_REQUIRED || !isLoopbackOrigin(env.APP_ORIGIN) || process.env.NODE_ENV === 'production') return locked()
    if (group === 'open') {
      const {error} = await getSupabaseAdmin().from('sessions').upsert({
        token_hash:sessionHash,expires_at:new Date(Date.now()+3600000).toISOString()
      },{onConflict:'token_hash'})
      if (error) return locked()
    }
  }
  return { sessionHash,leaseHash:hashVaultLease(raw),raw }
}

function material() {
  const env = getEnv()
  const key = env.VAULT_BACKUP_KEY ? Buffer.from(env.VAULT_BACKUP_KEY,'hex')
    : Buffer.from(hkdfSync('sha256',Buffer.from(env.APP_ENCRYPTION_KEY,'hex'),
      'cultivation-vault-backup-v1','aes-256-gcm',32))
  const header = Buffer.from(JSON.stringify({ magic:'CTARCHIVE', version:1, keyId:sha256Hex(key).slice(0,16) }))
  return { key,header }
}

// Fixed-width canonical header, 96-bit nonce, ciphertext, 128-bit authentication tag.
export function encryptPrivateBackup(doc:unknown):Buffer {
  const {key,header} = material()
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm',key,nonce)
  cipher.setAAD(header)
  return Buffer.concat([header,nonce,cipher.update(JSON.stringify(doc),'utf8'),cipher.final(),cipher.getAuthTag()])
}

export function decryptPrivateBackup(bytes:Uint8Array):unknown {
  try {
    const {key,header} = material()
    const data = Buffer.from(bytes)
    const n = header.length
    if (data.length <= n+28 || !data.subarray(0,n).equals(header)) throw new Error()
    const decipher = createDecipheriv('aes-256-gcm',key,data.subarray(n,n+12))
    decipher.setAAD(header)
    decipher.setAuthTag(data.subarray(-16))
    const plain = Buffer.concat([decipher.update(data.subarray(n+12,-16)),decipher.final()])
    return JSON.parse(plain.toString('utf8'))
  } catch {
    throw new Error('INVALID_ARCHIVE')
  }
}
