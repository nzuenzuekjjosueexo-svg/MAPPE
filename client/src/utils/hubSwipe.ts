export type HubSwipeTab = 'shop' | 'profile' | 'home' | 'leaderboard' | 'tournaments';

/**
 * Ordre exact des onglets de la barre de navigation principale (de gauche à droite).
 * Le glissement du doigt suit cet ordre en boucle circulaire.
 */
export const HUB_SWIPE_TABS: readonly HubSwipeTab[] = [
  'shop',
  'profile',
  'home',
  'leaderboard',
  'tournaments',
] as const;

const REQUIRES_CONNECTION = new Set<HubSwipeTab>(['shop', 'leaderboard', 'tournaments']);

export const DEFAULT_SWIPE_THRESHOLD_PX = 56;
export const DEFAULT_HORIZONTAL_RATIO = 1.25;

export function normalizeHubTab(view: string): HubSwipeTab | null {
  if (view === 'tables' || view === 'home') return 'home';
  if (
    view === 'shop' ||
    view === 'profile' ||
    view === 'leaderboard' ||
    view === 'tournaments'
  ) {
    return view;
  }
  return null;
}

/**
 * Détermine la direction de navigation à partir d'un geste tactile :
 * - Glisser vers la droite (dx > 0, de gauche vers la droite) => onglet précédent (-1)
 * - Glisser vers la gauche (dx < 0, de droite vers la gauche) => onglet suivant (+1)
 * - Geste trop court ou trop vertical => 0 (aucun changement)
 */
export function resolveSwipeDelta(
  dx: number,
  dy: number,
  thresholdPx: number = DEFAULT_SWIPE_THRESHOLD_PX,
  horizontalRatio: number = DEFAULT_HORIZONTAL_RATIO,
): -1 | 0 | 1 {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < thresholdPx) return 0;
  if (absX < absY * horizontalRatio) return 0;
  return dx > 0 ? -1 : 1;
}

/**
 * Calcule l'onglet cible avec boucle circulaire aux extrémités.
 * Ignore automatiquement les onglets qui nécessitent le serveur lorsque `!connected`.
 */
export function getNextHubTab(
  currentView: string,
  delta: -1 | 1,
  connected: boolean,
  tabs: readonly HubSwipeTab[] = HUB_SWIPE_TABS,
): HubSwipeTab | null {
  const normalized = normalizeHubTab(currentView);
  if (!normalized || tabs.length === 0) return null;

  const startIdx = tabs.indexOf(normalized);
  if (startIdx < 0) return null;

  for (let step = 1; step < tabs.length; step += 1) {
    const nextIdx = (startIdx + delta * step + tabs.length * step) % tabs.length;
    const candidate = tabs[nextIdx];
    if (!connected && REQUIRES_CONNECTION.has(candidate)) {
      continue;
    }
    return candidate;
  }
  return null;
}
