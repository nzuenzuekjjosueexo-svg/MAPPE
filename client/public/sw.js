/*
 * Service worker de La Mappe.
 *
 * ── Ce qu'il fait, et surtout ce qu'il NE fait PAS ───────────────────────────
 * La Mappe est un jeu EN TEMPS RÉEL : sans serveur, il n'y a pas de partie.
 * Ce service worker ne cherche donc pas à rendre le jeu jouable hors ligne —
 * il rend l'APPLICATION installable et instantanée à l'ouverture, puis laisse
 * le socket faire son travail.
 *
 * Le trafic Socket.io est explicitement écarté. C'est le point le plus
 * important du fichier : en repli long-polling, Socket.io passe par des
 * requêtes HTTP ordinaires. Les mettre en cache, ne serait-ce qu'une, rejouerait
 * de vieux états de partie et corromprait la table.
 *
 * Écrit à la main plutôt qu'avec Workbox : le projet tient à ne pas embarquer
 * de dépendance lourde, et la logique ci-dessous tient en une page.
 */

/*
 * Incrémenter à chaque changement de stratégie de cache. Le nom versionné est
 * ce qui purge les anciens caches dans `activate` — sans lui, un vieux cache
 * survivrait indéfiniment.
 */
const VERSION = 'v1';
const SHELL_CACHE = `lamappe-shell-${VERSION}`;
const ASSET_CACHE = `lamappe-assets-${VERSION}`;
const SKIN_CACHE = `lamappe-skins-${VERSION}`;
const FONT_CACHE = `lamappe-fonts-${VERSION}`;

const CACHES = [SHELL_CACHE, ASSET_CACHE, SKIN_CACHE, FONT_CACHE];

/**
 * Minimum vital préchargé à l'installation.
 *
 * Les bundles JS/CSS n'y figurent PAS : Vite leur donne un nom haché à chaque
 * build, impossible à connaître d'ici. Ils sont mis en cache à la volée au
 * premier chargement — ce qui suffit, puisque la première visite se fait
 * forcément en ligne.
 */
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // `addAll` échoue en bloc si UNE ressource manque : on tolère les
      // absences pour qu'une icône renommée n'empêche pas l'installation.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !CACHES.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Le client demande l'activation immédiate d'une version en attente. */
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

/** Répond depuis le cache, et rafraîchit en arrière-plan pour la fois suivante. */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

/** Cache d'abord : pour tout ce qui est immuable ou versionné par son nom. */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Seules les lectures sont mises en cache. Une écriture cachée serait un bug.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /*
   * Socket.io : JAMAIS touché. Le WebSocket ne passe de toute façon pas par le
   * service worker, mais le repli long-polling, lui, est du HTTP ordinaire.
   * Servir une réponse en cache rejouerait un état de partie périmé.
   */
  if (url.pathname.startsWith('/socket.io/')) return;

  // Sonde de santé : elle doit dire la vérité, pas répéter une vieille réponse.
  if (url.pathname === '/health') return;

  // Polices Google : hors origine, stables, et coûteuses à retélécharger.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
    return;
  }

  // Tout le reste hors origine est laissé au réseau.
  if (url.origin !== self.location.origin) return;

  /*
   * Navigation : réseau d'abord.
   *
   * `index.html` référence les bundles hachés du build courant ; le servir
   * depuis le cache après un déploiement pointerait vers des fichiers qui
   * n'existent plus. On ne retombe sur le cache que si le réseau est absent —
   * l'application s'ouvre alors et affiche « Connexion au serveur… ».
   */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html').then((r) => r || Response.error())),
    );
    return;
  }

  // Bundles Vite : le nom contient un hachage du contenu, donc immuables.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
    return;
  }

  /*
   * Skins : lourds (30 fichiers par skin) et rarement modifiés, mais pas
   * versionnés par leur nom. `stale-while-revalidate` sert l'ancien
   * instantanément et récupère le nouveau pour la partie suivante — exactement
   * le comportement voulu quand le client livrera ses visuels définitifs.
   */
  if (url.pathname.startsWith('/skins/')) {
    event.respondWith(staleWhileRevalidate(request, SKIN_CACHE));
    return;
  }

  // Icônes et manifeste.
  if (/\.(png|svg|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
  }
});
