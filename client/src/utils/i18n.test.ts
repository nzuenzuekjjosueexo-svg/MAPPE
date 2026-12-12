import assert from 'node:assert/strict';
import test from 'node:test';
import { I18N_MESSAGES, translateServerError } from '../i18n';
import { detectDefaultLocale, sanitizePrefs } from '../prefs/prefs';

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object') return [prefix];
  if (Array.isArray(obj)) {
    return [`${prefix}[${obj.length}]`];
  }
  const keys: string[] = [];
  for (const k of Object.keys(obj as Record<string, unknown>).sort()) {
    const nextPrefix = prefix ? `${prefix}.${k}` : k;
    keys.push(...collectKeys((obj as Record<string, unknown>)[k], nextPrefix));
  }
  return keys;
}

test('i18n: FR and EN translation dictionaries have exact key parity', () => {
  const frKeys = collectKeys(I18N_MESSAGES.fr);
  const enKeys = collectKeys(I18N_MESSAGES.en);
  assert.deepEqual(frKeys, enKeys);
});

test('i18n: translateServerError localizes structured server error codes', () => {
  assert.equal(
    translateServerError({ code: 'ROOM_FULL', error: 'La salle est pleine' }, 'en'),
    'Room is full (4 players max).',
  );
  assert.equal(
    translateServerError({ code: 'NAME_PROFANITY' }, 'fr'),
    'Ce texte contient un terme inapproprié.',
  );
  assert.equal(
    translateServerError({ error: 'Custom fallback' }, 'en'),
    'Custom fallback',
  );
});

test('prefs: sanitizePrefs preserves valid locale and falls back safely', () => {
  assert.equal(sanitizePrefs({ locale: 'en' }).locale, 'en');
  assert.equal(sanitizePrefs({ locale: 'fr' }).locale, 'fr');
  assert.equal(sanitizePrefs({ locale: 'xx' }).locale, detectDefaultLocale());
});
