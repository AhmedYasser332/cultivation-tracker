import type { ConnectorSource } from '@/domain/types';
import { getEnv } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { decryptSecret, encryptSecret, maskSecretHint } from '@/server/security/crypto';

export interface StoredConnectorSecret {
  source: ConnectorSource;
  secret: string;
  maskedHint: string;
  status: 'connected' | 'needs_reconnect' | 'disabled';
}

export async function saveEncryptedConnectorSecret(params: {
  source: ConnectorSource;
  plaintext: string;
  initialBaseline?: string | null;
}): Promise<{ maskedHint: string }> {
  const env = getEnv();
  const aad = `${params.source}:1`;
  const enc = encryptSecret(params.plaintext, aad, env.APP_ENCRYPTION_KEY);
  const maskedHint = maskSecretHint(params.plaintext);

  await dbRpc.saveConnectorSecretAndBaseline({
    source: params.source,
    ciphertext: enc.ciphertext,
    iv: enc.iv,
    authTag: enc.auth_tag,
    maskedHint,
    initialBaseline: params.initialBaseline ?? null,
  });

  return { maskedHint };
}

export async function loadDecryptedConnectorSecret(
  source: ConnectorSource
): Promise<StoredConnectorSecret | null> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('connector_secrets')
    .select('source, ciphertext, iv, auth_tag, masked_hint, key_version, status')
    .eq('source', source)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load connector secret (${source}): ${error.message}`);
  }
  if (!data || data.status === 'disabled') return null;

  const env = getEnv();
  const aad = `${source}:${data.key_version}`;
  const secret = decryptSecret(
    { ciphertext: data.ciphertext, iv: data.iv, auth_tag: data.auth_tag },
    aad,
    env.APP_ENCRYPTION_KEY
  );

  return {
    source,
    secret,
    maskedHint: data.masked_hint,
    status: data.status,
  };
}

export async function markConnectorNeedsReconnect(source: ConnectorSource): Promise<void> {
  const db = getSupabaseAdmin();
  await db
    .from('connector_secrets')
    .update({ status: 'needs_reconnect', updated_at: new Date().toISOString() })
    .eq('source', source);
}
