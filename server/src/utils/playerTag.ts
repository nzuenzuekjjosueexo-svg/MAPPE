import { randomInt } from 'node:crypto';

/** Alphabet lisible sans caractères ambigus (0/O, 1/I). 32^6 > 1 milliard de combinaisons. */
const TAG_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const TAG_LENGTH = 6;
const RAW_TAG_RE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;

/** Génère un identifiant public unique au format `#XXXXXX`. */
export function generatePlayerTag(): string {
  let out = '#';
  for (let i = 0; i < TAG_LENGTH; i += 1) {
    out += TAG_ALPHABET[randomInt(0, TAG_ALPHABET.length)];
  }
  return out;
}

/**
 * Normalise une saisie comme `#k7m4p9`, `K7M4P9`, `# k7m4p9` -> `#K7M4P9`.
 * Retourne `null` si ce n'est pas un tag joueur valide.
 */
export function normalizePlayerTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, '').toUpperCase();
  const body = cleaned.startsWith('#') ? cleaned.slice(1) : cleaned;
  if (!RAW_TAG_RE.test(body)) return null;
  return `#${body}`;
}

export type PlayerSearchMode = 'auto' | 'name' | 'tag';

/**
 * Normalise un préfixe ou tag partiel pour la recherche par identifiant
 * (`#k7m`, `k7m4`, `K7M4P9` -> `#K7M4`). Retourne `null` si vide ou caractères hors alphabet.
 */
export function normalizeTagPrefix(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, '').toUpperCase();
  const body = cleaned.startsWith('#') ? cleaned.slice(1) : cleaned;
  if (!body || body.length > TAG_LENGTH) return null;
  for (const ch of body) {
    if (!TAG_ALPHABET.includes(ch)) return null;
  }
  return `#${body}`;
}

/**
 * Extrait un identifiant `#TAG` depuis une recherche de type `Simon#K7M4P9`,
 * `#K7M4P9` ou `K7M4P9`. Sinon renvoie `tag: null` et le pseudo saisi.
 */
export function parsePlayerLookupInput(raw: string): {
  tag: string | null;
  namePart: string;
  hasHash: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { tag: null, namePart: '', hasHash: false };

  const hashIdx = trimmed.lastIndexOf('#');
  if (hashIdx >= 0) {
    const maybeTag = normalizePlayerTag(trimmed.slice(hashIdx));
    if (maybeTag) {
      return {
        tag: maybeTag,
        namePart: trimmed.slice(0, hashIdx).trim(),
        hasHash: true,
      };
    }
  }

  const standalone = normalizePlayerTag(trimmed);
  if (standalone) {
    return { tag: standalone, namePart: trimmed, hasHash: false };
  }

  return { tag: null, namePart: trimmed, hasHash: false };
}
