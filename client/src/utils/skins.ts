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
 * Chaque skin fournit 30 fichiers dans `client/public/skins/<id>/` :
 *
 *   faces/<couleur>-<rang>.png     28 faces illustrées, une par carte du paquet
 *   back.svg                       le dos, commun à toutes
 *   table.svg                      la surface du plateau
 *
 * Le nom d'une face est EXACTEMENT l'identifiant serveur de la carte
 * (`cardId()` renvoie `${suit}-${rank}`, ex. `heart-7`).
 */

import { createContext, type CSSProperties } from 'react';
import { RANKS, SUITS } from '../types';

/** Miroir exact de `SKINS` dans `server/src/types/game.ts`. */
export const SKIN_IDS = [
  'aucun',
  'minimaliste',
  'royal',
  'ukiyo-e',
  'steampunk',
  'emeraude-royale',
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
  /** Extension des fichiers communs (`back` / `table`). `null` = sans asset (`aucun`). */
  ext: 'svg' | 'png' | null;
  /** Extension des 28 faces dans `faces/`. Par défaut identique à `ext`. */
  facesExt?: 'svg' | 'png' | null;
  /** Couleur de fond sous la face illustrée pour éviter tout halo sur les bords. */
  cardBg?: string;
  /** `true` uniquement pour d'éventuels visuels provisoires masqués de la galerie. */
  placeholder: boolean;
  /** Le skin fournit-il les 28 faces individuelles ? */
  faces: boolean;
  /** Clarté de la FACE de carte. */
  faceTone: 'light' | 'dark';
  /** Encre des enseignes de repli quand `faceTone === 'dark'`. */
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
    facesExt: null,
    placeholder: false,
    faces: false,
  },
  {
    id: 'minimaliste',
    faceTone: 'light',
    cardBg: '#ffffff',
    label: 'Minimaliste',
    description: 'Blanc pur, tracé géométrique épuré et angles nets.',
    accent: '#dc2626',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'royal',
    faceTone: 'light',
    cardBg: '#f6eedf',
    label: 'Royal',
    description: 'Ivoire ancien, dorures et enluminures classiques.',
    accent: '#cfa446',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'ukiyo-e',
    faceTone: 'light',
    cardBg: '#f4eddc',
    label: 'Estampe Ukiyo-e',
    description: 'Papier de riz, vagues japonaises et rouge vermillon.',
    accent: '#c83728',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'steampunk',
    faceTone: 'light',
    cardBg: '#dfd0b3',
    label: 'Steampunk',
    description: 'Parchemin vieilli, engrenages et laiton ciselé.',
    accent: '#c89a4e',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'emeraude-royale',
    faceTone: 'dark',
    cardBg: '#0b2e1f',
    ink: { red: '#fb7185', black: '#e2e8f0' },
    label: 'Émeraude Royale',
    description: 'Vert impérial profond, filigrane argent et rubis.',
    accent: '#34d399',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'neon-cyberpunk',
    faceTone: 'dark',
    cardBg: '#080716',
    ink: { red: '#f472b6', black: '#22d3ee' },
    label: 'Néon Cyberpunk',
    description: 'Circuits nocturnes, néon cyan et magenta.',
    accent: '#f0abfc',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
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
  const faceExt = skin.facesExt ?? skin.ext;
  if (!faceExt || !skin.faces || !cardId) return null;
  return `/skins/${skin.id}/faces/${cardId}.${faceExt}`;
}

export const SkinContext = createContext<SkinId>(DEFAULT_SKIN_ID);

/** Variables CSS d'un skin, à poser en style inline. */
export function skinStyle(id?: string | null): CSSProperties {
  const skin = resolveSkin(id);
  if (!skin.ext) return {};
  const faceSample = cardFaceUrl(skin.id, 'heart-7');
  const vars: Record<string, string> = {
    '--skin-card-back': `url("${skinAssetUrl(skin.id, 'back')}")`,
    '--skin-table': `url("${skinAssetUrl(skin.id, 'table')}")`,
    '--skin-accent': skin.accent,
  };
  if (faceSample) {
    vars['--skin-sample-face'] = `url("${faceSample}")`;
  }

  if (skin.cardBg) {
    vars['--skin-card-bg'] = skin.cardBg;
  }

  if (skin.faceTone === 'dark' && skin.ink) {
    vars['--pip-red'] = skin.ink.red;
    vars['--pip-black'] = skin.ink.black;
  }

  return vars as CSSProperties;
}

/** Attribut + style prêts à étaler sur un élément. */
export function skinProps(id?: string | null): {
  'data-skin': SkinId;
  'data-skin-tone'?: 'light' | 'dark';
  style: CSSProperties;
} {
  const skin = resolveSkin(id);
  if (skin.id === 'aucun') {
    return { 'data-skin': skin.id, style: {} };
  }
  return {
    'data-skin': skin.id,
    'data-skin-tone': skin.faceTone,
    style: skinStyle(skin.id),
  };
}

/** Précharge dos, plateau et faces d'un skin à la sélection. */
export function preloadSkin(id?: string | null): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const skin = resolveSkin(id);
  if (!skin.ext) return;
  const urls: string[] = [];
  for (const role of ['table', 'back'] as const) {
    const url = skinAssetUrl(skin.id, role);
    if (url) urls.push(url);
  }
  if (skin.faces) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const face = cardFaceUrl(skin.id, `${suit}-${rank}`);
        if (face) urls.push(face);
      }
    }
  }
  for (const url of urls) {
    const img = new Image();
    img.src = url;
    if (typeof img.decode === 'function') {
      void img.decode().catch(() => {});
    }
  }
}
