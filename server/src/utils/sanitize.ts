// [MODIF] Utilitaire partagé de nettoyage des chaînes saisies par les utilisateurs (anti-XSS / anti-caractères invisibles).

const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/g;
const BIDI_CHARS_RE = /[\u202A-\u202E\u2066-\u2069]/g;
const ANGLE_BRACKETS_RE = /[<>]/g;
const MULTI_SPACE_RE = /\s+/g;

/**
 * Nettoie une saisie texte destinée à être affichée (pseudo, nom de tournoi).
 * Retire les caractères de contrôle, les caractères bidirectionnels trompeurs
 * et les chevrons `< >`, puis normalise les espaces.
 */
export function sanitizeDisplayText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(CONTROL_CHARS_RE, '')
    .replace(BIDI_CHARS_RE, '')
    .replace(ANGLE_BRACKETS_RE, '')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}
