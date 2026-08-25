/**
 * Habillage des rangs — Bois, Bronze, Argent, Or, Prestige.
 *
 * ── Une seule notion de rang ────────────────────────────────────────────────
 * Le rang vient des TROPHÉES et il est calculé PAR LE SERVEUR (`RankInfo`, voir
 * `server/src/game/trophies.ts`). Ce module ne fait que l'habiller : classes
 * Tailwind, icône, libellé de repli. Aucun seuil n'est dupliqué ici — les
 * bornes qui décident du palier vivent à un seul endroit, côté serveur.
 *
 * L'ELO existe toujours (mesure de force interne, utile au matchmaking) mais il
 * ne détermine plus aucun affichage de rang : deux barèmes concurrents à
 * l'écran, c'était une source de confusion permanente.
 */

import type { RankInfo, RankTierId } from '../types';

export interface RankStyle {
  label: string;
  /** Classes d'un badge compact, accordées au thème sombre néon. */
  badgeClass: string;
  /** Couleur d'accent seule, pour les emplacements serrés. */
  textClass: string;
  /** Pictogramme du palier. */
  icon: string;
}

const TIER_STYLES: Record<RankTierId, Omit<RankStyle, 'label'>> = {
  bois: {
    badgeClass: 'bg-amber-900/25 border-amber-700/40 text-amber-100/90',
    textClass: 'text-amber-100/80',
    icon: '🍂',
  },
  bronze: {
    badgeClass: 'bg-orange-500/15 border-orange-400/40 text-orange-100',
    textClass: 'text-orange-200',
    icon: '🥉',
  },
  argent: {
    badgeClass: 'bg-slate-300/15 border-slate-200/40 text-slate-100',
    textClass: 'text-slate-200',
    icon: '🥈',
  },
  or: {
    badgeClass: 'bg-amber-400/15 border-amber-300/40 text-amber-100',
    textClass: 'text-amber-200',
    icon: '🥇',
  },
  prestige: {
    badgeClass: 'bg-violet-500/15 border-violet-300/45 text-violet-100',
    textClass: 'text-violet-200',
    icon: '💎',
  },
};

/** Rang par défaut avant que le serveur ait répondu : le plancher, jamais rien. */
const FALLBACK: RankStyle = { label: 'Bois', ...TIER_STYLES.bois };

/**
 * Habillage d'un rang serveur. Un `rank` absent (profil pas encore chargé) ou
 * un palier inconnu retombe sur Bois — l'interface montre toujours un badge.
 */
export function rankStyle(rank: RankInfo | null | undefined): RankStyle {
  if (!rank) return FALLBACK;
  const tier = TIER_STYLES[rank.tier];
  if (!tier) return { ...FALLBACK, label: rank.label };
  return { label: rank.label, ...tier };
}

/**
 * Formate une variation de trophées avec son signe : `+10`, `−4`, `0`.
 * Le signe moins est un vrai U+2212, pas un trait d'union : à l'écran, un
 * `-4` en police display se lit comme une puce.
 */
export function formatTrophyDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return '0';
}
