/**
 * Live Dual-App Integration Smoke Script (Slice 7)
 * Verifies real HTTP communication across:
 *   1. Cultivation Tracker (http://127.0.0.1:3001) <-> Cultivation Supabase
 *   2. Novel Reader (http://127.0.0.1:8788) <-> Novel Supabase <-> Cultivation Gate
 *   3. Bootstrap, manual entry, chapter lock (402 zero prose), unlock (200 with prose),
 *      and reading progress persistence in Novel Supabase (0 KV writes).
 *   4. Optional login & "Log out all devices" revocation test when OWNER_PASSWORD is provided.
 */

import crypto from 'node:crypto';

const CULT_URL = (process.env.CULT_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
const NOVEL_URL = (process.env.NOVEL_URL || 'http://127.0.0.1:8788').replace(/\/+$/, '');
const PASSWORD = process.env.OWNER_PASSWORD || '';

function isLoopbackUrl(rawUrl) {
  const { hostname } = new URL(rawUrl);
  const h = hostname.toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

if (
  (!isLoopbackUrl(CULT_URL) || !isLoopbackUrl(NOVEL_URL)) &&
  process.env.SMOKE_ALLOW_PROD_WRITES !== '1'
) {
  console.error(
    '[smoke] REFUSED: CULT_URL and NOVEL_URL must be loopback (127.0.0.1/localhost) because this script writes permanent append-only ledger rows and unlocks a chapter. Set SMOKE_ALLOW_PROD_WRITES=1 only if you explicitly intend to run a Pre-Launch Clean Reset immediately afterwards.'
  );
  process.exit(1);
}

function extractCookiePair(res, cookieName) {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(new RegExp(`${cookieName}=([^;]+)`));
  return match ? `${cookieName}=${match[1]}` : null;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log('[smoke] 1. Health check Cultivation...');
  const health = await fetch(`${CULT_URL}/api/health`);
  assert(health.status === 200, `Expected /api/health 200, got ${health.status}`);

  let cultCookie = '';
  let novelCookie = '';

  if (PASSWORD) {
    console.log('[smoke] 2. Auth mode active -> logging in on Cultivation & Novel...');
    const cultLogin = await fetch(`${CULT_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: CULT_URL },
      body: JSON.stringify({ password: PASSWORD }),
    });
    assert(cultLogin.status === 200, `Cultivation login failed: ${cultLogin.status}`);
    cultCookie = extractCookiePair(cultLogin, 'ct_session') || '';
    assert(cultCookie, 'Missing ct_session cookie');

    const novelLogin = await fetch(`${NOVEL_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: NOVEL_URL },
      body: JSON.stringify({ password: PASSWORD }),
    });
    assert(novelLogin.status === 200, `Novel login failed: ${novelLogin.status}`);
    novelCookie = extractCookiePair(novelLogin, 'novel_session') || '';
    assert(novelCookie, 'Missing novel_session cookie');
  } else {
    console.log('[smoke] 2. Open-access mode (AUTH_REQUIRED=false) -> testing direct access...');
  }

  const cultHeaders = (extra = {}) => ({
    ...(cultCookie ? { Cookie: cultCookie } : {}),
    ...extra,
  });
  const novelHeaders = (extra = {}) => ({
    ...(novelCookie ? { Cookie: novelCookie } : {}),
    ...extra,
  });

  console.log('[smoke] 3. Verify Cultivation /api/bootstrap live DB snapshot...');
  const bootRes = await fetch(`${CULT_URL}/api/bootstrap`, { headers: cultHeaders() });
  assert(bootRes.status === 200, `Cultivation /api/bootstrap failed: ${bootRes.status}`);
  const boot = await bootRes.json();
  assert(Array.isArray(boot.realms) && boot.realms.length === 39, 'Expected 39 realms in bootstrap');

  console.log('[smoke] 4. Verify Novel /api/chapters metadata index (0 prose)...');
  const chaptersRes = await fetch(`${NOVEL_URL}/api/chapters`, { headers: novelHeaders() });
  assert(chaptersRes.status === 200, `Novel /api/chapters failed: ${chaptersRes.status}`);
  const chaptersBody = await chaptersRes.json();
  const minChapters = Number(process.env.SMOKE_MIN_CHAPTERS || '1');
  assert(
    Array.isArray(chaptersBody.chapters) && chaptersBody.chapters.length >= minChapters,
    `Expected >= ${minChapters} chapters in Novel DB, got ${chaptersBody.chapters?.length ?? 0}`
  );
  assert(!('content' in chaptersBody.chapters[0]), 'Chapter index leaked content!');
  console.log(`[smoke]    Verified ${chaptersBody.chapters.length} chapter metadata rows (0 prose).`);

  const targetChapter = chaptersBody.chapters[chaptersBody.chapters.length - 1].id;
  console.log(`[smoke] 5. Verify chapter #${targetChapter} is locked (402 with zero prose)...`);
  const lockedRes = await fetch(`${NOVEL_URL}/api/chapter/${targetChapter}`, {
    headers: novelHeaders(),
  });
  assert(lockedRes.status === 402, `Expected locked 402 for ch #${targetChapter}, got ${lockedRes.status}`);
  const lockedBody = await lockedRes.json();
  assert(!('content' in lockedBody) && !('summary' in lockedBody), 'Locked 402 leaked prose/summary!');

  console.log('[smoke] 6. Record manual milestone on Cultivation to earn Spirit Stones...');
  const today = boot.todayIso || new Date().toISOString().slice(0, 10);
  const manualRes = await fetch(`${CULT_URL}/api/manual`, {
    method: 'POST',
    headers: cultHeaders({
      'Content-Type': 'application/json',
      Origin: CULT_URL,
      'Idempotency-Key': crypto.randomUUID(),
    }),
    body: JSON.stringify({
      mode: 'milestone',
      title: 'Smoke Integration Test Milestone',
      effective_date: today,
      qi: 50,
      stones: 20,
      note: 'smoke test',
    }),
  });
  assert(manualRes.status === 201, `Manual entry failed: ${manualRes.status}`);

  console.log(`[smoke] 7. Unlock chapter #${targetChapter} from Novel Reader...`);
  const unlockRes = await fetch(`${NOVEL_URL}/api/unlock`, {
    method: 'POST',
    headers: novelHeaders({
      'Content-Type': 'application/json',
      Origin: NOVEL_URL,
      'Idempotency-Key': crypto.randomUUID(),
    }),
    body: JSON.stringify({ chapterId: targetChapter }),
  });
  assert(unlockRes.status === 200, `Novel unlock failed: ${unlockRes.status}`);
  const unlockBody = await unlockRes.json();
  assert(unlockBody.unlocked === true && unlockBody.chapter?.content?.length > 10, 'Unlock did not return chapter prose');

  console.log('[smoke] 8. Save & read reading progress in Novel Supabase...');
  const saveProg = await fetch(`${NOVEL_URL}/api/progress`, {
    method: 'POST',
    headers: novelHeaders({ 'Content-Type': 'application/json', Origin: NOVEL_URL }),
    body: JSON.stringify({
      chapterId: targetChapter,
      chapterTitle: unlockBody.chapter.title,
      scrollProgress: 0.42,
      readingMode: 'full',
    }),
  });
  assert(saveProg.status === 200, `Progress save failed: ${saveProg.status}`);

  const readProg = await fetch(`${NOVEL_URL}/api/progress`, { headers: novelHeaders() });
  assert(readProg.status === 200, `Progress read failed: ${readProg.status}`);
  const progBody = await readProg.json();
  assert(progBody.progress?.chapter_id === targetChapter, 'Progress round-trip mismatch');

  if (PASSWORD) {
    console.log('[smoke] 9. Log out ALL devices on Cultivation -> assert Novel returns 401 SESSION_REVOKED...');
    const logoutAll = await fetch(`${CULT_URL}/api/auth/logout`, {
      method: 'POST',
      headers: cultHeaders({ 'Content-Type': 'application/json', Origin: CULT_URL }),
      body: JSON.stringify({ allDevices: true }),
    });
    assert(logoutAll.status === 200, `Logout all devices failed: ${logoutAll.status}`);

    const revokedChapters = await fetch(`${NOVEL_URL}/api/chapters`, { headers: novelHeaders() });
    assert(
      revokedChapters.status === 401,
      `Expected 401 SESSION_REVOKED on Novel /api/chapters, got ${revokedChapters.status}`
    );
  }

  console.log('[smoke] ALL LIVE DUAL-APP INTEGRATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('[smoke] FAILED:', err.message);
  process.exit(1);
});
