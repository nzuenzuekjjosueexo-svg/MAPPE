/**
 * Trophées, rangs et progression compétitive.
 *
 * ── Pourquoi des trophées EN PLUS de l'ELO et de l'XP ? ──────────────────────
 * Les trois mesurent des choses différentes et ne doivent jamais être fusionnés :
 *  - ELO      : la FORCE relative. Somme constante, illisible pour un joueur.
 *  - XP       : l'ENGAGEMENT. Ne baisse jamais, débloque du cosmétique.
 *  - Trophées : la PROGRESSION COMPÉTITIVE affichée. Barème fixe (+10 / −2…−10),
 *               protégée en bas de barème (rang Bois), amplifiée par les coups
 *               spéciaux. C'est la monnaie que le joueur comprend et suit.
 *
 * Ce module est PUR : aucun accès base, aucun socket. Il est appelé par le store
 * SQLite en fin de partie et par la couche socket pour construire l'affichage.
 */

/** Gain fixe d'une victoire, quel que soit le motif. */
export const TROPHIES_PER_WIN = 10;

/** Plancher absolu : un joueur ne descend jamais sous zéro. */
export const TROPHY_FLOOR = 0;

/** Tout nouveau compte démarre au bas du rang Bois. */
export const TROPHY_DEFAULT = 0;

/** Seuil d'entrée dans les rangs de prestige. */
export const PRESTIGE_THRESHOLD = 1000;

/** Largeur d'un palier de prestige (Prestige 1 = 1000–1999, Prestige 2 = 2000–2999…). */
export const PRESTIGE_BAND = 1000;

export type RankTierId = 'bois' | 'bronze' | 'argent' | 'or' | 'prestige';

/** Un palier du barème sous le seuil de prestige. */
interface BaseTier {
  id: Exclude<RankTierId, 'prestige'>;
  label: string;
  /** Borne basse INCLUSE. */
  min: number;
  /** Borne haute INCLUSE. */
  max: number;
  /** Trophées perdus par défaite (valeur négative, 0 = protection totale). */
  lossPenalty: number;
  /** Identifiant de badge consommé par le client pour choisir son visuel. */
  badge: string;
}

/**
 * Les quatre rangs de base. Bois ne perd RIEN : un débutant qui enchaîne les
 * défaites ne doit jamais être bloqué à zéro avec le sentiment de reculer.
 */
const BASE_TIERS: readonly BaseTier[] = [
  { id: 'bois', label: 'Bois', min: 0, max: 249, lossPenalty: 0, badge: 'bois-feuille' },
  { id: 'bronze', label: 'Bronze', min: 250, max: 499, lossPenalty: -2, badge: 'bronze-filigrane' },
  { id: 'argent', label: 'Argent', min: 500, max: 749, lossPenalty: -4, badge: 'argent-eclat' },
  { id: 'or', label: 'Or', min: 750, max: 999, lossPenalty: -6, badge: 'or-lueur' },
];

/** Pénalité maximale, atteinte au sommet de Prestige 1 puis constante au-delà. */
export const MAX_LOSS_PENALTY = -10;
/** Pénalité d'entrée dans Prestige 1. */
const PRESTIGE_ENTRY_PENALTY = -8;

/** Rang complet d'un joueur, prêt à afficher. */
export interface RankInfo {
  tier: RankTierId;
  /** Libellé français : « Argent », « Prestige 2 »… */
  label: string;
  /** 0 hors prestige, sinon 1, 2, 3… */
  prestige: number;
  /** Bornes du palier courant (la borne haute est INCLUSE). */
  min: number;
  max: number;
  /** Pénalité appliquée à une défaite depuis ce rang (≤ 0). */
  lossPenalty: number;
  /** Identifiant de badge / visuel, résolu côté client. */
  badge: string;
  /** Trophées acquis À L'INTÉRIEUR du palier. */
  intoTier: number;
  /** Largeur du palier, en trophées. */
  tierSpan: number;
  /** Remplissage de la barre de rang, 0..1. */
  fraction: number;
}

function normalize(trophies: number): number {
  if (!Number.isFinite(trophies)) return TROPHY_DEFAULT;
  return Math.max(TROPHY_FLOOR, Math.floor(trophies));
}

/**
 * Pénalité de prestige : −8 à l'entrée, −10 au sommet de Prestige 1, puis −10
 * constant. La montée se fait en trois crans réguliers pour rester lisible dans
 * l'interface (« votre rang vous coûte 9 trophées par défaite »).
 */
function prestigePenalty(trophies: number, prestige: number): number {
  if (prestige > 1) return MAX_LOSS_PENALTY;
  const intoBand = trophies - PRESTIGE_THRESHOLD;
  const step = Math.min(2, Math.floor((intoBand * 3) / PRESTIGE_BAND));
  return PRESTIGE_ENTRY_PENALTY - step;
}

/** Rang correspondant à un total de trophées. Jamais null : Bois couvre le bas. */
export function rankForTrophies(trophies: number): RankInfo {
  const total = normalize(trophies);

  if (total < PRESTIGE_THRESHOLD) {
    const tier = BASE_TIERS.find((t) => total <= t.max) ?? BASE_TIERS[BASE_TIERS.length - 1];
    const tierSpan = tier.max - tier.min + 1;
    const intoTier = total - tier.min;
    return {
      tier: tier.id,
      label: tier.label,
      prestige: 0,
      min: tier.min,
      max: tier.max,
      lossPenalty: tier.lossPenalty,
      badge: tier.badge,
      intoTier,
      tierSpan,
      fraction: Math.min(1, Math.max(0, intoTier / tierSpan)),
    };
  }

  const prestige = Math.floor((total - PRESTIGE_THRESHOLD) / PRESTIGE_BAND) + 1;
  const min = PRESTIGE_THRESHOLD + (prestige - 1) * PRESTIGE_BAND;
  const max = min + PRESTIGE_BAND - 1;
  const intoTier = total - min;
  return {
    tier: 'prestige',
    label: `Prestige ${prestige}`,
    prestige,
    min,
    max,
    lossPenalty: prestigePenalty(total, prestige),
    badge: `prestige-${Math.min(prestige, 5)}`,
    intoTier,
    tierSpan: PRESTIGE_BAND,
    fraction: intoTier / PRESTIGE_BAND,
  };
}

/** Le barème complet, pour l'écran « Rangs » du client. */
export interface RankTierSummary {
  tier: RankTierId;
  label: string;
  min: number;
  /** null pour le dernier palier (ouvert vers le haut). */
  max: number | null;
  /** Libellé de la pénalité (« 0 », « −4 », « −8 à −10 »). */
  lossLabel: string;
  badge: string;
}

export const RANK_LADDER: readonly RankTierSummary[] = [
  ...BASE_TIERS.map((t) => ({
    tier: t.id as RankTierId,
    label: t.label,
    min: t.min,
    max: t.max as number | null,
    // U+2212 (signe moins) et non un trait d'union : en police display, un
    // « -4 » se lit comme une puce collée au chiffre.
    lossLabel: t.lossPenalty === 0 ? '0 (protection totale)' : `−${Math.abs(t.lossPenalty)}`,
    badge: t.badge,
  })),
  {
    tier: 'prestige' as RankTierId,
    label: 'Prestige 1',
    min: PRESTIGE_THRESHOLD,
    max: PRESTIGE_THRESHOLD + PRESTIGE_BAND - 1,
    lossLabel: '−8 à −10',
    badge: 'prestige-1',
  },
  {
    tier: 'prestige' as RankTierId,
    label: 'Prestige 2+',
    min: PRESTIGE_THRESHOLD + PRESTIGE_BAND,
    max: null,
    lossLabel: '−10',
    badge: 'prestige-2',
  },
];

// ── Calcul de fin de partie ──────────────────────────────────────────────────

/** Une entrée de calcul : le joueur et son total de trophées AVANT la partie. */
export interface TrophyEntry {
  userId: string;
  trophies: number;
}

/**
 * Bonus/malus hors barème standard, produits par les coups spéciaux.
 * `bonus` est appliqué à l'auteur, `penalty` (négatif) à chaque cible.
 */
export interface TrophyAdjustment {
  /** Auteur du coup spécial — reçoit `bonus`. */
  authorUserId: string;
  bonus: number;
  /** Cibles — reçoivent chacune `penalty`. */
  targetUserIds: string[];
  penalty: number;
  /** Étiquette d'origine, propagée jusqu'au client (`kora`, `rafale`, `carnage`). */
  source: string;
}

/** Ce qu'un joueur a gagné ou perdu sur UNE partie. */
export interface TrophyChange {
  userId: string;
  previousTrophies: number;
  trophies: number;
  /** Variation nette (= trophies − previousTrophies). */
  delta: number;
  /** Part venant du barème standard (+10 en victoire, pénalité de rang en défaite). */
  baseDelta: number;
  /** Part venant des coups spéciaux (0 quand il n'y en a pas eu). */
  specialDelta: number;
  previousRank: RankInfo;
  rank: RankInfo;
  /** Le joueur a changé de palier (montée OU descente). */
  rankChanged: boolean;
  /** true en cas de montée de palier. */
  promoted: boolean;
}

/**
 * Calcule les trophées de fin de partie pour tous les participants.
 *
 * Barème :
 *  - vainqueur          : +{@link TROPHIES_PER_WIN} ;
 *  - perdant            : la pénalité de SON rang courant (0 en Bois) ;
 *  - coups spéciaux     : ajoutés par-dessus, sans plafond de rang — c'est
 *                         exactement ce qui les rend spectaculaires.
 *
 * Le résultat est plancherisé à {@link TROPHY_FLOOR} : une rafale subie en Bois
 * ne peut pas créer de solde négatif.
 */
export function computeTrophyChanges(
  entries: TrophyEntry[],
  winnerUserId: string | null,
  adjustments: TrophyAdjustment[] = [],
): TrophyChange[] {
  const special = new Map<string, number>();
  for (const adj of adjustments) {
    special.set(adj.authorUserId, (special.get(adj.authorUserId) ?? 0) + adj.bonus);
    for (const target of adj.targetUserIds) {
      special.set(target, (special.get(target) ?? 0) + adj.penalty);
    }
  }

  return entries.map((entry) => {
    const previousTrophies = normalize(entry.trophies);
    const previousRank = rankForTrophies(previousTrophies);

    const isWinner = winnerUserId != null && entry.userId === winnerUserId;
    const baseDelta = isWinner ? TROPHIES_PER_WIN : previousRank.lossPenalty;
    const specialDelta = special.get(entry.userId) ?? 0;

    const trophies = Math.max(TROPHY_FLOOR, previousTrophies + baseDelta + specialDelta);
    const rank = rankForTrophies(trophies);

    return {
      userId: entry.userId,
      previousTrophies,
      trophies,
      delta: trophies - previousTrophies,
      baseDelta,
      specialDelta,
      previousRank,
      rank,
      rankChanged: rank.label !== previousRank.label,
      promoted: trophies > previousTrophies && rank.label !== previousRank.label,
    };
  });
}
