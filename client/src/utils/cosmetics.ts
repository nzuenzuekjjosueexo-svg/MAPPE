/**
 * Catalogue cosmétique — dos de cartes et décors de table.
 *
 * ─── Pourquoi ce module existe ───────────────────────────────────────────────
 * Le serveur (lot H) est la source de vérité pour ce qui est DÉBLOQUÉ (niveau
 * requis, possession, équipement). Il n'est en revanche pas la source de vérité
 * pour ce à quoi une skin RESSEMBLE : le rendu est purement client, en CSS pur,
 * sans le moindre asset externe. Ce fichier tient donc le VISUEL, indexé par
 * `id`. Si le serveur annonce un `id` inconnu (nouvelle skin déployée côté
 * serveur avant le client), tout retombe proprement sur le dos par défaut.
 *
 * ─── Comment un dos est appliqué ─────────────────────────────────────────────
 * Un dos n'est PAS une image : c'est un jeu de variables CSS `--cb-*` posées en
 * style inline, consommées par les règles `[data-card-back] …` de
 * `styles/progress.css`. Une seule source de vérité (ici), un seul jeu de règles
 * (là-bas), et surtout : les variables CSS héritent. Poser l'attribut + le style
 * sur un ancêtre (la racine du jeu) rhabille d'un coup TOUTES les cartes, y
 * compris les faces `.card__face--back` rendues par `Card.tsx`.
 *
 *   <div {...cardBackProps(equipped.cardBack)}> … la table … </div>
 *
 * Le même appel, posé sur un élément unique, sert d'aperçu autonome.
 */

import type { CSSProperties } from 'react';
import { TABLE_THEMES, type TableTheme } from '../types';

/* ========================================================================== */
/* 1. TYPES DE VUE                                                             */
/* ========================================================================== */

/** Famille d'un cosmétique. Alignée sur le vocabulaire du serveur (lot H). */
export type CosmeticKind = 'card-back' | 'table-theme';

/**
 * Une entrée de galerie, telle que la vue la manipule.
 *
 * C'est le contrat MINIMAL attendu par `CosmeticsPanel` : l'orchestrateur
 * adapte la charge utile du serveur vers cette forme (voir `mergeCatalogue`).
 */
export interface CosmeticItem {
  /** Identifiant stable, partagé avec le serveur. */
  id: string;
  /** Libellé français affiché dans la galerie. */
  label: string;
  kind: CosmeticKind;
  /** Niveau requis pour débloquer. 1 = acquis dès le départ. */
  level: number;
  /** Une ligne d'ambiance, affichée sous le libellé. */
  description?: string;
}

/** Définition visuelle d'un dos de carte. */
export interface CardBackDef extends CosmeticItem {
  kind: 'card-back';
  /** Variables CSS `--cb-*` à poser en inline (voir `cardBackStyle`). */
  vars: CardBackVars;
  /** Teinte dominante — sert aux anneaux de sélection et aux gerbes de particules. */
  accent: string;
}

/** Définition visuelle d'un décor de table. */
export interface TableThemeDef extends CosmeticItem {
  kind: 'table-theme';
  id: TableTheme;
  accent: string;
}

interface CardBackVars {
  /** Couleur de fond, sous toutes les couches. */
  color: string;
  /** Empilement `background-image`, de la couche la plus haute à la plus basse. */
  image: string;
  repeat: string;
  position: string;
  size: string;
  /** Couleur du liseré imprimé (la « tranche blanche » du dos). */
  rim: string;
}

/* ========================================================================== */
/* 2. MOTIFS — tous en SVG inline, aucune requête réseau                       */
/* ========================================================================== */

/**
 * Les motifs tuilés sont dimensionnés en POURCENTAGE, jamais en pixels : un dos
 * doit être exactement le même dessin à 26 px (badge de siège) qu'à 128 px
 * (aperçu de galerie). Un motif en px se transformerait en bouillie à 26 px.
 * Seul `classique` conserve son lattice en px : c'est le dos historique, il est
 * déjà calibré et on ne le change pas.
 */

const MEDALLION_DECO =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg fill='none' stroke='%23fbbf24' stroke-width='2.4' opacity='.92'%3E%3Cpath d='M16 76 A34 34 0 0 1 84 76'/%3E%3Cpath d='M29 76 A21 21 0 0 1 71 76'/%3E%3Cpath d='M41 76 A9 9 0 0 1 59 76'/%3E%3C/g%3E%3Cg stroke='%23fde68a' stroke-width='1.5' opacity='.8'%3E%3Cpath d='M50 74 L50 30'/%3E%3Cpath d='M50 74 L22 48'/%3E%3Cpath d='M50 74 L78 48'/%3E%3C/g%3E%3Cg stroke='%23fbbf24' stroke-width='2.6'%3E%3Cpath d='M8 82 H92'/%3E%3C/g%3E%3Cg stroke='%23fbbf24' stroke-width='1.4' opacity='.75'%3E%3Cpath d='M14 88 H86'/%3E%3C/g%3E%3C/svg%3E\")";

const MEDALLION_CHECKER =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect x='24' y='24' width='52' height='52' transform='rotate(45 50 50)' fill='%230d0716' stroke='%23fbbf24' stroke-width='2.2'/%3E%3Crect x='34' y='34' width='32' height='32' transform='rotate(45 50 50)' fill='none' stroke='%23a855f7' stroke-width='1.6' opacity='.85'/%3E%3Cpath d='M50 40 L57 50 L50 60 L43 50 Z' fill='%23fbbf24'/%3E%3C/svg%3E\")";

const TILE_WAVES =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 24'%3E%3Cg fill='none' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M0 7 Q10 -1 20 7 T40 7' stroke='%2322d3ee' opacity='.55'/%3E%3Cpath d='M0 17 Q10 9 20 17 T40 17' stroke='%23fb7185' opacity='.45'/%3E%3C/g%3E%3C/svg%3E\")";

const MEDALLION_WAVES =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='30' fill='%23041018' opacity='.72'/%3E%3Ccircle cx='50' cy='50' r='30' fill='none' stroke='%23e2f6ff' stroke-width='1.8' opacity='.7'/%3E%3Cg fill='none' stroke='%2367e8f9' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='M30 46 Q40 36 50 46 T70 46'/%3E%3Cpath d='M30 58 Q40 48 50 58 T70 58'/%3E%3C/g%3E%3C/svg%3E\")";

const TILE_STARS =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 140'%3E%3Cg fill='%23ffffff'%3E%3Ccircle cx='12' cy='18' r='1.5' opacity='.85'/%3E%3Ccircle cx='68' cy='9' r='1'/%3E%3Ccircle cx='88' cy='30' r='1.7' opacity='.75'/%3E%3Ccircle cx='31' cy='44' r='1'/%3E%3Ccircle cx='57' cy='62' r='1.4' opacity='.8'/%3E%3Ccircle cx='9' cy='73' r='1.2'/%3E%3Ccircle cx='83' cy='84' r='1'/%3E%3Ccircle cx='44' cy='97' r='1.6' opacity='.7'/%3E%3Ccircle cx='20' cy='112' r='1.1'/%3E%3Ccircle cx='73' cy='124' r='1.4' opacity='.8'/%3E%3Ccircle cx='94' cy='108' r='1'/%3E%3Ccircle cx='38' cy='131' r='1.2' opacity='.7'/%3E%3C/g%3E%3C/svg%3E\")";

const MEDALLION_CONSTELLATION =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg stroke='%2393c5fd' stroke-width='1.2' fill='none' opacity='.85'%3E%3Cpath d='M22 34 L44 22 L62 40 L54 66 L30 72 Z'/%3E%3Cpath d='M62 40 L84 30'/%3E%3Cpath d='M54 66 L76 78'/%3E%3C/g%3E%3Cg fill='%23e0f2fe'%3E%3Ccircle cx='22' cy='34' r='2.6'/%3E%3Ccircle cx='44' cy='22' r='3.4'/%3E%3Ccircle cx='62' cy='40' r='2.4'/%3E%3Ccircle cx='54' cy='66' r='3'/%3E%3Ccircle cx='30' cy='72' r='2.2'/%3E%3Ccircle cx='84' cy='30' r='2'/%3E%3Ccircle cx='76' cy='78' r='2.6'/%3E%3C/g%3E%3C/svg%3E\")";

const MEDALLION_HOLO =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg fill='none' stroke='%23ffffff' stroke-width='1.8' opacity='.8'%3E%3Cpath d='M50 14 L84 33 L84 67 L50 86 L16 67 L16 33 Z'/%3E%3C/g%3E%3Cg fill='none' stroke='%23ffffff' stroke-width='1' opacity='.5'%3E%3Cpath d='M50 28 L72 40 L72 60 L50 72 L28 60 L28 40 Z'/%3E%3Cpath d='M50 14 L50 86'/%3E%3Cpath d='M16 33 L84 67'/%3E%3Cpath d='M84 33 L16 67'/%3E%3C/g%3E%3Cpath d='M50 42 L54 50 L50 58 L46 50 Z' fill='%23ffffff' opacity='.9'/%3E%3C/svg%3E\")";

/* ========================================================================== */
/* 3. LES DOS DE CARTES                                                        */
/* ========================================================================== */

export const DEFAULT_CARD_BACK_ID = 'classique';
export const DEFAULT_TABLE_THEME_ID: TableTheme = 'felt-green';

export const CARD_BACKS: readonly CardBackDef[] = [
  {
    id: 'classique',
    kind: 'card-back',
    label: 'Classique',
    description: 'Le lattice de la maison, cyan et violet.',
    level: 1,
    accent: '#22d3ee',
    vars: {
      color: '#0d1220',
      // Recopie fidèle du dos historique de styles.css, médaillon compris :
      // le dos par défaut ne doit pas bouger d'un pixel quand on passe par ici.
      image: [
        'var(--back-medallion)',
        'repeating-linear-gradient(45deg, rgba(34, 211, 238, 0.2) 0 1.5px, transparent 1.5px 9px)',
        'repeating-linear-gradient(-45deg, rgba(168, 85, 247, 0.2) 0 1.5px, transparent 1.5px 9px)',
        'repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.05) 0 1px, transparent 1px 4.5px)',
        'radial-gradient(120% 100% at 50% 50%, rgba(88, 28, 135, 0.55) 0%, rgba(12, 17, 32, 0.96) 72%)',
        'linear-gradient(160deg, #141a2e 0%, #090d18 100%)',
      ].join(', '),
      repeat: 'no-repeat, repeat, repeat, repeat, no-repeat, no-repeat',
      position: 'center, 0 0, 0 0, 0 0, center, center',
      size: '52% 52%, auto, auto, auto, cover, cover',
      rim: '#f4f6fa',
    },
  },
  {
    id: 'damier',
    kind: 'card-back',
    label: 'Damier',
    description: 'Carreaux violets et médaillon d’or.',
    level: 3,
    accent: '#a855f7',
    vars: {
      color: '#120b1e',
      image: [
        MEDALLION_CHECKER,
        // Damier : un quart de tour conique répété donne deux cases pleines
        // et deux cases vides par tuile. Tuile en %, donc 6 colonnes toujours.
        'conic-gradient(from 0deg at 50% 50%, rgba(168, 85, 247, 0.38) 0 25%, rgba(0, 0, 0, 0) 0 50%, rgba(168, 85, 247, 0.38) 0 75%, rgba(0, 0, 0, 0) 0)',
        'repeating-linear-gradient(0deg, rgba(251, 191, 36, 0.1) 0 1px, transparent 1px 11.93%)',
        'repeating-linear-gradient(90deg, rgba(251, 191, 36, 0.1) 0 1px, transparent 1px 16.667%)',
        'radial-gradient(115% 95% at 50% 45%, rgba(88, 28, 135, 0.6) 0%, rgba(9, 5, 18, 0.95) 74%)',
        'linear-gradient(165deg, #1d1130 0%, #0a0513 100%)',
      ].join(', '),
      repeat: 'no-repeat, repeat, repeat, repeat, no-repeat, no-repeat',
      position: 'center, 0 0, 0 0, 0 0, center, center',
      size: '48% 48%, 16.667% 11.93%, 100% 100%, 100% 100%, cover, cover',
      rim: '#f4f6fa',
    },
  },
  {
    id: 'deco',
    kind: 'card-back',
    label: 'Art déco',
    description: 'Soleil levant, laque verte et filets d’or.',
    level: 6,
    accent: '#fbbf24',
    vars: {
      color: '#08160f',
      image: [
        MEDALLION_DECO,
        // Éventail de rayons : la répétition conique reste nette à toute taille.
        'repeating-conic-gradient(from 0deg at 50% 62%, rgba(251, 191, 36, 0.14) 0deg 5deg, rgba(0, 0, 0, 0) 5deg 15deg)',
        'radial-gradient(70% 55% at 50% 62%, rgba(251, 191, 36, 0.16) 0%, rgba(0, 0, 0, 0) 70%)',
        'radial-gradient(120% 100% at 50% 40%, rgba(6, 44, 30, 0.4) 0%, rgba(3, 12, 8, 0.96) 76%)',
        'linear-gradient(160deg, #10281c 0%, #040d08 100%)',
      ].join(', '),
      repeat: 'no-repeat, no-repeat, no-repeat, no-repeat, no-repeat',
      position: 'center, center, center, center, center',
      size: '62% 62%, cover, cover, cover, cover',
      rim: '#fde68a',
    },
  },
  {
    id: 'vagues',
    kind: 'card-back',
    label: 'Vagues',
    description: 'Houle turquoise, écume rose.',
    level: 10,
    accent: '#67e8f9',
    vars: {
      color: '#04121a',
      image: [
        MEDALLION_WAVES,
        TILE_WAVES,
        'radial-gradient(120% 95% at 50% 30%, rgba(8, 74, 100, 0.55) 0%, rgba(2, 10, 16, 0.94) 74%)',
        'linear-gradient(165deg, #08283a 0%, #030c14 100%)',
      ].join(', '),
      repeat: 'no-repeat, repeat, no-repeat, no-repeat',
      position: 'center, 0 0, center, center',
      size: '54% 54%, 50% 21.5%, cover, cover',
      rim: '#eefaff',
    },
  },
  {
    id: 'constellation',
    kind: 'card-back',
    label: 'Constellation',
    description: 'Ciel d’encre et figure d’étoiles.',
    level: 15,
    accent: '#93c5fd',
    vars: {
      color: '#05081a',
      image: [
        MEDALLION_CONSTELLATION,
        TILE_STARS,
        'radial-gradient(90% 60% at 22% 12%, rgba(59, 130, 246, 0.28) 0%, rgba(0, 0, 0, 0) 62%)',
        'radial-gradient(80% 55% at 82% 88%, rgba(168, 85, 247, 0.24) 0%, rgba(0, 0, 0, 0) 60%)',
        'linear-gradient(170deg, #101740 0%, #03040f 100%)',
      ].join(', '),
      repeat: 'no-repeat, repeat, no-repeat, no-repeat, no-repeat',
      position: 'center, 0 0, center, center, center',
      size: '64% 64%, 100% 100%, cover, cover, cover',
      rim: '#e2e8f0',
    },
  },
  {
    id: 'holographique',
    kind: 'card-back',
    label: 'Holographique',
    description: 'Prisme irisé, réservé aux vétérans.',
    level: 22,
    accent: '#f0abfc',
    vars: {
      color: '#0a0a12',
      image: [
        MEDALLION_HOLO,
        // Stries de diffraction : fines, en %, elles « glissent » sur l'iris.
        'repeating-linear-gradient(112deg, rgba(255, 255, 255, 0.16) 0 1.2%, rgba(255, 255, 255, 0) 1.2% 3.4%)',
        'conic-gradient(from 205deg at 42% 38%, rgba(34, 211, 238, 0.55), rgba(168, 85, 247, 0.55), rgba(251, 113, 133, 0.5), rgba(251, 191, 36, 0.45), rgba(163, 230, 53, 0.45), rgba(34, 211, 238, 0.55))',
        'radial-gradient(120% 100% at 50% 50%, rgba(0, 0, 0, 0) 34%, rgba(4, 4, 10, 0.86) 86%)',
        'linear-gradient(160deg, #1a1830 0%, #06060d 100%)',
      ].join(', '),
      repeat: 'no-repeat, repeat, no-repeat, no-repeat, no-repeat',
      position: 'center, 0 0, center, center, center',
      size: '58% 58%, 100% 100%, cover, cover, cover',
      rim: '#f8fafc',
    },
  },
];

/* ========================================================================== */
/* 4. LES DÉCORS DE TABLE                                                      */
/* ========================================================================== */

/**
 * Les identifiants sont ceux de `types.ts` (`TableTheme`) : le feutre est déjà
 * habillé par `[data-table-theme=…]` dans `styles.css`. On ne redéfinit donc
 * AUCUNE couleur ici — juste le méta (libellé, niveau requis). L'aperçu de la
 * galerie repose sur les mêmes variables `--felt-*` : il ne peut pas diverger
 * de la vraie table.
 */
export const TABLE_THEME_COSMETICS: readonly TableThemeDef[] = [
  {
    id: 'felt-green',
    kind: 'table-theme',
    label: 'Feutre vert',
    description: 'Le tapis de tournoi. Sobre, inusable.',
    level: 1,
    accent: '#2a7a52',
  },
  {
    id: 'felt-burgundy',
    kind: 'table-theme',
    label: 'Feutre bordeaux',
    description: 'Velours de cercle privé.',
    level: 4,
    accent: '#7e2036',
  },
  {
    id: 'wood',
    kind: 'table-theme',
    label: 'Bois ciré',
    description: 'Chêne verni, veines chaudes.',
    level: 8,
    accent: '#a9713c',
  },
  {
    id: 'midnight',
    kind: 'table-theme',
    label: 'Minuit',
    description: 'Bleu profond et halo cyan.',
    level: 12,
    accent: '#243a63',
  },
];

/** Le catalogue complet, dos puis décors — l'ordre d'affichage de la galerie. */
export const ALL_COSMETICS: readonly CosmeticItem[] = [...CARD_BACKS, ...TABLE_THEME_COSMETICS];

/* ========================================================================== */
/* 5. RÉSOLUTION ET STYLES                                                     */
/* ========================================================================== */

const CARD_BACK_BY_ID = new Map<string, CardBackDef>(CARD_BACKS.map((b) => [b.id, b]));
const TABLE_THEME_BY_ID = new Map<string, TableThemeDef>(
  TABLE_THEME_COSMETICS.map((t) => [t.id, t]),
);

/** Le dos par défaut, toujours défini : c'est le filet de sécurité du module. */
export function defaultCardBack(): CardBackDef {
  return CARD_BACK_BY_ID.get(DEFAULT_CARD_BACK_ID) ?? CARD_BACKS[0];
}

/** Résout un identifiant de dos ; un `id` inconnu ou vide retombe sur le défaut. */
export function resolveCardBack(id?: string | null): CardBackDef {
  if (!id) return defaultCardBack();
  return CARD_BACK_BY_ID.get(id) ?? defaultCardBack();
}

/** Idem pour les décors : un `id` inconnu retombe sur le feutre vert. */
export function resolveTableTheme(id?: string | null): TableThemeDef {
  if (!id) return TABLE_THEME_BY_ID.get(DEFAULT_TABLE_THEME_ID) ?? TABLE_THEME_COSMETICS[0];
  return (
    TABLE_THEME_BY_ID.get(id) ??
    TABLE_THEME_BY_ID.get(DEFAULT_TABLE_THEME_ID) ??
    TABLE_THEME_COSMETICS[0]
  );
}

/** `true` si `id` désigne un décor de table connu de `styles.css`. */
export function isKnownTableTheme(id?: string | null): id is TableTheme {
  return typeof id === 'string' && (TABLE_THEMES as readonly string[]).includes(id);
}

/**
 * Style d'un dos de carte à partir de son `id`.
 *
 * Renvoie les variables `--cb-*` consommées par `styles/progress.css`. À poser
 * sur l'élément qui porte `data-card-back` (l'attribut sert de garde : sans
 * lui, les règles ne s'activent pas et le dos historique reste en place).
 */
export function cardBackStyle(id?: string | null): CSSProperties {
  const { vars } = resolveCardBack(id);
  return {
    '--cb-color': vars.color,
    '--cb-image': vars.image,
    '--cb-repeat': vars.repeat,
    '--cb-position': vars.position,
    '--cb-size': vars.size,
    '--cb-rim': vars.rim,
  } as CSSProperties;
}

/**
 * Attribut + style prêts à étaler sur un élément :
 *
 *   <div {...cardBackProps(id)} className="game-root">…</div>
 *
 * Les variables héritant, TOUTES les cartes descendantes changent de dos.
 */
export function cardBackProps(id?: string | null): {
  'data-card-back': string;
  style: CSSProperties;
} {
  const def = resolveCardBack(id);
  return { 'data-card-back': def.id, style: cardBackStyle(def.id) };
}

/**
 * Attribut de décor prêt à étaler. Un `id` inconnu retombe sur `felt-green`,
 * donc la table n'est jamais transparente ni dépouillée.
 */
export function tableThemeProps(id?: string | null): { 'data-table-theme': TableTheme } {
  return { 'data-table-theme': resolveTableTheme(id).id };
}

/**
 * Fusionne le catalogue serveur avec le catalogue visuel local.
 *
 * L'orchestrateur passe la liste des `id` (et niveaux) annoncés par le lot H ;
 * on renvoie des `CosmeticItem` complets, en gardant le niveau du serveur quand
 * il est fourni. Les `id` inconnus du client sont ignorés — mieux vaut une
 * entrée manquante qu'une vignette vide dans la galerie.
 */
export function mergeCatalogue(
  serverItems: ReadonlyArray<{ id: string; level?: number; label?: string }>,
): CosmeticItem[] {
  const out: CosmeticItem[] = [];
  for (const s of serverItems) {
    const local =
      CARD_BACK_BY_ID.get(s.id) ?? (TABLE_THEME_BY_ID.get(s.id) as CosmeticItem | undefined);
    if (!local) continue;
    out.push({
      ...local,
      label: s.label ?? local.label,
      level: typeof s.level === 'number' ? s.level : local.level,
    });
  }
  return out;
}
