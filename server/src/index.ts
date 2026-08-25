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

const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

// Initialize persistence eagerly so the schema/migrations run (and the data dir
// is created) at boot. A failure here is fatal — better to crash loudly than to
// run with no place to store accounts/stats.
try {
  getStore();
  console.log('  💾  Base de données SQLite prête (server/data/lamappe.db)');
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

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'la-mappe', time: Date.now() });
});

if (existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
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

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { origin: '*' },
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
