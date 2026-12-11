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
}

/**
 * Voie de déblocage alternative au niveau XP : permet d'obtenir un skin par
 * le mérite (victoires, trophées, série, coups spéciaux, exploits).
 */
export type CosmeticAltUnlock =
  | { kind: 'wins'; min: number; badge: string }
  | { kind: 'games_played'; min: number; badge: string }
  | { kind: 'trophies'; min: number; badge: string }
  | { kind: 'win_streak'; min: number; badge: string }
  | { kind: 'dump_all_wins'; min: number; badge: string }
  | { kind: 'triple7_wins'; min: number; badge: string }
  | { kind: 'kora_wins'; min: number; badge: string }
  | { kind: 'achievement'; id: AchievementId; badge: string };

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
  /** Exploit requis à la place du niveau (pour les titres d'exploits). */
  achievementId?: AchievementId;
  /** Voie alternative au niveau XP (OU logique : niveau OU défi). */
  altUnlock?: CosmeticAltUnlock;
  /** Condition affichée si l'élément est verrouillé (exploit ou double voie). */
  unlockLabel?: string;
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
    requiredLevel: 2,
    altUnlock: { kind: 'wins', min: 3, badge: '3 victoires' },
    unlockLabel: '3 victoires · ou Niv. 2',
  },
  {
    id: 'bauhaus',
    kind: 'skin',
    label: 'Bauhaus',
    hint: 'Crème chaud, aplats géométriques et couleurs primaires.',
    requiredLevel: 2,
    altUnlock: { kind: 'games_played', min: 5, badge: '5 parties' },
    unlockLabel: '5 parties jouées · ou Niv. 2',
  },
  {
    id: 'pop-comics',
    kind: 'skin',
    label: 'Pop Comics',
    hint: 'Trame BD halftone, contours encrés et jaune éclatant.',
    requiredLevel: 3,
    altUnlock: { kind: 'dump_all_wins', min: 1, badge: 'Tout déposer ×1' },
    unlockLabel: '1 victoire Tout déposer · ou Niv. 3',
  },
  {
    id: 'ukiyo-e',
    kind: 'skin',
    label: 'Estampe Ukiyo-e',
    hint: 'Papier de riz, vagues japonaises et rouge vermillon.',
    requiredLevel: 4,
    altUnlock: { kind: 'wins', min: 10, badge: '10 victoires' },
    unlockLabel: '10 victoires · ou Niv. 4',
  },
  {
    id: 'art-deco',
    kind: 'skin',
    label: 'Art Déco',
    hint: 'Obsidienne sombre, chevrons dorés et symétrie 1925.',
    requiredLevel: 4,
    altUnlock: { kind: 'triple7_wins', min: 1, badge: 'Triple 7' },
    unlockLabel: 'Gagner avec un Triple 7 · ou Niv. 4',
  },
  {
    id: 'vitrail',
    kind: 'skin',
    label: 'Vitrail',
    hint: 'Mosaïque cathédrale rubis, saphir et plomb doré.',
    requiredLevel: 5,
    altUnlock: { kind: 'trophies', min: 50, badge: '50 trophées' },
    unlockLabel: 'Atteindre 50 trophées · ou Niv. 5',
  },
  {
    id: 'steampunk',
    kind: 'skin',
    label: 'Steampunk',
    hint: 'Parchemin vieilli, engrenages et laiton ciselé.',
    requiredLevel: 6,
    altUnlock: { kind: 'wins', min: 15, badge: '15 victoires' },
    unlockLabel: '15 victoires · ou Niv. 6',
  },
  {
    id: 'constellations',
    kind: 'skin',
    label: 'Constellations',
    hint: 'Voûte indigo nocturne, astres d’argent et tracés célestes.',
    requiredLevel: 7,
    altUnlock: { kind: 'win_streak', min: 3, badge: 'Série ×3' },
    unlockLabel: 'Série de 3 victoires · ou Niv. 7',
  },
  {
    id: 'abysses',
    kind: 'skin',
    label: 'Abysses',
    hint: 'Bleu abyssal et filaments bioluminescents cyan-magenta.',
    requiredLevel: 8,
    altUnlock: { kind: 'games_played', min: 20, badge: '20 parties' },
    unlockLabel: '20 parties jouées · ou Niv. 8',
  },
  {
    id: 'emeraude-royale',
    kind: 'skin',
    label: 'Émeraude Royale',
    hint: 'Vert impérial profond, filigrane argent et rubis.',
    requiredLevel: 9,
    altUnlock: { kind: 'trophies', min: 120, badge: '120 trophées (Or)' },
    unlockLabel: 'Atteindre 120 trophées · ou Niv. 9',
  },
  {
    id: 'magma',
    kind: 'skin',
    label: 'Magma',
    hint: 'Basalte volcanique riveté et fissures de lave en fusion.',
    requiredLevel: 10,
    altUnlock: { kind: 'kora_wins', min: 1, badge: 'Kora / Rafale / Carnage' },
    unlockLabel: 'Réussir Kora, Rafale ou Carnage · ou Niv. 10',
  },
  {
    id: 'neon-arcade',
    kind: 'skin',
    label: 'Néon Arcade',
    hint: 'Borne synthwave noire, double cadre rose néon et cyan.',
    requiredLevel: 11,
    altUnlock: { kind: 'achievement', id: 'wins_25', badge: '25 victoires' },
    unlockLabel: 'Exploit 25 victoires · ou Niv. 11',
  },
  {
    id: 'neon-cyberpunk',
    kind: 'skin',
    label: 'Néon Cyberpunk',
    hint: 'Circuits nocturnes, néon cyan et magenta.',
    requiredLevel: 12,
    altUnlock: { kind: 'achievement', id: 'games_50', badge: '50 parties' },
    unlockLabel: 'Exploit 50 parties · ou Niv. 12',
  },
  {
    id: 'noir-victorien',
    kind: 'skin',
    label: 'Noir Victorien',
    hint: 'Velours sépia, arabesques d’or ancien et damas carmin.',
    requiredLevel: 13,
    altUnlock: { kind: 'achievement', id: 'dump_all_5', badge: 'Tout déposer ×5' },
    unlockLabel: '5 victoires Tout déposer · ou Niv. 13',
  },
  {
    id: 'pharaon',
    kind: 'skin',
    label: 'Pharaon',
    hint: 'Grès pourpre du désert, hiéroglyphes et or solaire.',
    requiredLevel: 15,
    altUnlock: { kind: 'trophies', min: 250, badge: '250 trophées (Prestige)' },
    unlockLabel: 'Atteindre 250 trophées · ou Niv. 15',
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
    requiredLevel: 2,
  },
  {
    id: 'emeraude',
    kind: 'name_style',
    label: 'Émeraude',
    hint: 'Vert vif lumineux.',
    requiredLevel: 4,
  },
  {
    id: 'rubis',
    kind: 'name_style',
    label: 'Flamme Rubis',
    hint: 'Dégradé corail et carmin ardent.',
    requiredLevel: 7,
  },
  {
    id: 'or-royal',
    kind: 'name_style',
    label: 'Or Royal',
    hint: 'Lettrage doré des champions.',
    requiredLevel: 11,
  },
  {
    id: 'amethyste',
    kind: 'name_style',
    label: 'Améthyste',
    hint: 'Dégradé violet et magenta.',
    requiredLevel: 15,
  },
  {
    id: 'chromatique',
    kind: 'name_style',
    label: 'Chromatique',
    hint: 'Dégradé arc-en-ciel animé, prestige ultime.',
    requiredLevel: 20,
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
    requiredLevel: 3,
  },
  {
    id: 'tout-ou-rien',
    kind: 'player_title',
    label: 'Tout ou Rien',
    hint: 'Spécialiste des coups à ≤ 21.',
    requiredLevel: 6,
  },
  {
    id: 'chasseur-de-7',
    kind: 'player_title',
    label: 'Chasseur de 7',
    hint: 'Toujours à l’affût du Triple 7.',
    requiredLevel: 9,
  },
  {
    id: 'stratege',
    kind: 'player_title',
    label: 'Fin Stratège',
    hint: 'Lit le pli avant tout le monde.',
    requiredLevel: 13,
  },
  {
    id: 'maitre-kora',
    kind: 'player_title',
    label: 'Roi du Kora',
    hint: 'Redoutable en fin de partie.',
    requiredLevel: 17,
  },
  {
    id: 'legende',
    kind: 'player_title',
    label: 'Légende de La Mappe',
    hint: 'Titre de prestige suprême.',
    requiredLevel: 25,
  },
  {
    id: 'vainqueur-777',
    kind: 'player_title',
    label: 'Triple Sept',
    hint: 'Remporter une donne d’entrée avec trois 7.',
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
    requiredLevel: 2,
  },
  {
    id: 'emeraude',
    kind: 'avatar_frame',
    label: 'Émeraude',
    hint: 'Bordure vert jade brillante.',
    requiredLevel: 5,
  },
  {
    id: 'braise',
    kind: 'avatar_frame',
    label: 'Braise',
    hint: 'Anneau ambre et flamme.',
    requiredLevel: 8,
  },
  {
    id: 'or-royal',
    kind: 'avatar_frame',
    label: 'Or Royal',
    hint: 'Couronne dorée autour de votre photo.',
    requiredLevel: 14,
  },
  {
    id: 'prismatique',
    kind: 'avatar_frame',
    label: 'Prismatique',
    hint: 'Anneau chromatique animé.',
    requiredLevel: 22,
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
    requiredLevel: 2,
  },
  {
    id: 'emeraude',
    kind: 'battle_banner',
    label: 'Tapis Émeraude',
    hint: 'Éclat jade inspiré des tables royales.',
    requiredLevel: 5,
  },
  {
    id: 'braise',
    kind: 'battle_banner',
    label: 'Braise Ardente',
    hint: 'Dégradé rubis et braises dorées.',
    requiredLevel: 9,
  },
  {
    id: 'or-imperial',
    kind: 'battle_banner',
    label: 'Or Impérial',
    hint: 'Bannière dorée des champions.',
    requiredLevel: 14,
  },
  {
    id: 'galaxie',
    kind: 'battle_banner',
    label: 'Nébuleuse Prismatique',
    hint: 'Rayonnement néon multicolore.',
    requiredLevel: 19,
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
    hint: 'Vos victoires instantanées au Triple 7.',
    requiredLevel: 4,
  },
  {
    id: 'dumpAll',
    kind: 'battle_stat',
    label: 'Tout déposer',
    hint: 'Vos victoires sur pari ≤ 21.',
    requiredLevel: 7,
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
    requiredLevel: 4,
  },
  {
    id: 'flammes',
    kind: 'trick_fx',
    label: 'Gerbe de Braises',
    hint: 'Tourbillon incandescent rubis et or.',
    requiredLevel: 8,
  },
  {
    id: 'pluie-or',
    kind: 'trick_fx',
    label: 'Pluie d’Or',
    hint: 'Paillettes et éclats dorés sur le tapis.',
    requiredLevel: 12,
  },
  {
    id: 'nova-prismatique',
    kind: 'trick_fx',
    label: 'Nova Prismatique',
    hint: 'Double onde arc-en-ciel et gerbe étoilée.',
    requiredLevel: 18,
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

export function isDefinitionUnlocked(
  def: CosmeticDefinition,
  level: number,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
): boolean {
  if (def.achievementId) return achievements.includes(def.achievementId);
  if (level >= def.requiredLevel) return true;
  if (def.altUnlock && isAltUnlockMet(def.altUnlock, achievements, stats)) return true;
  return false;
}

/** Le niveau `level`, les exploits ou les stats donnent-ils accès à ce cosmétique ? */
export function isCosmeticUnlocked(
  kind: CosmeticKind,
  id: string,
  level: number,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
): boolean {
  const def = findCosmetic(kind, id);
  if (!def) return false;
  return isDefinitionUnlocked(def, level, achievements, stats);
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
  before: { level: number; achievements?: readonly string[]; stats?: CosmeticUnlockStats },
  after: { level: number; achievements?: readonly string[]; stats?: CosmeticUnlockStats },
): CosmeticDefinition[] {
  return COSMETIC_CATALOGUE.filter(
    (def) =>
      !isDefinitionUnlocked(def, before.level, before.achievements ?? [], before.stats) &&
      isDefinitionUnlocked(def, after.level, after.achievements ?? [], after.stats),
  );
}

/** Catalogue enrichi pour un joueur (niveau + exploits + stats + sélections courantes). */
export function buildCosmeticEntries(
  definitions: readonly CosmeticDefinition[],
  level: number,
  selectedId: string | null,
  achievements: readonly string[] = [],
  stats?: CosmeticUnlockStats,
): CosmeticEntry[] {
  return definitions.map((def) => ({
    ...def,
    unlocked: isDefinitionUnlocked(def, level, achievements, stats),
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
