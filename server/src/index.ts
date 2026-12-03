import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import express from 'express';
import { Server } from 'socket.io';
import { registerSocketHandlers } from './socket/handlers.js';
import { getStore } from './db/index.js';
import { recover as recoverTournaments } from './tournament/tournamentManager.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// Initialize persistence eagerly so the store is ready at boot.
try {
  getStore();
  console.log('  💾  Base de données SQLite prête');
} catch (err) {
  console.error('Échec d\'initialisation de la base de données :', err);
  process.exit(1);
}

// Crash recovery: rebuild in-memory tournament state (bracket/standings) from
// SQLite. Active matches whose in-memory rooms were lost are flagged restartable.
try {
  const recovered = recoverTournaments();
  if (recovered.tournaments > 0) {
    console.log(
      `  🏆  Tournois restaurés : ${recovered.tournaments} (matchs à relancer : ${recovered.matchesReset})`,
    );
  }
} catch (err) {
  console.error('[tournoi] échec de la restauration au démarrage :', err);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Built React client lives in client/dist. From server/dist (prod) or server/src (tsx dev)
 * the client build is two levels up + client/dist.
 */
const CLIENT_DIST = path.resolve(__dirname, '..', '..', 'client', 'dist');

const app = express();
app.set('trust proxy', 1);

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'la-mappe', time: Date.now() });
});

if (existsSync(CLIENT_DIST)) {
  app.use(
    express.static(CLIENT_DIST, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`)) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        }
      },
    }),
  );
  // SPA fallback: any non-API route returns index.html so window.location.origin works.
  app.get('*', (_req, res) => {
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

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (!value) return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(',')[0]?.trim();
}

function isAllowedOrigin(origin: string | undefined, hostHeader?: string): boolean {
  if (!origin) return true;
  const configured = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.length > 0) {
    return configured.includes(origin);
  }
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host === hostHeader) return true;
    const h = parsed.hostname;
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h.startsWith('192.168.') ||
      h.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.endsWith('.run.app') ||
      h.endsWith('.onrender.com') ||
      h.endsWith('.up.railway.app') ||
      h.endsWith('.fly.dev') ||
      h.endsWith('.koyeb.app')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    },
    methods: ['GET', 'POST'],
  },
  allowRequest: (req, callback) => {
    const forwardedHost = firstHeaderValue(req.headers['x-forwarded-host']);
    const hostHeader = forwardedHost || firstHeaderValue(req.headers.host);
    callback(null, isAllowedOrigin(req.headers.origin, hostHeader));
  },
});

registerSocketHandlers(io);

/** Lists every LAN IPv4 so phones on the same Wi-Fi know which URL to type. */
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

export { io };
