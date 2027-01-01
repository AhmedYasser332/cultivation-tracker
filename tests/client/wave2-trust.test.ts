import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SealDuration } from '@/client/components/vault/SealDuration';
import { duration, durationParts } from '@/client/vault/time';
import { apiFetchJson, manualEntryIntent } from '@/client/api/client';
import { unlockChapter } from '@/client/api/unlock-chapter';
import { rebaseDraft } from '@/client/store/settings-draft';
import { validateBootstrap } from '@/client/store/bootstrap-refresh';
import type { BootstrapSnapshot } from '@/client/types/bootstrap';
import { DEFAULT_SETTINGS_CONFIG as settings } from '@/domain/defaults';

afterEach(() => vi.unstubAllGlobals());

describe('seal units', () => {
  it.each([
    [0, 0, 0, 0], [59, 0, 0, 0], [1800, 0, 0, 30], [16200, 0, 4, 30],
    [86400, 1, 0, 0], [468000, 5, 10, 0], [-1, 0, 0, 0],
  ])('labels %i seconds in RTL', (seconds, days, hours, minutes) => {
    expect(durationParts(seconds)).toEqual({ days, hours, minutes });
    const padded = [days, hours, minutes].map(n => String(n).padStart(2, '0'));
    expect(duration(seconds)).toBe(padded.join(':'));
    for (const mode of ['cards', 'grid', 'minimal', 'compact'] as const) {
      const html = renderToStaticMarkup(createElement(SealDuration, { seconds, mode }));
      const text = html.replace(/<[^>]+>/g, '');
      expect(text).not.toContain(':');
      expect(html).toContain('aria-label=');
      expect(html).toContain('<bdi dir="ltr">');
      if (mode === 'cards' || mode === 'grid') {
        expect(text).toEqual(padded[0] + 'يوم' + padded[1] + 'ساعة' + padded[2] + 'دقيقة');
        expect(html.includes('zeroDays')).toBe(!days);
      } else if (seconds === 468000) {
        expect(text).toEqual(mode === 'minimal' ? '5 أيام10 س · 00 د' : '5 ي · 10 س · 00 د');
      } else if (seconds === 16200) {
        expect(text).toEqual(mode === 'minimal' ? '4 ساعات30 د' : '4 س · 30 د');
      }
    }
  });
});

function mockBrowser() {
  const storage = new Map<string, string>();
  vi.stubGlobal('window', { sessionStorage: {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  } });
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  return { fetch, storage };
}

it.each(['{"charged":', '', '  '])('retains the key on ambiguous 200 %j', async text => {
  const { fetch, storage } = mockBrowser();
  fetch.mockResolvedValueOnce(new Response(text)).mockResolvedValueOnce(Response.json({ ok: true }));
  const send = () => apiFetchJson('/buy', { method: 'POST', idempotencyIntent: 'buy' });
  await expect(send()).rejects.toMatchObject({ payload: { error: 'AMBIGUOUS_RESPONSE', ambiguous: true } });
  expect(storage.size).toBe(1);
  await send();
  expect(fetch.mock.calls[0]![1]!.headers).toEqual(fetch.mock.calls[1]![1]!.headers);
  expect(storage.size).toBe(0);
});

it('accepts an explicit empty response and rejects incomplete bootstrap snapshots', async () => {
  const { fetch } = mockBrowser();
  fetch.mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response('', { headers: { 'Content-Length': '0' } }));
  await expect(apiFetchJson('/empty')).resolves.toEqual({});
  await expect(apiFetchJson('/empty')).resolves.toEqual({});
  expect(() => validateBootstrap({ settings } as BootstrapSnapshot)).toThrow();
});

it('sends explicit price consent and exposes a changed quote without automatically accepting it', async () => {
  const { fetch } = mockBrowser();
  const agreement = { expectedPaymentMethod: 'stones', maxStoneCharge: 18, allowDebt: false } as const;
  const quote = { error: 'QUOTE_CHANGED', actualPaymentMethod: 'debt', actualStoneCharge: 22, surcharge: 4 };
  fetch.mockResolvedValueOnce(Response.json(quote, { status: 409 }));
  await expect(unlockChapter('novel', 401, agreement)).rejects.toMatchObject({ status: 409, payload: quote });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetch.mock.calls[0]![1]!.body))).toEqual(agreement);
});

it('isolates edited manual payloads without persisting free text', async () => {
  const entry = { duration_minutes: 30, note: 'private' };
  const original = await manualEntryIntent(entry);
  expect(original).not.toContain(entry.note);
  expect(await manualEntryIntent({ ...entry })).toBe(original);
  expect(await manualEntryIntent({ ...entry, note: 'edited' })).not.toBe(original);
  expect(await manualEntryIntent({ ...entry, duration_minutes: 31 })).not.toBe(original);
});

it('rebases only unsent edits and preserves the settings version the user started with', () => {
  const submitted = { base: settings, baseSettingsVersion: 2, draftRevision: 1,
    value: { ...settings, toggl: { ...settings.toggl, poll_interval_minutes: 30 } } };
  const current = { ...submitted, draftRevision: 2,
    value: { ...submitted.value, toggl: { ...submitted.value.toggl, micro_break_grace_minutes: 5 } } };
  const latest = { ...settings, toggl: { ...settings.toggl, poll_interval_minutes: 40 } };
  expect(rebaseDraft(submitted, latest, 3, submitted)).toBeNull();
  const saved = rebaseDraft(current, latest, 3, submitted);
  expect(saved?.value.toggl).toMatchObject({ poll_interval_minutes: 40, micro_break_grace_minutes: 5 });
  expect(saved?.baseSettingsVersion).toBe(3);
  expect(rebaseDraft(current, latest, 3)?.value.toggl.poll_interval_minutes).toBe(30);
  expect(current.baseSettingsVersion).toBe(2);
});
