/**
 * Enregistrement du service worker.
 *
 * Volontairement défensif : une PWA qui ne s'installe pas est un désagrément,
 * une PWA qui empêche le jeu de démarrer est un bug. Tout échec ici est donc
 * avalé — au pire, le joueur a une application web ordinaire.
 */

/** `import.meta.env.DEV` est remplacé à la compilation par Vite. */
const IS_DEV = import.meta.env.DEV;

export function registerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;

  /*
   * Jamais en développement. Le serveur de dev de Vite sert des modules non
   * groupés avec du remplacement à chaud ; un service worker qui s'interpose
   * rendrait le rechargement à chaud imprévisible et ferait perdre des heures
   * à chercher pourquoi une modification « ne passe pas ».
   */
  if (IS_DEV) return;

  // Après `load` : l'enregistrement entre sinon en concurrence avec le
  // chargement des bundles et retarde le premier rendu.
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        /*
         * Nouvelle version détectée pendant que l'onglet est ouvert : on
         * l'active tout de suite plutôt que d'attendre la fermeture de tous les
         * onglets. Un client en retard sur son serveur finit toujours par mal
         * interpréter un événement de jeu.
         *
         * La page N'EST PAS rechargée pour autant : la nouvelle version prendra
         * au prochain chargement. Recharger ici couperait une partie en cours.
         */
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage('skip-waiting');
            }
          });
        });
      })
      .catch(() => {
        /* Pas de PWA — le jeu fonctionne exactement pareil. */
      });
  });
}
