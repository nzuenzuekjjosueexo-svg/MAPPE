import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import compression from 'compression';
import express from 'express';
import { Server } from 'socket.io';
import { registerSocketHandlers } from './socket/handlers.js';
import { getStore, getStoreKind, initStoreAsync } from './db/index.js';
import { recover as recoverTournaments } from './tournament/tournamentManager.js';
import {
  extractClientIpFromHeaders,
  extractFirstHeader,
  HONEYPOT_PATHS,
  IpBlocklist,
  isAllowedOrigin,
  SlidingRateLimiter,
} from './security/guard.js';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  isValidSessionToken,
} from './security/sessionCookie.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '..', '..', 'client', 'dist');

const app = express();
// [MODIF] Masquage de l'en-tête Express et confiance au reverse-proxy (Render / Nginx).
app.disable('x-powered-by');
app.set('trust proxy', 1);

// [MODIF] Compression Gzip/Deflate pour accélérer le chargement initial (notamment sur 3G).
app.use(compression() as unknown as express.RequestHandler);

const ipBlocklist = new IpBlocklist();
const httpRateLimiter = new SlidingRateLimiter(12_000);

// [MODIF] Construction dynamique de la directive connect-src CSP (même origine + CORS_ORIGIN éventuel).
function buildConnectSrc(): string {
  const sources = new Set<string>(["'self'", 'ws:', 'wss:']);
  const configured = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const raw of configured) {
    try {
      const u = new URL(raw);
      sources.add(u.origin);
      if (u.protocol === 'https:') sources.add(`wss://${u.host}`);
      if (u.protocol === 'http:') sources.add(`ws://${u.host}`);
    } catch {
      /* origine invalide ignorée */
    }
  }
  return Array.from(sources).join(' ');
}

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com",
  "font-src 'self' data:",
  `connect-src ${buildConnectSrc()} https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://accounts.google.com https://firestore.googleapis.com`,
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');

// [MODIF] En-têtes de sécurité HTTP + filtre anti-blocage IP.
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const clientIp = extractClientIpFromHeaders(req.headers, req.socket.remoteAddress);
  if (ipBlocklist.isBlocked(clientIp)) {
    res.status(403).type('text/plain').send('Accès temporairement bloqué.');
    return;
  }

  // [MODIF] Routes pièges (honeypot) anti-aspiration : toute visite bloque l'IP 30 minutes.
  if (HONEYPOT_PATHS.has(req.path) || req.path.startsWith('/_trap/')) {
    ipBlocklist.block(clientIp, 30 * 60_000);
    console.warn(`[sécurité] piège anti-robot déclenché par ${clientIp} sur ${req.path}`);
    res.status(404).type('text/plain').send('Not found');
    return;
  }

  // [MODIF] Limitation de débit HTTP par IP (souple sur les assets statiques, stricte sur les appels répétés).
  const isStaticAsset =
    req.path.startsWith('/assets/') ||
    req.path.startsWith('/skins/') ||
    /\.(png|svg|ico|woff2?|css|js|webmanifest)$/i.test(req.path);
  const limit = isStaticAsset
    ? httpRateLimiter.check(`http-asset:${clientIp}`, 2000, 60_000)
    : httpRateLimiter.check(`http-page:${clientIp}`, 120, 60_000);

  if (!limit.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(limit.retryAfterMs / 1000)));
    res.status(429).type('text/plain').send('Trop de requêtes. Patientez quelques secondes.');
    return;
  }

  next();
});

app.get('/health', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const start = Date.now();
  const backend = getStoreKind();
  try {
    const dbOk = await getStore().ping();
    const latencyMs = Date.now() - start;
    if (!dbOk) {
      res.status(503).json({ ok: false, service: 'la-mappe', backend, latencyMs, time: Date.now() });
      return;
    }
    res.json({
      ok: true,
      service: 'la-mappe',
      backend,
      latencyMs,
      clients: io.engine.clientsCount,
      time: Date.now(),
    });
  } catch {
    res.status(503).json({ ok: false, service: 'la-mappe', backend, time: Date.now() });
  }
});

function cookieSecurityFlags(req: express.Request): { secure: boolean; crossSite: boolean } {
  const secure = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  const secFetchSite = extractFirstHeader(req.headers['sec-fetch-site']);
  const secFetchDest = extractFirstHeader(req.headers['sec-fetch-dest']);
  const crossSite =
    secFetchSite === 'cross-site' || (secure && secFetchDest === 'iframe');
  return { secure, crossSite };
}

function isTrustedSessionRequest(req: express.Request): boolean {
  const forwardedHost = extractFirstHeader(req.headers['x-forwarded-host']);
  const hostHeader = forwardedHost || extractFirstHeader(req.headers.host);
  const origin = extractFirstHeader(req.headers.origin);
  if (origin) {
    return isAllowedOrigin(origin, hostHeader);
  }
  const secFetchSite = extractFirstHeader(req.headers['sec-fetch-site']);
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }
  return true;
}

app.post('/api/session', express.json({ limit: '16kb' }), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isTrustedSessionRequest(req)) {
    res.status(403).json({ ok: false });
    return;
  }
  const rawToken = typeof req.body?.deviceToken === 'string' ? req.body.deviceToken.trim() : '';
  if (!isValidSessionToken(rawToken)) {
    res.status(400).json({ ok: false });
    return;
  }
  try {
    const user = await getStore().getUserByToken(rawToken);
    if (!user) {
      res.status(401).json({ ok: false });
      return;
    }
    res.setHeader('Set-Cookie', buildSessionCookieHeader(user.deviceToken, cookieSecurityFlags(req)));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false });
  }
});

app.post('/api/session/clear', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isTrustedSessionRequest(req)) {
    res.status(403).json({ ok: false });
    return;
  }
  res.setHeader('Set-Cookie', buildClearSessionCookieHeader(cookieSecurityFlags(req)));
  res.json({ ok: true });
});

if (existsSync(CLIENT_DIST)) {
  // [MODIF] Mise en cache optimisée : 1 an immuable sur les bundles hachés, 7 jours sur les skins/icônes.
  app.use(
    express.static(CLIENT_DIST, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`)) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (filePath.includes(`${path.sep}skins${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
        } else if (/\.(png|svg|ico)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
        } else if (filePath.endsWith(`${path.sep}index.html`)) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
} else {
  app.get('*', (_req, res) => {
    res
      .status(200)
      .send(
        '<h1>La Mappe — serveur actif</h1><p>Le client n\'est pas encore buildé. Lancez <code>npm run build</code> dans le dossier <code>client</code>.</p>',
      );
  });
}

const httpServer = createServer(app);

// [MODIF] CORS Socket.IO durci : aucune validation automatique de *.onrender.com ou autres PaaS publics.
const io = new Server(httpServer, {
  pingInterval: 10_000,
  pingTimeout: 8_000,
  cors: {
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
  allowRequest: (req, callback) => {
    const clientIp = extractClientIpFromHeaders(req.headers, req.socket.remoteAddress);
    if (ipBlocklist.isBlocked(clientIp)) {
      callback(null, false);
      return;
    }
    const forwardedHost = extractFirstHeader(req.headers['x-forwarded-host']);
    const hostHeader = forwardedHost || extractFirstHeader(req.headers.host);
    callback(null, isAllowedOrigin(req.headers.origin, hostHeader));
  },
});

function getLanAddresses(): string[] {
  const nets = networkInterfaces();
  const addresses: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

const redisClosers: Array<() => Promise<void>> = [];

async function setupOptionalRedisAdapter(): Promise<void> {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) return;
  try {
    const redisPkg = 'redis';
    const adapterPkg = '@socket.io/redis-adapter';
    const [{ createClient }, { createAdapter }] = await Promise.all([
      import(redisPkg) as Promise<{ createClient: (opts: { url: string }) => { connect: () => Promise<void>; duplicate: () => { connect: () => Promise<void>; quit: () => Promise<void> }; quit: () => Promise<void> } }>,
      import(adapterPkg) as Promise<{ createAdapter: (pub: unknown, sub: unknown) => unknown }>,
    ]);
    const pubClient = createClient({ url: redisUrl });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient) as Parameters<typeof io.adapter>[0]);
    redisClosers.push(() => Promise.allSettled([pubClient.quit(), subClient.quit()]).then(() => undefined));
    console.log('  ⚡  Adaptateur Redis Socket.IO activé');
  } catch (err) {
    console.warn('[redis] Adaptateur Redis ignoré (installez `redis @socket.io/redis-adapter`) :', err);
  }
}

// [MODIF] Démarrage asynchrone : initialise SQLite ou PostgreSQL puis restaure les tournois avant d'ouvrir le port.
async function bootstrap(): Promise<void> {
  try {
    const { kind } = await initStoreAsync();
    console.log(
      kind === 'postgres'
        ? '  🐘  Base de données PostgreSQL prête'
        : '  💾  Base de données SQLite locale prête',
    );
  } catch (err) {
    console.error("Échec d'initialisation de la base de données :", err);
    process.exit(1);
  }

  await setupOptionalRedisAdapter();

  try {
    const recovered = await recoverTournaments();
    if (recovered.tournaments > 0) {
      console.log(
        `  🏆  Tournois restaurés : ${recovered.tournaments} (matchs à relancer : ${recovered.matchesReset})`,
      );
    }
  } catch (err) {
    console.error('[tournoi] échec de la restauration au démarrage :', err);
  }

  registerSocketHandlers(io, { ipBlocklist });

  httpServer.listen(PORT, HOST, () => {
    const lan = getLanAddresses();
    console.log('────────────────────────────────────────────');
    console.log(`  🃏  La Mappe — serveur démarré (port ${PORT})`);
    console.log('────────────────────────────────────────────');
    console.log(`  • Local      : http://localhost:${PORT}`);
    for (const ip of lan) {
      console.log(`  • Wi-Fi/LAN  : http://${ip}:${PORT}   ← tapez ceci sur les téléphones`);
    }
    if (!existsSync(CLIENT_DIST)) {
      console.log('  ⚠  Client non buildé (cd client && npm run build).');
    }
    console.log('────────────────────────────────────────────');
  });
}

function shutdown(signal: string): void {
  console.log(`\n[serveur] arrêt propre (${signal})…`);
  io.emit('server_maintenance', {
    message: 'Maintenance serveur en cours, reconnexion automatique…',
    reconnectInMs: 3000,
  });
  httpServer.close(() => {
    void Promise.allSettled([getStore().close(), ...redisClosers.map((fn) => fn())])
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

void bootstrap();

export { io };
