const ALLOWED_DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
const ALLOWED_GOOGLE_AVATAR_PREFIX = 'https://lh3.googleusercontent.com/';

/** Longueur maximale de la data URL (≈ 58 Ko binaires une fois décodée). */
export const MAX_AVATAR_URL_LENGTH = 80_000;
/** Taille binaire maximale autorisée après décodage base64. */
export const MAX_AVATAR_BYTES = 60_000;

export type AvatarValidationResult =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

function hasValidMagicBytes(mime: 'png' | 'jpeg' | 'webp', buf: Buffer): boolean {
  if (mime === 'png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mime === 'jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'webp') {
    return (
      buf.length >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

/**
 * Valide strictement une photo de profil :
 * - `null` ou chaîne vide : supprime la photo.
 * - `data:image/(png|jpeg|webp);base64,...` : taille bornée + en-tête binaire vérifié (jamais de SVG).
 * - URL HTTPS Google (`https://lh3.googleusercontent.com/...`) de longueur raisonnable.
 */
export function validateAvatarUrl(input: unknown): AvatarValidationResult {
  if (input === null || input === undefined) {
    return { ok: true, value: null };
  }
  if (typeof input !== 'string') {
    return { ok: false, error: 'Format de photo invalide.' };
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
    return { ok: false, error: 'Image trop volumineuse (60 Ko maximum).' };
  }

  if (trimmed.startsWith('data:')) {
    const match = ALLOWED_DATA_IMAGE_RE.exec(trimmed);
    if (!match) {
      return {
        ok: false,
        error: 'Format non supporté. Utilisez une image PNG, JPEG ou WebP.',
      };
    }
    const mime = match[1] as 'png' | 'jpeg' | 'webp';
    const b64 = match[2];
    const buf = Buffer.from(b64, 'base64');
    if (buf.length === 0 || buf.length > MAX_AVATAR_BYTES) {
      return { ok: false, error: 'Image trop volumineuse (60 Ko maximum).' };
    }
    if (!hasValidMagicBytes(mime, buf)) {
      return { ok: false, error: 'Fichier image corrompu ou format non reconnu.' };
    }
    return { ok: true, value: trimmed };
  }

  if (trimmed.startsWith(ALLOWED_GOOGLE_AVATAR_PREFIX) && trimmed.length <= 512) {
    if (/[\s<>"'`\u0000-\u001F\u007F]/.test(trimmed)) {
      return { ok: false, error: 'URL de photo invalide.' };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.hostname === 'lh3.googleusercontent.com') {
        return { ok: true, value: trimmed };
      }
    } catch {
      return { ok: false, error: 'URL de photo invalide.' };
    }
  }

  return {
    ok: false,
    error: 'Source de photo non autorisée.',
  };
}
