// [MODIF] Module centralisé de sécurité et d'anti-scraping (CORS strict, blocage IP, limitation de débit).

export interface RateBucket {
  count: number;
  resetAt: number;
}

export class SlidingRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly maxEntries: number;

  constructor(maxEntries = 10_000) {
    this.maxEntries = maxEntries;
  }

  check(
    key: string,
    maxRequests: number,
    windowMs: number,
    now: number = Date.now(),
  ): { allowed: boolean; retryAfterMs: number } {
    if (this.buckets.size > this.maxEntries) {
      this.prune(now);
    }
    const current = this.buckets.get(key);
    if (!current || now >= current.resetAt) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterMs: 0 };
    }
    if (current.count >= maxRequests) {
      return { allowed: false, retryAfterMs: Math.max(0, current.resetAt - now) };
    }
    current.count += 1;
    return { allowed: true, retryAfterMs: 0 };
  }

  clearPrefix(prefix: string): void {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) this.buckets.delete(key);
    }
  }

  prune(now: number = Date.now()): void {
    for (const [key, bucket] of this.buckets.entries()) {
      if (now >= bucket.resetAt) this.buckets.delete(key);
    }
    // Si la table reste saturée après expiration, on purge les entrées les plus anciennes.
    if (this.buckets.size > this.maxEntries) {
      const overflow = this.buckets.size - Math.floor(this.maxEntries * 0.8);
      let removed = 0;
      for (const key of this.buckets.keys()) {
        this.buckets.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  clear(): void {
    this.buckets.clear();
  }
}

/** Registre d'IP bannies temporairement (ex. déclenchement d'un lien piège). */
export class IpBlocklist {
  private readonly blocked = new Map<string, number>();

  block(ip: string, durationMs = 30 * 60_000, now: number = Date.now()): void {
    if (!ip || ip === 'unknown') return;
    if (this.blocked.size > 5_000) {
      for (const [k, exp] of this.blocked.entries()) {
        if (now >= exp) this.blocked.delete(k);
      }
    }
    this.blocked.set(ip, now + durationMs);
  }

  isBlocked(ip: string, now: number = Date.now()): boolean {
    if (!ip) return false;
    const until = this.blocked.get(ip);
    if (until === undefined) return false;
    if (now >= until) {
      this.blocked.delete(ip);
      return false;
    }
    return true;
  }

  clear(): void {
    this.blocked.clear();
  }
}

export function normalizeIp(raw: string | undefined | null): string {
  if (!raw) return 'unknown';
  let ip = raw.trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip || 'unknown';
}

export function extractFirstHeader(value: string | string[] | undefined): string | undefined {
  if (!value) return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(',')[0]?.trim();
}

export function extractClientIpFromHeaders(
  headers: Record<string, string | string[] | undefined>,
  fallbackAddress?: string,
): string {
  const forwarded = extractFirstHeader(headers['x-forwarded-for']);
  return normalizeIp(forwarded || fallbackAddress);
}

function isLocalOrLanHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
  );
}

/**
 * [MODIF] Politique CORS stricte : n'accepte plus les domaines génériques *.onrender.com / *.run.app.
 * Autorise uniquement :
 *  - CORS_ORIGIN explicite (liste séparée par des virgules),
 *  - même hôte HTTP (reverse proxy),
 *  - RENDER_EXTERNAL_URL exact,
 *  - localhost et réseau local (jeu sur Wi-Fi).
 */
export function isAllowedOrigin(
  origin: string | undefined,
  hostHeader?: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!origin) return true;

  const configured = (env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (configured.length > 0) {
    if (configured.includes(origin)) return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  // Origines Capacitor iOS / Android (WebView locale native)
  if (
    ((parsed.protocol === 'capacitor:' || parsed.protocol === 'ionic:') &&
      parsed.hostname === 'localhost') ||
    parsed.origin === 'https://localhost'
  ) {
    return true;
  }

  if (hostHeader && parsed.host === hostHeader) {
    return true;
  }

  const renderUrl = env.RENDER_EXTERNAL_URL?.trim();
  if (renderUrl) {
    try {
      if (new URL(renderUrl).origin === parsed.origin) return true;
    } catch {
      /* URL Render invalide ignorée */
    }
  }

  if (configured.length > 0) {
    return false;
  }

  return isLocalOrLanHost(parsed.hostname);
}

/** Routes pièges destinées aux robots aspirateurs : toute visite entraîne un blocage temporaire. */
export const HONEYPOT_PATHS = new Set([
  '/_trap/catalog',
  '/_trap/export',
  '/api/tout',
  '/api/export',
  '/admin/export',
  '/.env',
]);
