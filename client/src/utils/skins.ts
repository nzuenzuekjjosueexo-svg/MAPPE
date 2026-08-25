/**
 * Skins — habillage complet par ASSETS (plateau + dos et face des cartes).
 *
 * ─── Comment ça se combine avec `cosmetics.ts` ───────────────────────────────
 * `cosmetics.ts` dessine les dos et les décors EN CSS PUR, sans aucun fichier.
 * Un skin, lui, part d'images fournies par le client. Les deux cohabitent :
 *
 *   skin === 'aucun'  →  rien n'est posé, le rendu CSS d'origine s'applique.
 *   skin !== 'aucun'  →  trois variables `--skin-*` pointent vers les fichiers,
 *                        et `styles/skins.css` les fait gagner sur le CSS.
 *
 * Un skin ne SUPPRIME donc jamais le rendu de base : il le recouvre. Retirer le
 * skin suffit à tout retrouver, et un fichier manquant dégrade proprement vers
 * la couche CSS au lieu de laisser une carte vide.
 *
 * ─── Une image PAR CARTE ─────────────────────────────────────────────────────
 * Un skin fournit 30 fichiers dans `client/public/skins/<id>/` :
 *
 *   faces/<couleur>-<rang>.<ext>   28 faces, une par carte du paquet
 *   back.<ext>                     le dos, commun à toutes
 *   table.<ext>                    la surface du plateau
 *
 * Le nom d'une face est EXACTEMENT l'identifiant serveur de la carte
 * (`cardId()` renvoie `${suit}-${rank}`, ex. `heart-7`). Aucune table de
 * correspondance à maintenir : renommer une carte côté serveur renommerait
 * mécaniquement son fichier.
 *
 * ─── Substituer les vrais assets ─────────────────────────────────────────────
 *   1. déposer les fichiers sous les mêmes noms ;
 *   2. si ce sont des PNG, changer `ext` ci-dessous ;
 *   3. passer `placeholder: false`.
 * AUCUNE autre ligne de code n'est à toucher — ni ici, ni dans les composants.
 * Voir `client/public/skins/README.md` pour les contraintes de cadrage.
 */

import { createContext, type CSSProperties } from 'react';

/** Miroir exact de `SKINS` dans `server/src/types/game.ts`. */
export const SKIN_IDS = [
  'aucun',
  'blueprint',
  'classique',
  'losange',
  'digital',
  'neon-cyberpunk',
] as const;
export type SkinId = (typeof SKIN_IDS)[number];

export const DEFAULT_SKIN_ID: SkinId = 'aucun';

/** Images COMMUNES d'un skin (les faces, elles, sont indexées par carte). */
export type SkinAssetRole = 'back' | 'table';

export interface SkinDef {
  id: SkinId;
  label: string;
  description: string;
  /** Teinte dominante : anneaux de sélection, bordures d'aperçu. */
  accent: string;
  /**
   * Extension des fichiers de ce skin. `null` = skin sans asset (`aucun`).
   * Passer à `'png'` quand les visuels définitifs arrivent en PNG.
   */
  ext: 'svg' | 'png' | null;
  /**
   * `true` tant que les fichiers sont les placeholders générés. Sert au bandeau
   * d'avertissement de la galerie — et à rien d'autre : le chargement est
   * identique dans les deux cas.
   */
  placeholder: boolean;
  /**
   * Le skin fournit-il les 28 faces individuelles ?
   *
   * `false` laisse les enseignes dessinées en SVG par `Card.tsx` — c'est le
   * repli, et c'est aussi ce qui se passe si un fichier manque : la carte reste
   * lisible au lieu d'apparaître vide.
   */
  faces: boolean;
  /**
   * Clarté de la FACE de carte.
   *
   * Décisif : `Card.tsx` dessine les enseignes et les index PAR-DESSUS l'asset,
   * en encre rouge/noir calibrée pour du papier blanc. Sur une face sombre
   * (Digital, Cyberpunk) cette encre serait illisible — d'où la bascule.
   */
  faceTone: 'light' | 'dark';
  /**
   * Encre des enseignes quand `faceTone === 'dark'`. Ignoré sinon : une face
   * claire garde le rouge et le noir d'origine, déjà contrastés.
   */
  ink?: { red: string; black: string };
}

export const SKINS: readonly SkinDef[] = [
  {
    id: 'aucun',
    faceTone: 'light',
    label: 'Sans skin',
    description: 'Le rendu d’origine, dessiné en CSS.',
    accent: '#22d3ee',
    ext: null,
    placeholder: false,
    faces: false,
  },
  {
    id: 'blueprint',
    faceTone: 'light',
    label: 'Blueprint',
    description: 'Grille de construction, tracé d’architecte.',
    accent: '#5b7a99',
    ext: 'svg',
    placeholder: true,
    faces: true,
  },
  {
    id: 'classique',
    faceTone: 'light',
    label: 'Classique',
    description: 'Rouge et noir, serif, papier de jeu.',
    accent: '#c1121f',
    ext: 'svg',
    placeholder: true,
    faces: true,
  },
  {
    id: 'losange',
    faceTone: 'light',
    label: 'Losange',
    description: 'Blanc épuré, carreaux rouges en motif.',
    accent: '#e02020',
    ext: 'svg',
    placeholder: true,
    faces: true,
  },
  {
    id: 'digital',
    faceTone: 'dark',
    ink: { red: '#fb7185', black: '#22d3ee' },
    label: 'Digital',
    description: 'Afficheur 7 segments, néon sur fond noir.',
    accent: '#22d3ee',
    ext: 'svg',
    placeholder: true,
    faces: true,
  },
  {
    id: 'neon-cyberpunk',
    faceTone: 'dark',
    ink: { red: '#f0abfc', black: '#67e8f9' },
    label: 'Néon Cyberpunk',
    description: 'Grille synthwave en perspective, bleu et magenta.',
    accent: '#f0abfc',
    ext: 'svg',
    placeholder: true,
    faces: true,
  },
];

const BY_ID = new Map<string, SkinDef>(SKINS.map((s) => [s.id, s]));

/** Résout un identifiant ; un `id` inconnu retombe sur « sans skin ». */
export function resolveSkin(id?: string | null): SkinDef {
  if (!id) return BY_ID.get(DEFAULT_SKIN_ID)!;
  return BY_ID.get(id) ?? BY_ID.get(DEFAULT_SKIN_ID)!;
}

/** URL locale d'un asset commun (dos, plateau), ou `null` pour un skin sans asset. */
export function skinAssetUrl(id: string | null | undefined, role: SkinAssetRole): string | null {
  const skin = resolveSkin(id);
  if (!skin.ext) return null;
  return `/skins/${skin.id}/${role}.${skin.ext}`;
}

/**
 * URL de la face d'UNE carte donnée, ou `null` si le skin n'habille pas les
 * faces. `cardId` est l'identifiant serveur (`heart-7`, `club-3`…), qui sert
 * directement de nom de fichier.
 */
export function cardFaceUrl(id: string | null | undefined, cardId: string): string | null {
  const skin = resolveSkin(id);
  if (!skin.ext || !skin.faces || !cardId) return null;
  return `/skins/${skin.id}/faces/${cardId}.${skin.ext}`;
}

/**
 * Contexte du skin ÉQUIPÉ.
 *
 * Pourquoi un contexte plutôt qu'une prop : `Card` est rendue depuis une
 * douzaine d'endroits (éventail, pli, aperçus, animations). Faire descendre le
 * skin en prop imposerait de modifier chacun d'eux et de le maintenir à chaque
 * nouvel appel. Le contexte laisse `Card` se servir elle-même, sans toucher à
 * aucun appelant.
 */
export const SkinContext = createContext<SkinId>(DEFAULT_SKIN_ID);

/**
 * Variables CSS d'un skin, à poser en style inline.
 *
 * Les variables HÉRITENT : posées sur la racine du jeu, elles rhabillent d'un
 * coup toutes les cartes et le plateau. Posées sur une seule vignette, elles
 * servent d'aperçu autonome dans la galerie — impossible que l'aperçu diverge
 * du rendu réel, c'est le même mécanisme.
 */
export function skinStyle(id?: string | null): CSSProperties {
  const skin = resolveSkin(id);
  if (!skin.ext) return {};
  const vars: Record<string, string> = {
    '--skin-card-back': `url("${skinAssetUrl(skin.id, 'back')}")`,
    '--skin-table': `url("${skinAssetUrl(skin.id, 'table')}")`,
    '--skin-accent': skin.accent,
  };

  // Face sombre : on RÉÉCRIT l'encre des enseignes. `--pip-red` / `--pip-black`
  // sont hérités depuis la racine du document ; les redéfinir ici suffit à
  // reteinter toutes les cartes descendantes, sans une ligne de CSS en plus.
  if (skin.faceTone === 'dark' && skin.ink) {
    vars['--pip-red'] = skin.ink.red;
    vars['--pip-black'] = skin.ink.black;
  }

  return vars as CSSProperties;
}

/**
 * Attribut + style prêts à étaler sur un élément :
 *
 *   <div {...skinProps(mySkin)} className="game-root">…</div>
 *
 * `data-skin` sert de GARDE dans `styles/skins.css` : sans lui, aucune règle de
 * skin ne s'active et le rendu CSS historique reste intact.
 */
export function skinProps(id?: string | null): {
  'data-skin': SkinId;
  style: CSSProperties;
} {
  const skin = resolveSkin(id);
  return { 'data-skin': skin.id, style: skinStyle(skin.id) };
}

/**
 * Précharge les images d'un skin.
 *
 * Sans cela, équiper un skin fait apparaître les cartes non habillées pendant
 * une frame — très visible au milieu d'une distribution. Appelé à la sélection
 * dans la galerie. Sans effet côté serveur ou en rendu non-DOM.
 */
export function preloadSkin(id?: string | null): void {
  if (typeof window === 'undefined') return;
  const skin = resolveSkin(id);
  if (!skin.ext) return;
  // Dos et plateau seulement : ils sont visibles en permanence. Précharger les
  // 28 faces saturerait la connexion d'un téléphone pour des cartes que le
  // joueur ne verra peut-être jamais de la partie.
  for (const role of ['back', 'table'] as const) {
    const url = skinAssetUrl(skin.id, role);
    if (url) new Image().src = url;
  }
}
