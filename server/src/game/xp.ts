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

import type { CardBackId, TableTheme, WinReason } from '../types/game.js';
import { CARD_BACKS, SKINS, TABLE_THEMES, UNLOCKABLE_TABLE_THEMES } from '../types/game.js';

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

// ── Courbe de niveau ─────────────────────────────────────────────────────────

/** Niveau plafond. Au-delà, l'XP continue de s'accumuler mais le niveau gèle. */
export const MAX_LEVEL = 60;

/**
 * XP CUMULÉ nécessaire pour atteindre le niveau `n` (niveau 1 = 0 XP).
 *
 * Courbe quadratique douce : `50·k + 25·k²` avec `k = n − 1`.
 * Le coût d'un niveau vaut donc `75 + 50·(k−1)` — 75 XP pour passer 1→2, 125
 * pour 2→3, 175 pour 3→4… La progression est immédiate au début (une ou deux
 * parties par niveau) puis s'allonge linéairement, sans jamais devenir un mur
 * exponentiel injouable.
 */
export function xpForLevel(n: number): number {
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(n)));
  const k = level - 1;
  return 50 * k + 25 * k * k;
}

/**
 * Niveau atteint avec `xp` points cumulés. Inverse de {@link xpForLevel} :
 * on résout 25k² + 50k − xp = 0 puis on corrige d'un cran au cas où l'arrondi
 * flottant tomberait juste à côté d'un palier.
 */
export function levelFromXp(xp: number): number {
  const total = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const k = (-50 + Math.sqrt(2500 + 100 * total)) / 50;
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

export type CosmeticKind = 'card_back' | 'table_theme' | 'skin';

/** Une entrée du catalogue serveur. Le rendu (dessin) appartient au client. */
export interface CosmeticDefinition {
  id: string;
  kind: CosmeticKind;
  /** Libellé français affiché dans le sélecteur. */
  label: string;
  /** Courte accroche affichée sous le libellé. */
  hint: string;
  /** Niveau requis (1 = disponible d'emblée). */
  requiredLevel: number;
}

/** Même entrée, enrichie de l'état pour l'utilisateur courant. */
export interface CosmeticEntry extends CosmeticDefinition {
  unlocked: boolean;
  selected: boolean;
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
    requiredLevel: 3,
  },
  {
    id: 'vagues',
    kind: 'card_back',
    label: 'Vagues',
    hint: 'Ondes cyan qui roulent sous le vernis.',
    requiredLevel: 6,
  },
  {
    id: 'braise',
    kind: 'card_back',
    label: 'Braise',
    hint: 'Rouge profond piqué d’étincelles.',
    requiredLevel: 10,
  },
  {
    id: 'astral',
    kind: 'card_back',
    label: 'Astral',
    hint: 'Ciel violet constellé de points d’or.',
    requiredLevel: 15,
  },
  {
    id: 'or-royal',
    kind: 'card_back',
    label: 'Or royal',
    hint: 'Filigrane doré. Réservé aux habitués.',
    requiredLevel: 22,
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
    requiredLevel: 5,
  },
  {
    id: 'emeraude',
    kind: 'table_theme',
    label: 'Émeraude',
    hint: 'Vert profond, reflets de pierre.',
    requiredLevel: 8,
  },
  {
    id: 'ardoise',
    kind: 'table_theme',
    label: 'Ardoise',
    hint: 'Gris minéral, très sobre.',
    requiredLevel: 12,
  },
  {
    id: 'velours-nuit',
    kind: 'table_theme',
    label: 'Velours de nuit',
    hint: 'Violet sombre et grain de velours.',
    requiredLevel: 18,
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
    id: 'blueprint',
    kind: 'skin',
    label: 'Blueprint',
    hint: 'Grille de construction, tracé d’architecte.',
    requiredLevel: 3,
  },
  {
    id: 'classique',
    kind: 'skin',
    label: 'Classique',
    hint: 'Rouge et noir, serif, papier de jeu.',
    requiredLevel: 5,
  },
  {
    id: 'losange',
    kind: 'skin',
    label: 'Losange',
    hint: 'Blanc épuré, carreaux rouges en motif.',
    requiredLevel: 8,
  },
  {
    id: 'digital',
    kind: 'skin',
    label: 'Digital',
    hint: 'Afficheur 7 segments, néon sur fond noir.',
    requiredLevel: 12,
  },
  {
    id: 'neon-cyberpunk',
    kind: 'skin',
    label: 'Néon Cyberpunk',
    hint: 'Grille synthwave en perspective, bleu et magenta.',
    requiredLevel: 16,
  },
];

/** Tout le catalogue, à plat. */
export const COSMETIC_CATALOGUE: readonly CosmeticDefinition[] = [
  ...CARD_BACK_CATALOGUE,
  ...TABLE_THEME_CATALOGUE,
  ...SKIN_CATALOGUE,
];

/** Retourne la définition d'un cosmétique, ou null (id inconnu / mauvais type). */
export function findCosmetic(kind: CosmeticKind, id: string): CosmeticDefinition | null {
  return COSMETIC_CATALOGUE.find((c) => c.kind === kind && c.id === id) ?? null;
}

/** Le niveau `level` donne-t-il accès à ce cosmétique ? */
export function isCosmeticUnlocked(kind: CosmeticKind, id: string, level: number): boolean {
  const def = findCosmetic(kind, id);
  return def !== null && level >= def.requiredLevel;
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
    (c) => c.requiredLevel > fromLevel && c.requiredLevel <= toLevel,
  );
}

/** Catalogue enrichi pour un joueur (niveau + sélections courantes). */
export function buildCosmeticEntries(
  definitions: readonly CosmeticDefinition[],
  level: number,
  selectedId: string | null,
): CosmeticEntry[] {
  return definitions.map((def) => ({
    ...def,
    unlocked: level >= def.requiredLevel,
    selected: def.id === selectedId,
  }));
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
  return orphans;
}
