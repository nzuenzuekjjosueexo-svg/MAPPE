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
 * ─── Substituer les vrais assets ─────────────────────────────────────────────
 * Les fichiers vivent dans `client/public/skins/<id>/` et sont servis en local
 * (`/skins/<id>/card-back.svg`). Pour livrer les visuels définitifs :
 *   1. déposer les fichiers sous le même nom de base ;
 *   2. si ce sont des PNG, changer `ext` ci-dessous ;
 *   3. passer `placeholder: false`.
 * AUCUNE autre ligne de code n'est à toucher — ni ici, ni dans les composants.
 * Voir `client/public/skins/README.md` pour les contraintes de cadrage.
 */

import type { CSSProperties } from 'react';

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

/** Les trois rôles d'image d'un skin. Le nom de base est figé, l'extension non. */
export type SkinAssetRole = 'card-back' | 'card-face' | 'table';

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
  },
  {
    id: 'blueprint',
    faceTone: 'light',
    label: 'Blueprint',
    description: 'Grille de construction, tracé d’architecte.',
    accent: '#5b7a99',
    ext: 'svg',
    placeholder: true,
  },
  {
    id: 'classique',
    faceTone: 'light',
    label: 'Classique',
    description: 'Rouge et noir, serif, papier de jeu.',
    accent: '#c1121f',
    ext: 'svg',
    placeholder: true,
  },
  {
    id: 'losange',
    faceTone: 'light',
    label: 'Losange',
    description: 'Blanc épuré, carreaux rouges en motif.',
    accent: '#e02020',
    ext: 'svg',
    placeholder: true,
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
  },
];

const BY_ID = new Map<string, SkinDef>(SKINS.map((s) => [s.id, s]));

/** Résout un identifiant ; un `id` inconnu retombe sur « sans skin ». */
export function resolveSkin(id?: string | null): SkinDef {
  if (!id) return BY_ID.get(DEFAULT_SKIN_ID)!;
  return BY_ID.get(id) ?? BY_ID.get(DEFAULT_SKIN_ID)!;
}

/** URL locale d'un asset de skin, ou `null` pour un skin sans asset. */
export function skinAssetUrl(id: string | null | undefined, role: SkinAssetRole): string | null {
  const skin = resolveSkin(id);
  if (!skin.ext) return null;
  return `/skins/${skin.id}/${role}.${skin.ext}`;
}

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
    '--skin-card-back': `url("${skinAssetUrl(skin.id, 'card-back')}")`,
    '--skin-card-face': `url("${skinAssetUrl(skin.id, 'card-face')}")`,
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
  for (const role of ['card-back', 'card-face', 'table'] as const) {
    const url = skinAssetUrl(skin.id, role);
    if (url) new Image().src = url;
  }
}
