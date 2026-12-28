import { describe, expect, it } from 'vitest';
import { APP_TABS, resolveKeyboardShortcut } from '@/domain/shortcuts';

const event = {
  code: 'Digit1', key: '١', ctrlKey: false, altKey: false, metaKey: false, defaultPrevented: false,
};

describe('Command row shortcuts', () => {
  const tabs = ['sanctum', 'world', 'sect', 'shop', 'ledger', 'settings'];
  it('keeps both physical number banks in display order', () => {
    expect(APP_TABS.map(tab => tab.id)).toEqual(tabs);
    for (const bank of ['Digit', 'Numpad']) {
      tabs.forEach((tab, index) => {
        expect(resolveKeyboardShortcut({ ...event, code: bank + (index + 1) })).toBe('nav:' + tab);
      });
      expect(resolveKeyboardShortcut({ ...event, code: bank + '7' })).toBeNull();
    }
  });

  it.each(['ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'repeat', 'isComposing', 'defaultPrevented'])(
    'ignores %s', flag => expect(resolveKeyboardShortcut({ ...event, [flag]: true })).toBeNull()
  );

  it.each(['?', '؟'])('allows shifted help %s', key => {
    expect(resolveKeyboardShortcut({ ...event, key, code: 'Slash', shiftKey: true })).toBe('open:help');
  });
});
