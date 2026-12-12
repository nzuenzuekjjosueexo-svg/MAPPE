// [MODIF] Filtre anti-injures (FR/EN) et noms réservés pour pseudos, salons et tournois.

import { sanitizeDisplayText } from './sanitize.js';
import type { ServerErrorCode } from './errors.js';

const RESERVED_EXACT = new Set([
  'admin',
  'administrator',
  'administrateur',
  'moderateur',
  'moderator',
  'modo',
  'staff',
  'support',
  'system',
  'systeme',
  'officiel',
  'official',
  'lamappe',
  'la mappe',
  'bot',
]);

// Termes détectés par mots entiers (après normalisation accents + leetspeak).
const BANNED_WORDS = new Set([
  // Français
  'connard',
  'connasse',
  'salope',
  'putain',
  'pute',
  'encule',
  'enculer',
  'fdp',
  'ntm',
  'nique',
  'niquer',
  'merde',
  'batard',
  'batar',
  'bordel',
  'couille',
  'couilles',
  'bite',
  'chier',
  'pd',
  'tapette',
  'negro',
  'negre',
  'bougnoule',
  'youpin',
  'bamboula',
  // Anglais
  'fuck',
  'fucker',
  'fucking',
  'motherfucker',
  'shit',
  'bullshit',
  'bitch',
  'bitches',
  'asshole',
  'bastard',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'whore',
  'slut',
  'faggot',
  'fag',
  'nigger',
  'nigga',
  'retard',
  'kike',
  'spic',
  'chink',
  'hitler',
  'nazi',
]);

// Racines explicites longues détectées même collées sans espace.
const BANNED_SUBSTRINGS = [
  'motherfuck',
  'fuck',
  'nigg',
  'faggot',
  'encule',
  'connard',
  'conard',
  'connasse',
  'bougnoule',
  'bamboula',
  'hitler',
  'putain',
  'salope',
];

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeForCheck(raw: string): { spaced: string; compact: string; words: string[] } {
  const lowered = stripDiacritics(raw).toLowerCase();
  let mapped = '';
  for (const ch of lowered) {
    mapped += LEET_MAP[ch] ?? ch;
  }
  const spaced = mapped
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const collapsedWords = spaced
    .split(' ')
    .filter(Boolean)
    .map((w) => w.replace(/(.)\1{2,}/g, '$1$1'));
  const singleCollapsedWords = collapsedWords.map((w) => w.replace(/(.)\1+/g, '$1'));
  const words = Array.from(new Set([...collapsedWords, ...singleCollapsedWords]));
  const compact = singleCollapsedWords.join('');
  return { spaced, compact, words };
}

export function isReservedDisplayName(text: string): boolean {
  const clean = stripDiacritics(text).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return false;
  if (RESERVED_EXACT.has(clean)) return true;
  if (/^(admin|moderateur|moderator|modo|staff|support|officiel|official|lamappe)[\s._-]*\d*$/i.test(clean)) {
    return true;
  }
  return false;
}

export function containsProfanity(text: string): boolean {
  if (!text) return false;
  const { words, compact } = normalizeForCheck(text);
  for (const w of words) {
    if (BANNED_WORDS.has(w)) return true;
  }
  for (const sub of BANNED_SUBSTRINGS) {
    if (compact.includes(sub)) return true;
  }
  return false;
}

export function validateCleanDisplayText(
  raw: unknown,
  options: { maxLen?: number; allowReserved?: boolean } = {},
): { ok: true; value: string } | { ok: false; code: ServerErrorCode; error: string } {
  const maxLen = options.maxLen ?? 20;
  const cleaned = sanitizeDisplayText(raw);
  if (!cleaned) {
    return { ok: false, code: 'NAME_REQUIRED', error: 'Pseudo requis.' };
  }
  if (cleaned.length > maxLen) {
    return {
      ok: false,
      code: 'NAME_TOO_LONG',
      error: `Nom trop long (${maxLen} caractères max).`,
    };
  }
  if (!options.allowReserved && isReservedDisplayName(cleaned)) {
    return {
      ok: false,
      code: 'NAME_RESERVED',
      error: 'Ce pseudo est réservé par l’équipe.',
    };
  }
  if (containsProfanity(cleaned)) {
    return {
      ok: false,
      code: 'NAME_PROFANITY',
      error: 'Ce texte contient un terme inapproprié.',
    };
  }
  return { ok: true, value: cleaned };
}
