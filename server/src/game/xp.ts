/**
 * Progression : XP, niveaux et cosmétiques déblocables (lot H).
 *
 * Ce module est PUR (aucun accès base / socket) : il ne fait que du calcul.
 * Il est appelé par le store SQLite à la fin d'une partie et par la couche
 * socket pour construire le catalogue envoyé au client.
 *
 * ── Pourquoi de l'XP en plus de l'ELO ? ───────────────────────────────────────
 * L'ELO mesure la FORCE (il peut baisser, il est nul à somme constante), l'XP
 * mesure l'ENGAGEMENT (elle ne baisse jamais). Les deux cohabitent : un joueur
 * moyen progresse quand même en niveaux, ce qui débloque du cosmétique sans
 * jamais toucher à l'équité du classement.
 */

import type {
  AchievementId,
  BattleStatId,
  CardBackId,
  TableTheme,
  WinReason,
} from '../types/game.js';
import {
  AVATAR_FRAMES,
  BATTLE_BANNERS,
  BATTLE_STATS,
  CARD_BACKS,
  NAME_STYLES,
  PLAYER_TITLES,
  SKINS,
  TABLE_THEMES,
  TRICK_FX,
  UNLOCKABLE_TABLE_THEMES,
} from '../types/game.js';

// ── Barème d'XP ──────────────────────────────────────────────────────────────

/**
 * Aller au bout d'une partie rapporte toujours quelque chose : une défaite ne
 * doit jamais être « du temps perdu », sinon les joueurs quittent en cours.
 */
export const XP_PARTICIPATION = 12;

/** Gagner, quel que soit le motif. Environ 2,5× la simple participation. */
export const XP_WIN = 30;

/**
 * Bonus par motif de victoire — récompense la difficulté, pas la chance seule :
 *  - `last_trick` : fin de partie normale, aucun bonus (c'est la référence) ;
 *  - `dump_all`   : « Tout déposer » est un pari calculé (somme ≤ 21) qu'on
 *                   choisit de prendre — joli coup, +12 ;
 *  - `triple_7`   : trois 7 en main initiale, ~0,3 % des donnes. C'est rare et
 *                   spectaculaire mais totalement subi : +25, soit moins qu'une
 *                   victoire complète, pour ne pas transformer l'XP en loterie.
 */
export const XP_WIN_REASON_BONUS: Record<WinReason, number> = {
  last_trick: 0,
  dump_all: 12,
  triple_7: 25,
};

/**
 * Bonus par adversaire au-delà du premier : une table à 4 est plus longue et
 * plus dure à gagner qu'un duel, elle doit rapporter davantage.
 * Table de 2 → +0, table de 3 → +4, table de 4 → +8.
 */
export const XP_PER_EXTRA_OPPONENT = 4;

/**
 * Perdant NON éliminé : il a tenu jusqu'au dernier pli sans exploser les 21.
 * Petite consolation qui distingue « j'ai joué » de « j'ai été éliminé ».
 */
export const XP_SURVIVOR = 6;

export interface GameXpInput {
  isWinner: boolean;
  winReason: WinReason | null;
  /** Le joueur a dépassé 21 en déposant tout. */
  eliminated: boolean;
  /** Nombre de joueurs réels à la table (2 à 4). */
  tableSize: number;
}

/**
 * XP gagné par UN joueur pour UNE partie terminée. Toujours ≥ 0.
 *
 * Ordres de grandeur : défaite éliminée en duel = 12, défaite « survivant » à 4
 * = 26, victoire classique en duel = 42, victoire « tout déposer » à 4 = 62,
 * Triple 7 à 4 = 75. Il faut donc ~2 parties pour le niveau 2 et l'écart
 * gagnant/perdant reste raisonnable (facteur ~3), ce qui évite qu'un joueur
 * régulier mais moyen stagne à vie.
 */
export function computeGameXp(input: GameXpInput): number {
  const opponents = Math.max(0, Math.floor(input.tableSize) - 2);
  let xp = XP_PARTICIPATION + opponents * XP_PER_EXTRA_OPPONENT;

  if (input.isWinner) {
    xp += XP_WIN;
    if (input.winReason) xp += XP_WIN_REASON_BONUS[input.winReason] ?? 0;
  } else if (!input.eliminated) {
    xp += XP_SURVIVOR;
  }

  return Math.max(0, Math.round(xp));
}

// ── Pièces d'or (boutique de cosmétiques) ────────────────────────────────────

/** Pièces gagnées par un joueur humain lorsqu'il bat des robots en solo (plafonné par jour). */
export const BOT_WIN_COINS = 5;

/** Base de pièces gagnées pour une victoire en partie multijoueur. */
export const COINS_WIN_BASE = 20;

/** Bonus de pièces selon le motif de victoire (victoire uniquement). */
export const COINS_WIN_REASON_BONUS: Record<WinReason, number> = {
  last_trick: 0,
  dump_all: 5,
  triple_7: 10,
};

/** Bonus de pièces lorsque le vainqueur conclut par Kora / Rafale / Carnage. */
export const COINS_SPECIAL_MOVE_BONUS = 10;

/** Bonus de pièces par adversaire supplémentaire au-delà du duel (+5 à 3, +10 à 4). */
export const COINS_PER_EXTRA_OPPONENT = 5;

export interface GameCoinsInput {
  isWinner: boolean;
  winReason: WinReason | null;
  didSpecialMove?: boolean;
  tableSize: number;
}

/**
 * Pièces d'or gagnées à l'issue d'une partie multijoueur. Strictement 0 en cas de défaite.
 */
export function computeGameCoins(input: GameCoinsInput): number {
  if (!input.isWinner) return 0;
  const opponents = Math.max(0, Math.floor(input.tableSize) - 2);
  let coins = COINS_WIN_BASE + opponents * COINS_PER_EXTRA_OPPONENT;
  if (input.winReason) {
    coins += COINS_WIN_REASON_BONUS[input.winReason] ?? 0;
  }
  if (input.didSpecialMove) {
    coins += COINS_SPECIAL_MOVE_BONUS;
  }
  return Math.max(0, Math.round(coins));
}

// ── Courbe de niveau ─────────────────────────────────────────────────────────

/** Niveau plafond. Au-delà, l'XP continue de s'accumuler mais le niveau gèle. */
export const MAX_LEVEL = 60;

/**
 * XP CUMULÉ nécessaire pour atteindre le niveau `n` (niveau 1 = 0 XP).
 *
 * Courbe quadratique relevée : `150·k + 75·k²` avec `k = n − 1`.
 * Le coût d'un niveau vaut `225 + 150·(k−1)` — 225 XP pour passer 1→2 (~6
 * parties), 375 pour 2→3, 525 pour 3→4, 1 800 XP cumulés pour le niveau 5…
 * On évite de franchir 4 niveaux en une seule journée tout en gardant une
 * progression régulière vers le niveau 60.
 */
export function xpForLevel(n: number): number {
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(n)));
  const k = level - 1;
  return 150 * k + 75 * k * k;
}

/**
 * Niveau atteint avec `xp` points cumulés. Inverse de {@link xpForLevel} :
 * on résout 75k² + 150k − xp = 0 puis on corrige d'un cran au cas où l'arrondi
 * flottant tomberait juste à côté d'un palier.
 */
export function levelFromXp(xp: number): number {
  const total = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const k = (-150 + Math.sqrt(22500 + 300 * total)) / 150;
  let level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(k) + 1));

  // Corrections de sécurité (flottants) : jamais plus d'un cran d'écart.
  while (level < MAX_LEVEL && xpForLevel(level + 1) <= total) level += 1;
  while (level > 1 && xpForLevel(level) > total) level -= 1;

  return level;
}

/** Progression dans le niveau courant — tout ce qu'il faut pour animer la barre. */
export interface XpProgress {
  /** XP cumulé total. */
  xp: number;
  level: number;
  /** XP cumulé requis pour être entré dans le niveau courant. */
  levelFloor: number;
  /** XP cumulé requis pour le niveau suivant (= levelFloor au niveau max). */
  nextLevelAt: number;
  /** XP acquis À L'INTÉRIEUR du niveau courant. */
  xpIntoLevel: number;
  /** Largeur totale du niveau courant, en XP (0 au niveau max). */
  xpForNextLevel: number;
  /** Remplissage de la barre, 0..1 (1 au niveau max). */
  fraction: number;
  isMaxLevel: boolean;
}

/** Décompose un total d'XP en progression affichable. */
export function progressForXp(xp: number): XpProgress {
  const total = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const level = levelFromXp(total);
  const levelFloor = xpForLevel(level);
  const isMaxLevel = level >= MAX_LEVEL;
  const nextLevelAt = isMaxLevel ? levelFloor : xpForLevel(level + 1);
  const xpForNextLevel = Math.max(0, nextLevelAt - levelFloor);
  const xpIntoLevel = Math.max(0, total - levelFloor);

  return {
    xp: total,
    level,
    levelFloor,
    nextLevelAt,
    xpIntoLevel,
    xpForNextLevel,
    fraction: isMaxLevel || xpForNextLevel === 0 ? 1 : Math.min(1, xpIntoLevel / xpForNextLevel),
    isMaxLevel,
  };
}

// ── Catalogue cosmétique ─────────────────────────────────────────────────────

export type CosmeticKind =
  | 'card_back'
  | 'table_theme'
  | 'skin'
  | 'name_style'
  | 'player_title'
  | 'avatar_frame'
  | 'battle_banner'
  | 'battle_stat'
  | 'trick_fx';

/** Statistiques prises en compte pour les déblocages alternatifs (hors niveau XP). */
export interface CosmeticUnlockStats {
  trophies?: number;
  wins?: number;
  gamesPlayed?: number;
  triple7Wins?: number;
  dumpAllWins?: number;
  bestWinStreak?: number;
  koraWins?: number;
  activePlayDays?: number;
  playStreakDays?: number;
}

/**
 * Voie de déblocage alternative au niveau XP : permet d'obtenir un skin par
 * le mérite (victoires, trophées, série, coups spéciaux, exploits, jours de jeu).
 */
export type CosmeticAltUnlock =
  | { kind: 'wins'; min: number; badge: string }
  | { kind: 'games_played'; min: number; badge: string }
  | { kind: 'trophies'; min: number; badge: string }
  | { kind: 'win_streak'; min: number; badge: string }
  | { kind: 'dump_all_wins'; min: number; badge: string }
  | { kind: 'triple7_wins'; min: number; badge: string }
  | { kind: 'kora_wins'; min: number; badge: string }
  | { kind: 'active_days'; min: number; badge: string }
  | { kind: 'achievement'; id: AchievementId; badge: string };

/** Une entrée du catalogue serveur. Le rendu (dessin) appartient au client. */
export interface CosmeticDefinition {
  id: string;
  kind: CosmeticKind;
  /** Libellé français affiché dans le sélecteur. */
  label: string;
  /** Courte accroche affichée sous le libellé. */
  hint: string;
  /** Niveau requis (1 = disponible d'emblée, 99 = réservé boutique / paquets / forge). */
  requiredLevel: number;
  /** Palier de rareté pour les skins déblocables (1 = Classique, 2 = Rare, 3 = Prestige). */
  tier?: 1 | 2 | 3;
  /** Exploit requis à la place du niveau (pour les titres d'exploits). */
  achievementId?: AchievementId;
  /** Voie alternative au niveau XP (OU logique : niveau OU défi). */
  altUnlock?: CosmeticAltUnlock;
  /** Condition affichée si l'élément est verrouillé (exploit ou double voie). */
  unlockLabel?: string;
  /** Prix en pièces d'or dans la boutique (optionnel). */
  priceCoins?: number;
  /** Prix en Éclats universels dans la forge (optionnel). */
  priceShards?: number;
}

/** Même entrée, enrichie de l'état pour l'utilisateur courant. */
export interface CosmeticEntry extends CosmeticDefinition {
  unlocked: boolean;
  selected: boolean;
  purchased: boolean;
  /** Prix catalogue avant remise hebdomadaire éventuelle. */
  basePriceCoins?: number;
  basePriceShards?: number;
  /** Remise active cette semaine en pourcentage (ex. 20 pour -20 %). */
  weeklyDiscountPercent?: number;
}

/**
 * Dos de cartes. Les identifiants sont STABLES (persistés en base) : le client
 * dessine chacun en CSS/SVG, le serveur ne connaît que l'id et le palier.
 */
export const CARD_BACK_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'classique',
    kind: 'card_back',
    label: 'Classique',
    hint: 'Le dos bleu nuit de la maison.',
    requiredLevel: 1,
  },
  {
    id: 'quadrille',
    kind: 'card_back',
    label: 'Quadrillé',
    hint: 'Fines lignes croisées, façon carte de bistrot.',
    requiredLevel: 5,
  },
  {
    id: 'vagues',
    kind: 'card_back',
    label: 'Vagues',
    hint: 'Ondes cyan qui roulent sous le vernis.',
    requiredLevel: 10,
  },
  {
    id: 'braise',
    kind: 'card_back',
    label: 'Braise',
    hint: 'Rouge profond piqué d’étincelles.',
    requiredLevel: 16,
  },
  {
    id: 'astral',
    kind: 'card_back',
    label: 'Astral',
    hint: 'Ciel violet constellé de points d’or.',
    requiredLevel: 24,
  },
  {
    id: 'or-royal',
    kind: 'card_back',
    label: 'Or royal',
    hint: 'Filigrane doré. Réservé aux habitués.',
    requiredLevel: 34,
  },
];

/**
 * Décors de table. Les 4 premiers sont ceux tirés au sort à la création d'une
 * salle : ils restent disponibles pour tout le monde dès le niveau 1. Les
 * suivants ne sortent JAMAIS au hasard, ils se débloquent.
 */
export const TABLE_THEME_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'felt-green',
    kind: 'table_theme',
    label: 'Feutre vert',
    hint: 'La table de référence.',
    requiredLevel: 1,
  },
  {
    id: 'felt-burgundy',
    kind: 'table_theme',
    label: 'Feutre bordeaux',
    hint: 'Chaleureux, un peu club anglais.',
    requiredLevel: 1,
  },
  {
    id: 'wood',
    kind: 'table_theme',
    label: 'Bois ciré',
    hint: 'Plateau verni, comme à la maison.',
    requiredLevel: 1,
  },
  {
    id: 'midnight',
    kind: 'table_theme',
    label: 'Minuit',
    hint: 'Bleu très sombre, parties tardives.',
    requiredLevel: 1,
  },
  {
    id: 'sable-royal',
    kind: 'table_theme',
    label: 'Sable royal',
    hint: 'Feutre beige et liseré doré.',
    requiredLevel: 8,
  },
  {
    id: 'emeraude',
    kind: 'table_theme',
    label: 'Émeraude',
    hint: 'Vert profond, reflets de pierre.',
    requiredLevel: 14,
  },
  {
    id: 'ardoise',
    kind: 'table_theme',
    label: 'Ardoise',
    hint: 'Gris minéral, très sobre.',
    requiredLevel: 22,
  },
  {
    id: 'velours-nuit',
    kind: 'table_theme',
    label: 'Velours de nuit',
    hint: 'Violet sombre et grain de velours.',
    requiredLevel: 32,
  },
];

/**
 * Skins — habillages complets (plateau + dos ET face des cartes).
 *
 * Un skin se superpose au dos et au décor choisis : c'est un LOT cohérent, pas
 * une pièce de plus à assortir. « Aucun » est le rendu CSS historique et reste
 * toujours disponible, ce qui garantit qu'un joueur peut toujours revenir en
 * arrière et qu'un asset manquant n'a jamais d'effet bloquant.
 *
 * Le serveur ne connaît que l'identifiant. Les images vivent côté client dans
 * `client/public/skins/<id>/` et sont chargées localement — voir
 * `client/src/utils/skins.ts` pour le manifeste des fichiers attendus.
 */
export const SKIN_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'aucun',
    kind: 'skin',
    label: 'Sans skin',
    hint: 'Le rendu d’origine, dessiné en CSS.',
    requiredLevel: 1,
  },
  {
    id: 'minimaliste',
    kind: 'skin',
    label: 'Minimaliste',
    hint: 'Blanc pur, tracé géométrique épuré et angles nets.',
    requiredLevel: 1,
  },
  {
    id: 'carnet-kraft',
    kind: 'skin',
    label: 'Carnet Kraft',
    hint: 'Papier ligné kraft, crayon rouge et coutures d’encre.',
    requiredLevel: 1,
  },
  {
    id: 'royal',
    kind: 'skin',
    label: 'Royal',
    hint: 'Ivoire ancien, dorures et enluminures classiques.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'bauhaus',
    kind: 'skin',
    label: 'Bauhaus',
    hint: 'Crème chaud, aplats géométriques et couleurs primaires.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'pop-comics',
    kind: 'skin',
    label: 'Pop Comics',
    hint: 'Trame BD halftone, contours encrés et jaune éclatant.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'ukiyo-e',
    kind: 'skin',
    label: 'Estampe Ukiyo-e',
    hint: 'Papier de riz, vagues japonaises et rouge vermillon.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'art-deco',
    kind: 'skin',
    label: 'Art Déco',
    hint: 'Obsidienne sombre, chevrons dorés et symétrie 1925.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'vitrail',
    kind: 'skin',
    label: 'Vitrail',
    hint: 'Mosaïque cathédrale rubis, saphir et plomb doré.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'steampunk',
    kind: 'skin',
    label: 'Steampunk',
    hint: 'Parchemin vieilli, engrenages et laiton ciselé.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'constellations',
    kind: 'skin',
    label: 'Constellations',
    hint: 'Voûte indigo nocturne, astres d’argent et tracés célestes.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'abysses',
    kind: 'skin',
    label: 'Abysses',
    hint: 'Bleu abyssal et filaments bioluminescents cyan-magenta.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'emeraude-royale',
    kind: 'skin',
    label: 'Émeraude Royale',
    hint: 'Vert impérial profond, filigrane argent et rubis.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'magma',
    kind: 'skin',
    label: 'Magma',
    hint: 'Basalte volcanique riveté et fissures de lave en fusion.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'neon-arcade',
    kind: 'skin',
    label: 'Néon Arcade',
    hint: 'Borne synthwave noire, double cadre rose néon et cyan.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    altUnlock: { kind: 'wins', min: 150, badge: '150 victoires' },
    unlockLabel: '150 victoires · ou Boutique / Paquets / Forge',
  },
  {
    id: 'neon-cyberpunk',
    kind: 'skin',
    label: 'Néon Cyberpunk',
    hint: 'Circuits nocturnes, néon cyan et magenta.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'noir-victorien',
    kind: 'skin',
    label: 'Noir Victorien',
    hint: 'Velours sépia, arabesques d’or ancien et damas carmin.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'pharaon',
    kind: 'skin',
    label: 'Pharaon',
    hint: 'Grès pourpre du désert, hiéroglyphes et or solaire.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    altUnlock: { kind: 'trophies', min: 750, badge: '750 trophées (Rang Or)' },
    unlockLabel: '750 trophées · ou Boutique / Paquets / Forge',
  },
  {
    id: 'crayon',
    kind: 'skin',
    label: 'Crayonné',
    hint: 'Papier kraft dessiné au crayon rouge et hachures à la main.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'trame-pop',
    kind: 'skin',
    label: 'Trame Pop',
    hint: 'Papier crème, contours encrés et trame halftone magenta-cyan.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'tropical',
    kind: 'skin',
    label: 'Tropical',
    hint: 'Ivoire ensoleillé, frises polynésiennes corail et turquoise.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'graffiti',
    kind: 'skin',
    label: 'Graffiti',
    hint: 'Mur urbain clair, éclaboussures d’aérosol et coulures street art.',
    requiredLevel: 99,
    tier: 1,
    priceCoins: 300,
    priceShards: 45,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'origami',
    kind: 'skin',
    label: 'Origami',
    hint: 'Papier washi carmin plié en facettes et coins rabattus.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'textile',
    kind: 'skin',
    label: 'Textile',
    hint: 'Drap tissé grenat et coutures brodées au point de croix.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'cassette',
    kind: 'skin',
    label: 'Cassette',
    hint: 'Boîtier audio rétro 80s, bobines et ondes néon rose-cyan.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'marbre-deco',
    kind: 'skin',
    label: 'Marbre Déco',
    hint: 'Marbre pourpre veiné, filets or rose et éventails 1925.',
    requiredLevel: 99,
    tier: 2,
    priceCoins: 700,
    priceShards: 100,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'gemmes',
    kind: 'skin',
    label: 'Gemmes',
    hint: 'Cristaux facettés rubis et saphir sur prisme joaillier.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'jardin-lumineux',
    kind: 'skin',
    label: 'Jardin Lumineux',
    hint: 'Nuit botanique obsidienne, fleurs luminescentes et or fin.',
    requiredLevel: 99,
    tier: 3,
    priceCoins: 1300,
    priceShards: 180,
    unlockLabel: 'Boutique · Paquets Mystères · Forge',
  },
  {
    id: 'aurore-boreale',
    kind: 'skin',
    label: 'Aurore Boréale',
    hint: 'Voiles polaires émeraude et cyan scintillants.',
    requiredLevel: 99,
    tier: 1,
    altUnlock: { kind: 'active_days', min: 3, badge: '3 jours de jeu actifs' },
    unlockLabel: 'Série active · 3 jours de jeu',
  },
  {
    id: 'cosmos-dore',
    kind: 'skin',
    label: 'Cosmos Doré',
    hint: 'Nébuleuse indigo traversée d’orbites solaires.',
    requiredLevel: 99,
    tier: 2,
    altUnlock: { kind: 'active_days', min: 7, badge: '7 jours de jeu actifs' },
    unlockLabel: 'Série active · 7 jours de jeu',
  },
  {
    id: 'phoenix-imperial',
    kind: 'skin',
    label: 'Phénix Impérial',
    hint: 'Plumes d’or ardent et braises impériales.',
    requiredLevel: 99,
    tier: 3,
    altUnlock: { kind: 'active_days', min: 14, badge: '14 jours de jeu actifs' },
    unlockLabel: 'Série active · 14 jours de jeu',
  },
];

export const NAME_STYLE_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'classique',
    kind: 'name_style',
    label: 'Blanc pur',
    hint: 'Lisible et sobre sur toutes les tables.',
    requiredLevel: 1,
  },
  {
    id: 'cyan-neon',
    kind: 'name_style',
    label: 'Éclat Cyan',
    hint: 'Reflet bleu électrique façon arène.',
    requiredLevel: 4,
  },
  {
    id: 'emeraude',
    kind: 'name_style',
    label: 'Émeraude',
    hint: 'Vert vif lumineux.',
    requiredLevel: 8,
  },
  {
    id: 'rubis',
    kind: 'name_style',
    label: 'Flamme Rubis',
    hint: 'Dégradé corail et carmin ardent.',
    requiredLevel: 13,
  },
  {
    id: 'or-royal',
    kind: 'name_style',
    label: 'Or Royal',
    hint: 'Lettrage doré des champions.',
    requiredLevel: 19,
  },
  {
    id: 'amethyste',
    kind: 'name_style',
    label: 'Améthyste',
    hint: 'Dégradé violet et magenta.',
    requiredLevel: 26,
  },
  {
    id: 'chromatique',
    kind: 'name_style',
    label: 'Chromatique',
    hint: 'Dégradé arc-en-ciel animé, prestige ultime.',
    requiredLevel: 35,
  },
];

export const PLAYER_TITLE_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'aucun',
    kind: 'player_title',
    label: 'Sans titre',
    hint: 'Affiche uniquement votre pseudo.',
    requiredLevel: 1,
  },
  {
    id: 'apprenti',
    kind: 'player_title',
    label: 'Apprenti de la Table',
    hint: 'Le premier titre de maîtrise.',
    requiredLevel: 1,
  },
  {
    id: 'roi-du-3',
    kind: 'player_title',
    label: 'Maître du 3',
    hint: 'Pour ceux qui gardent le 3 jusqu’au bout.',
    requiredLevel: 6,
  },
  {
    id: 'tout-ou-rien',
    kind: 'player_title',
    label: 'Tout ou Rien',
    hint: 'Spécialiste des coups à ≤ 21.',
    requiredLevel: 11,
  },
  {
    id: 'chasseur-de-7',
    kind: 'player_title',
    label: 'Chasseur de 7',
    hint: 'Toujours à l’affût du Triple 7.',
    requiredLevel: 16,
  },
  {
    id: 'stratege',
    kind: 'player_title',
    label: 'Fin Stratège',
    hint: 'Lit le pli avant tout le monde.',
    requiredLevel: 22,
  },
  {
    id: 'maitre-kora',
    kind: 'player_title',
    label: 'Roi du Kora',
    hint: 'Redoutable en fin de partie.',
    requiredLevel: 28,
  },
  {
    id: 'legende',
    kind: 'player_title',
    label: 'Légende de La Mappe',
    hint: 'Titre de prestige suprême.',
    requiredLevel: 38,
  },
  {
    id: 'vainqueur-777',
    kind: 'player_title',
    label: 'Triple Sept',
    hint: 'Remporter une partie en annonçant trois 7.',
    requiredLevel: 1,
    achievementId: 'triple_7_win',
    unlockLabel: 'Exploit : Gagner avec un Triple 7',
  },
  {
    id: 'as-du-21',
    kind: 'player_title',
    label: 'As du 21',
    hint: 'Maîtriser le pari risqué du Tout déposer.',
    requiredLevel: 1,
    achievementId: 'dump_all_5',
    unlockLabel: 'Exploit : 5 victoires Tout déposer',
  },
  {
    id: 'dompteur-kora',
    kind: 'player_title',
    label: 'Dompteur du 3',
    hint: 'Conclure un match par Kora, Rafale ou Carnage.',
    requiredLevel: 1,
    achievementId: 'special_move',
    unlockLabel: 'Exploit : Réussir Kora, Rafale ou Carnage',
  },
  {
    id: 'centurion',
    kind: 'player_title',
    label: 'Centurion',
    hint: 'Enchaîner les victoires autour du tapis.',
    requiredLevel: 1,
    achievementId: 'wins_25',
    unlockLabel: 'Exploit : 25 victoires',
  },
  {
    id: 'habitue-table',
    kind: 'player_title',
    label: 'Habitué du Feutre',
    hint: 'Toujours présent quand la table s’ouvre.',
    requiredLevel: 1,
    achievementId: 'games_50',
    unlockLabel: 'Exploit : 50 parties jouées',
  },
];

export const AVATAR_FRAME_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'aucun',
    kind: 'avatar_frame',
    label: 'Classique',
    hint: 'Contour discret sans ornement.',
    requiredLevel: 1,
  },
  {
    id: 'cyan',
    kind: 'avatar_frame',
    label: 'Halo Cyan',
    hint: 'Anneau lumineux bleu électrique.',
    requiredLevel: 4,
  },
  {
    id: 'emeraude',
    kind: 'avatar_frame',
    label: 'Émeraude',
    hint: 'Bordure vert jade brillante.',
    requiredLevel: 9,
  },
  {
    id: 'braise',
    kind: 'avatar_frame',
    label: 'Braise',
    hint: 'Anneau ambre et flamme.',
    requiredLevel: 15,
  },
  {
    id: 'or-royal',
    kind: 'avatar_frame',
    label: 'Or Royal',
    hint: 'Couronne dorée autour de votre photo.',
    requiredLevel: 23,
  },
  {
    id: 'prismatique',
    kind: 'avatar_frame',
    label: 'Prismatique',
    hint: 'Anneau chromatique animé.',
    requiredLevel: 33,
  },
];

export const BATTLE_BANNER_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'classique',
    kind: 'battle_banner',
    label: 'Ardoise Nocturne',
    hint: 'Fond sombre sobre pour vos duels.',
    requiredLevel: 1,
  },
  {
    id: 'aurore',
    kind: 'battle_banner',
    label: 'Aurore Cyan',
    hint: 'Halos bleu électrique et reflets d’arène.',
    requiredLevel: 4,
  },
  {
    id: 'emeraude',
    kind: 'battle_banner',
    label: 'Tapis Émeraude',
    hint: 'Éclat jade inspiré des tables royales.',
    requiredLevel: 9,
  },
  {
    id: 'braise',
    kind: 'battle_banner',
    label: 'Braise Ardente',
    hint: 'Dégradé rubis et braises dorées.',
    requiredLevel: 15,
  },
  {
    id: 'or-imperial',
    kind: 'battle_banner',
    label: 'Or Impérial',
    hint: 'Bannière dorée des champions.',
    requiredLevel: 21,
  },
  {
    id: 'galaxie',
    kind: 'battle_banner',
    label: 'Nébuleuse Prismatique',
    hint: 'Rayonnement néon multicolore.',
    requiredLevel: 30,
  },
];

export const BATTLE_STAT_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'trophies',
    kind: 'battle_stat',
    label: 'Trophées',
    hint: 'Met en avant votre total de trophées.',
    requiredLevel: 1,
  },
  {
    id: 'wins',
    kind: 'battle_stat',
    label: 'Victoires',
    hint: 'Affiche votre nombre total de victoires.',
    requiredLevel: 1,
  },
  {
    id: 'level',
    kind: 'battle_stat',
    label: 'Niveau XP',
    hint: 'Affiche votre niveau d’expérience.',
    requiredLevel: 1,
  },
  {
    id: 'triple7',
    kind: 'battle_stat',
    label: 'Triple 7',
    hint: 'Vos victoires annoncées au Triple 7.',
    requiredLevel: 7,
  },
  {
    id: 'dumpAll',
    kind: 'battle_stat',
    label: 'Tout déposer',
    hint: 'Vos victoires sur pari ≤ 21.',
    requiredLevel: 12,
  },
];

export const TRICK_FX_CATALOGUE: readonly CosmeticDefinition[] = [
  {
    id: 'classique',
    kind: 'trick_fx',
    label: 'Éclat Doré',
    hint: 'Étincelles dorées classiques à chaque pli remporté.',
    requiredLevel: 1,
  },
  {
    id: 'foudre',
    kind: 'trick_fx',
    label: 'Arc Électrique',
    hint: 'Onde de choc cyan et décharge néon.',
    requiredLevel: 6,
  },
  {
    id: 'flammes',
    kind: 'trick_fx',
    label: 'Gerbe de Braises',
    hint: 'Tourbillon incandescent rubis et or.',
    requiredLevel: 12,
  },
  {
    id: 'pluie-or',
    kind: 'trick_fx',
    label: 'Pluie d’Or',
    hint: 'Paillettes et éclats dorés sur le tapis.',
    requiredLevel: 20,
  },
  {
    id: 'nova-prismatique',
    kind: 'trick_fx',
    label: 'Nova Prismatique',
    hint: 'Double onde arc-en-ciel et gerbe étoilée.',
    requiredLevel: 30,
  },
];

/** Tout le catalogue, à plat. */
export const COSMETIC_CATALOGUE: readonly CosmeticDefinition[] = [
  ...CARD_BACK_CATALOGUE,
  ...TABLE_THEME_CATALOGUE,
  ...SKIN_CATALOGUE,
  ...NAME_STYLE_CATALOGUE,
  ...PLAYER_TITLE_CATALOGUE,
  ...AVATAR_FRAME_CATALOGUE,
  ...BATTLE_BANNER_CATALOGUE,
  ...BATTLE_STAT_CATALOGUE,
  ...TRICK_FX_CATALOGUE,
];

/** Retourne la définition d'un cosmétique, ou null (id inconnu / mauvais type). */
export function findCosmetic(kind: CosmeticKind, id: string): CosmeticDefinition | null {
  return COSMETIC_CATALOGUE.find((c) => c.kind === kind && c.id === id) ?? null;
}

/** Vérifie si la voie de déblocage alternative (stats / exploits) est satisfaite. */
export function isAltUnlockMet(
  alt: CosmeticAltUnlock,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
): boolean {
  switch (alt.kind) {
    case 'wins':
      return (stats?.wins ?? 0) >= alt.min || (alt.min === 25 && achievements.includes('wins_25'));
    case 'games_played':
      return (
        (stats?.gamesPlayed ?? 0) >= alt.min ||
        (alt.min === 50 && achievements.includes('games_50'))
      );
    case 'trophies':
      return (stats?.trophies ?? 0) >= alt.min;
    case 'win_streak':
      return (stats?.bestWinStreak ?? 0) >= alt.min;
    case 'dump_all_wins':
      return (
        (stats?.dumpAllWins ?? 0) >= alt.min ||
        (alt.min === 5 && achievements.includes('dump_all_5'))
      );
    case 'triple7_wins':
      return (stats?.triple7Wins ?? 0) >= alt.min || achievements.includes('triple_7_win');
    case 'kora_wins':
      return (stats?.koraWins ?? 0) >= alt.min || achievements.includes('special_move');
    case 'active_days':
      return (stats?.activePlayDays ?? 0) >= alt.min;
    case 'achievement': {
      if (achievements.includes(alt.id)) return true;
      if (alt.id === 'wins_25') return (stats?.wins ?? 0) >= 25;
      if (alt.id === 'games_50') return (stats?.gamesPlayed ?? 0) >= 50;
      if (alt.id === 'dump_all_5') return (stats?.dumpAllWins ?? 0) >= 5;
      if (alt.id === 'triple_7_win') return (stats?.triple7Wins ?? 0) >= 1;
      if (alt.id === 'special_move') return (stats?.koraWins ?? 0) >= 1;
      return false;
    }
    default:
      return false;
  }
}

/** Clé canonique persistée pour un achat en boutique (`"<kind>:<id>"`). */
export function cosmeticPurchaseKey(kind: CosmeticKind, id: string): string {
  return `${kind}:${id}`;
}

/** Découpe une clé `"<kind>:<id>"` si son format est valide. */
export function parseCosmeticPurchaseKey(
  raw: string,
): { kind: CosmeticKind; id: string } | null {
  if (typeof raw !== 'string') return null;
  const idx = raw.indexOf(':');
  if (idx <= 0 || idx === raw.length - 1) return null;
  const kind = raw.slice(0, idx) as CosmeticKind;
  const id = raw.slice(idx + 1);
  return { kind, id };
}

/** Skins gratuits disponibles dès le départ. */
export const STARTER_SKIN_IDS: ReadonlySet<string> = new Set([
  'aucun',
  'minimaliste',
  'carnet-kraft',
]);

/** Remise hebdomadaire de la boutique en pourcentage. */
export const WEEKLY_DEAL_DISCOUNT_PERCENT = 20;

export interface WeeklyDealInfo {
  weekKey: string;
  skinId: string;
  label: string;
  tier: 1 | 2 | 3;
  discountPercent: number;
  baseCoins: number;
  discountedCoins: number;
  baseShards: number;
  discountedShards: number;
}

/** Clé de semaine ISO UTC (`YYYY-Www`). */
export function utcWeekKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const utcDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Sélectionne de façon déterministe 1 skin en promotion à -20 % pour la semaine UTC courante. */
export function getWeeklyDeal(nowMs: number = Date.now()): WeeklyDealInfo {
  const pool = SKIN_CATALOGUE.filter(
    (s) => typeof s.priceCoins === 'number' && s.priceCoins > 0 && typeof s.priceShards === 'number' && s.priceShards > 0,
  );
  const weekKey = utcWeekKey(nowMs);
  let hash = 2166136261;
  for (let i = 0; i < weekKey.length; i += 1) {
    hash ^= weekKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const chosen = pool[Math.abs(hash) % pool.length]!;
  const baseCoins = chosen.priceCoins!;
  const baseShards = chosen.priceShards!;
  const factor = (100 - WEEKLY_DEAL_DISCOUNT_PERCENT) / 100;
  return {
    weekKey,
    skinId: chosen.id,
    label: chosen.label,
    tier: chosen.tier ?? 1,
    discountPercent: WEEKLY_DEAL_DISCOUNT_PERCENT,
    baseCoins,
    discountedCoins: Math.max(1, Math.round(baseCoins * factor)),
    baseShards,
    discountedShards: Math.max(1, Math.round(baseShards * factor)),
  };
}

/** Prix effectif d'un cosmétique (pièces ou Éclats) en tenant compte de la promo hebdomadaire. */
export function effectiveCosmeticPrice(
  def: CosmeticDefinition,
  currency: 'coins' | 'shards' = 'coins',
  nowMs: number = Date.now(),
): number | null {
  const base = currency === 'shards' ? def.priceShards : def.priceCoins;
  if (typeof base !== 'number' || base <= 0) return null;
  if (def.kind === 'skin') {
    const deal = getWeeklyDeal(nowMs);
    if (deal.skinId === def.id) {
      return currency === 'shards' ? deal.discountedShards : deal.discountedCoins;
    }
  }
  return base;
}

/**
 * Protège rétroactivement un joueur qui équipait déjà un skin non-starter
 * avant la refonte économique : on préserve son skin dans `purchasedCosmetics`.
 */
export function ensureEquippedSkinInPurchased(
  skin: string | undefined | null,
  purchasedIds: readonly string[] = [],
): string[] {
  if (!skin || STARTER_SKIN_IDS.has(skin)) return [...purchasedIds];
  const def = findCosmetic('skin', skin);
  if (!def) return [...purchasedIds];
  const key = cosmeticPurchaseKey('skin', skin);
  if (purchasedIds.includes(key)) return [...purchasedIds];
  return [...purchasedIds, key];
}

/** Vérifie qu'une clé d'achat ou de drop de paquet correspond à un cosmétique déblocable du catalogue. */
export function isValidPurchaseKey(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const parsed = parseCosmeticPurchaseKey(raw);
  if (!parsed) return false;
  const def = findCosmetic(parsed.kind, parsed.id);
  if (!def) return false;
  if (def.altUnlock?.kind === 'active_days') {
    return Boolean(
      (typeof def.priceCoins === 'number' && def.priceCoins > 0) ||
        (typeof def.priceShards === 'number' && def.priceShards > 0),
    );
  }
  return Boolean(
    def.requiredLevel > 1 ||
      (typeof def.priceCoins === 'number' && def.priceCoins > 0) ||
      (typeof def.priceShards === 'number' && def.priceShards > 0) ||
      Boolean(def.achievementId),
  );
}

export function isDefinitionUnlocked(
  def: CosmeticDefinition,
  level: number,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
  purchasedIds: readonly string[] = [],
): boolean {
  if (purchasedIds.includes(cosmeticPurchaseKey(def.kind, def.id))) {
    return true;
  }
  if (def.achievementId) return achievements.includes(def.achievementId);
  if (level >= def.requiredLevel) return true;
  if (def.altUnlock && isAltUnlockMet(def.altUnlock, achievements, stats)) return true;
  return false;
}

/** Le niveau `level`, les exploits, les stats ou la boutique donnent-ils accès à ce cosmétique ? */
export function isCosmeticUnlocked(
  kind: CosmeticKind,
  id: string,
  level: number,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
  purchasedIds: readonly string[] = [],
): boolean {
  const def = findCosmetic(kind, id);
  if (!def) return false;
  return isDefinitionUnlocked(def, level, achievements, stats, purchasedIds);
}

/**
 * Évalue les exploits débloqués à partir des statistiques à jour et du contexte de partie.
 */
export function evaluateUnlockedAchievements(
  stats: {
    gamesPlayed: number;
    wins: number;
    triple7Wins: number;
    dumpAllWins: number;
  },
  existing: readonly AchievementId[],
  ctx?: {
    isWinner?: boolean;
    winReason?: WinReason | null;
    didSpecialMove?: boolean;
  },
): {
  all: AchievementId[];
  newlyUnlocked: AchievementId[];
  newlyUnlockedCosmetics: CosmeticDefinition[];
} {
  const current = new Set<AchievementId>(existing);
  const candidateChecks: Array<[AchievementId, boolean]> = [
    ['triple_7_win', stats.triple7Wins >= 1 || (Boolean(ctx?.isWinner) && ctx?.winReason === 'triple_7')],
    ['dump_all_5', stats.dumpAllWins >= 5],
    ['special_move', Boolean(ctx?.didSpecialMove)],
    ['wins_25', stats.wins >= 25],
    ['games_50', stats.gamesPlayed >= 50],
  ];

  const newlyUnlocked: AchievementId[] = [];
  for (const [id, met] of candidateChecks) {
    if (met && !current.has(id)) {
      current.add(id);
      newlyUnlocked.push(id);
    }
  }

  const newlyUnlockedCosmetics = COSMETIC_CATALOGUE.filter(
    (c) => c.achievementId && newlyUnlocked.includes(c.achievementId),
  );

  return {
    all: [...current],
    newlyUnlocked,
    newlyUnlockedCosmetics,
  };
}

/** Formate la statistique choisie pour la Carte de combat avant match. */
export function formatBattleStatLabel(
  statId: BattleStatId,
  stats: {
    trophies: number;
    wins: number;
    level: number;
    triple7Wins: number;
    dumpAllWins: number;
  },
): string {
  switch (statId) {
    case 'wins':
      return `${stats.wins} victoire${stats.wins > 1 ? 's' : ''}`;
    case 'level':
      return `Niv. ${stats.level}`;
    case 'triple7':
      return `${stats.triple7Wins} Triple 7`;
    case 'dumpAll':
      return `${stats.dumpAllWins} Tout déposer`;
    case 'trophies':
    default:
      return `${stats.trophies} trophées`;
  }
}

/**
 * Cosmétiques franchis en passant de `fromLevel` à `toLevel` (exclusif →
 * inclusif). Sert à afficher « Nouveau dos débloqué ! » après une montée.
 */
export function cosmeticsUnlockedBetween(
  fromLevel: number,
  toLevel: number,
): CosmeticDefinition[] {
  if (toLevel <= fromLevel) return [];
  return COSMETIC_CATALOGUE.filter(
    (c) => !c.achievementId && c.requiredLevel > fromLevel && c.requiredLevel <= toLevel,
  );
}

/**
 * Cosmétiques nouvellement débloqués entre un état avant-partie et après-partie
 * (prend en compte les montées de niveau ET les voies alternatives : trophées,
 * victoires, séries, exploits).
 */
export function cosmeticsUnlockedByProgress(
  before: {
    level: number;
    achievements?: readonly string[];
    stats?: CosmeticUnlockStats;
    purchasedIds?: readonly string[];
  },
  after: {
    level: number;
    achievements?: readonly string[];
    stats?: CosmeticUnlockStats;
    purchasedIds?: readonly string[];
  },
): CosmeticDefinition[] {
  const afterPurchased = after.purchasedIds ?? before.purchasedIds ?? [];
  return COSMETIC_CATALOGUE.filter(
    (def) =>
      !isDefinitionUnlocked(
        def,
        before.level,
        before.achievements ?? [],
        before.stats,
        before.purchasedIds ?? [],
      ) &&
      isDefinitionUnlocked(
        def,
        after.level,
        after.achievements ?? [],
        after.stats,
        afterPurchased,
      ),
  );
}

/** Catalogue enrichi pour un joueur (niveau + exploits + stats + achats/drops + promo hebdo + sélections courantes). */
export function buildCosmeticEntries(
  definitions: readonly CosmeticDefinition[],
  level: number,
  selectedId: string | null,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
  purchasedIds: readonly string[] = [],
  nowMs: number = Date.now(),
): CosmeticEntry[] {
  const purchasedSet = new Set(purchasedIds);
  const deal = getWeeklyDeal(nowMs);
  return definitions.map((def) => {
    const isDeal =
      def.kind === 'skin' &&
      def.id === deal.skinId &&
      typeof def.priceCoins === 'number' &&
      typeof def.priceShards === 'number';
    return {
      ...def,
      ...(isDeal
        ? {
            basePriceCoins: def.priceCoins,
            basePriceShards: def.priceShards,
            priceCoins: deal.discountedCoins,
            priceShards: deal.discountedShards,
            weeklyDiscountPercent: deal.discountPercent,
          }
        : {}),
      unlocked: isDefinitionUnlocked(def, level, achievements, stats, purchasedIds),
      selected: def.id === selectedId,
      purchased: purchasedSet.has(cosmeticPurchaseKey(def.kind, def.id)),
    };
  });
}

// ── Garde-fous d'intégrité (le catalogue doit couvrir les ids déclarés) ───────

/** Ids de dos de cartes réellement décrits par le catalogue. */
export const CATALOGUED_CARD_BACKS: readonly CardBackId[] = CARD_BACK_CATALOGUE.map(
  (c) => c.id as CardBackId,
);

/** Ids de décors réellement décrits par le catalogue. */
export const CATALOGUED_TABLE_THEMES: readonly TableTheme[] = TABLE_THEME_CATALOGUE.map(
  (c) => c.id as TableTheme,
);

/**
 * Vérifie au démarrage que chaque id déclaré dans `types/game.ts` possède bien
 * une entrée de catalogue (sinon le client afficherait une case vide). Renvoie
 * la liste des ids orphelins — vide en fonctionnement normal.
 */
export function findUncataloguedIds(): string[] {
  const orphans: string[] = [];
  for (const id of CARD_BACKS) {
    if (!findCosmetic('card_back', id)) orphans.push(`card_back:${id}`);
  }
  for (const id of [...TABLE_THEMES, ...UNLOCKABLE_TABLE_THEMES]) {
    if (!findCosmetic('table_theme', id)) orphans.push(`table_theme:${id}`);
  }
  for (const id of SKINS) {
    if (!findCosmetic('skin', id)) orphans.push(`skin:${id}`);
  }
  for (const id of NAME_STYLES) {
    if (!findCosmetic('name_style', id)) orphans.push(`name_style:${id}`);
  }
  for (const id of PLAYER_TITLES) {
    if (!findCosmetic('player_title', id)) orphans.push(`player_title:${id}`);
  }
  for (const id of AVATAR_FRAMES) {
    if (!findCosmetic('avatar_frame', id)) orphans.push(`avatar_frame:${id}`);
  }
  for (const id of BATTLE_BANNERS) {
    if (!findCosmetic('battle_banner', id)) orphans.push(`battle_banner:${id}`);
  }
  for (const id of BATTLE_STATS) {
    if (!findCosmetic('battle_stat', id)) orphans.push(`battle_stat:${id}`);
  }
  for (const id of TRICK_FX) {
    if (!findCosmetic('trick_fx', id)) orphans.push(`trick_fx:${id}`);
  }
  return orphans;
}
