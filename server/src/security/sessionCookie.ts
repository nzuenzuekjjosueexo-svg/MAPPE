const SESSION_COOKIE_NAME = 'lamappe_session';
const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;
const ONE_YEAR_SEC = 60 * 60 * 24 * 365;

export function isValidSessionToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_RE.test(value.trim());
}

export function parseSessionCookie(cookieHeader: string | string[] | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  if (!raw) return undefined;

  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name !== SESSION_COOKIE_NAME) continue;
    const val = decodeURIComponent(part.slice(idx + 1).trim()).trim();
    if (isValidSessionToken(val)) return val;
    return undefined;
  }
  return undefined;
}

export interface SessionCookieOptions {
  secure: boolean;
  crossSite?: boolean;
}

export function buildSessionCookieHeader(token: string, opts: SessionCookieOptions): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token.trim())}`,
    'Path=/',
    `Max-Age=${ONE_YEAR_SEC}`,
    'HttpOnly',
    opts.secure && opts.crossSite ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (opts.secure) attrs.push('Secure');
  if (opts.secure && opts.crossSite) attrs.push('Partitioned');
  return attrs.join('; ');
}

export function buildClearSessionCookieHeader(opts: SessionCookieOptions): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    opts.secure && opts.crossSite ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (opts.secure) attrs.push('Secure');
  if (opts.secure && opts.crossSite) attrs.push('Partitioned');
  return attrs.join('; ');
}
