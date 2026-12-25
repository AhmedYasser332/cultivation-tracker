import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { register as registerInstrumentation } from '@/instrumentation';
import { isHttpsOrigin, isLoopbackOrigin, resetEnvCacheForTests } from '@/server/config/env';
import { fetchAllByKeyset } from '@/server/db/supabase';
import { resolveClientIp, verifySameOriginCsrf } from '@/server/security/auth';
import {
  decryptSecret,
  encryptSecret,
  hashPasswordScrypt,
  isBlockedIpAddress,
  timingSafeCompare,
  validateSafeExternalUrl,
  verifyPasswordScrypt,
} from '@/server/security/crypto';

const TEST_HEX_KEY = crypto.randomBytes(32).toString('hex');

afterEach(() => {
  resetEnvCacheForTests();
});

describe('Slice 2 server security, crypto, SSRF, CSRF & keyset pagination', () => {
  it('verifies scrypt password hashing and constant-time comparison', () => {
    const hash = hashPasswordScrypt('MyStrongPass!2026');
    expect(hash.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(verifyPasswordScrypt('MyStrongPass!2026', hash)).toBe(true);
    expect(verifyPasswordScrypt('wrong-pass', hash)).toBe(false);

    expect(timingSafeCompare('secret-abc', 'secret-abc')).toBe(true);
    expect(timingSafeCompare('secret-abc', 'secret-abd')).toBe(false);
    expect(timingSafeCompare('short', 'longer-string')).toBe(false);
  });

  it('encrypts/decrypts AES-256-GCM with AAD and rejects tampered AAD or ciphertext', () => {
    const enc = encryptSecret('mhs_dt_super_secret', 'mohasba:1', TEST_HEX_KEY);
    expect(decryptSecret(enc, 'mohasba:1', TEST_HEX_KEY)).toBe('mhs_dt_super_secret');
    expect(() => decryptSecret(enc, 'toggl:1', TEST_HEX_KEY)).toThrow();
    expect(() =>
      decryptSecret({ ...enc, ciphertext: Buffer.from('tampered').toString('base64') }, 'mohasba:1', TEST_HEX_KEY)
    ).toThrow();
  });

  it('blocks all private, loopback, CGNAT, link-local, and IPv4-mapped IPv6 addresses for SSRF', async () => {
    for (const ip of [
      '0.0.0.1',
      '10.0.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.5.1',
      '192.168.1.10',
      '::1',
      '0:0:0:0:0:0:0:1',
      '::7f00:1',
      '64:ff9b::7f00:1',
      'ff02::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ]) {
      expect(isBlockedIpAddress(ip), `expected ${ip} blocked`).toBe(true);
    }

    expect(isBlockedIpAddress('1.1.1.1')).toBe(false);
    expect(isBlockedIpAddress('2606:4700:4700::1111')).toBe(false);

    await expect(validateSafeExternalUrl('http://mohasba.medolingo.me')).rejects.toThrow('SSRF_BLOCKED_SCHEME');
    await expect(validateSafeExternalUrl('https://localhost:3000')).rejects.toThrow('SSRF_BLOCKED_HOST');
    await expect(validateSafeExternalUrl('https://127.0.0.1')).rejects.toThrow('SSRF_BLOCKED_IP');
    await expect(validateSafeExternalUrl('https://[::ffff:127.0.0.1]')).rejects.toThrow('SSRF_BLOCKED_IP');
  });

  it('derives CSRF allowlist, Secure cookie flag, and loopback-only IP fallback strictly from APP_ORIGIN', () => {
    const prodOrigin = 'https://cult.medolingo.me';
    const localOrigin = 'http://127.0.0.1:3001';

    expect(isHttpsOrigin(prodOrigin)).toBe(true);
    expect(isHttpsOrigin(localOrigin)).toBe(false);
    expect(isLoopbackOrigin(prodOrigin)).toBe(false);
    expect(isLoopbackOrigin(localOrigin)).toBe(true);

    // Matching Origin passes even when backend sees plain HTTP req.url behind cloudflared
    const goodProdReq = new Request('http://127.0.0.1:3001/api/settings', {
      method: 'PUT',
      headers: { origin: 'https://cult.medolingo.me' },
    });
    expect(verifySameOriginCsrf(goodProdReq, prodOrigin)).toBe(true);

    // Missing BOTH Origin and Referer fails closed
    const missingHeadersReq = new Request('http://127.0.0.1:3001/api/settings', { method: 'PUT' });
    expect(verifySameOriginCsrf(missingHeadersReq, prodOrigin)).toBe(false);

    // Cross-origin fails closed
    const evilReq = new Request('http://127.0.0.1:3001/api/settings', {
      method: 'PUT',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(verifySameOriginCsrf(evilReq, prodOrigin)).toBe(false);

    // Missing CF-Connecting-IP fails closed in production, falls back to 127.0.0.1 ONLY on loopback APP_ORIGIN
    expect(resolveClientIp(missingHeadersReq, { appOrigin: prodOrigin })).toBeNull();
    expect(resolveClientIp(missingHeadersReq, { appOrigin: localOrigin })).toBe('127.0.0.1');

    const cfReq = new Request('http://127.0.0.1:3001/api/auth/login', {
      headers: { 'cf-connecting-ip': '198.51.100.42' },
    });
    expect(resolveClientIp(cfReq, { appOrigin: prodOrigin })).toBe('198.51.100.42');

    const xffReq = new Request('http://127.0.0.1:3001/api/auth/login', {
      headers: { 'x-forwarded-for': '203.0.113.5, 198.51.100.77' },
    });
    expect(resolveClientIp(xffReq, { appOrigin: prodOrigin })).toBe('198.51.100.77');
  });

  it('paginates exact 1,000-row multiples and >1,000 rows via keyset without HTTP 416 or truncation', async () => {
    const makeDataset = (count: number) =>
      Array.from({ length: count }, (_, idx) => ({ id: idx + 1 }));

    for (const total of [0, 1000, 2350]) {
      const data = makeDataset(total);
      let calls = 0;
      const fetched = await fetchAllByKeyset(
        async (lastCursor, limit) => {
          calls += 1;
          const filtered = lastCursor === null ? data : data.filter((r) => r.id > Number(lastCursor));
          return filtered.slice(0, limit);
        },
        (row) => row.id,
        1000
      );

      expect(fetched).toHaveLength(total);
      if (total > 0) {
        expect(fetched[0]!.id).toBe(1);
        expect(fetched[total - 1]!.id).toBe(total);
      }
      if (total === 1000) {
        // Exact 1,000-row multiple cleanly makes 2 keyset calls (1000 rows, then 0 rows -> stops cleanly)
        expect(calls).toBe(2);
      }
    }

    // Missing orderColumn in select (undefined cursor) throws loudly instead of silent truncation
    await expect(
      fetchAllByKeyset(
        async () => [{ name: 'missing-pk' }],
        (r) => (r as unknown as { id: number }).id,
        1
      )
    ).rejects.toThrow('extractCursor returned null/undefined');
  });

  it('skips instrumentation.ts register() cleanly during phase-production-build without needing runtime secrets', async () => {
    const prevPhase = process.env.NEXT_PHASE;
    const prevRuntime = process.env.NEXT_RUNTIME;
    try {
      process.env.NEXT_RUNTIME = 'nodejs';
      process.env.NEXT_PHASE = 'phase-production-build';
      await expect(registerInstrumentation()).resolves.toBeUndefined();
    } finally {
      if (prevPhase === undefined) delete process.env.NEXT_PHASE;
      else process.env.NEXT_PHASE = prevPhase;
      if (prevRuntime === undefined) delete process.env.NEXT_RUNTIME;
      else process.env.NEXT_RUNTIME = prevRuntime;
    }
  });
});
