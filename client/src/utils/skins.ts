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
  'carnet-kraft',
  'bauhaus',
  'pop-comics',
  'art-deco',
  'vitrail',
  'constellations',
  'abysses',
  'magma',
  'neon-arcade',
  'noir-victorien',
  'pharaon',
  'crayon',
  'trame-pop',
  'tropical',
  'graffiti',
  'origami',
  'textile',
  'cassette',
  'marbre-deco',
  'gemmes',
  'jardin-lumineux',
  'aurore-boreale',
  'cosmos-dore',
  'phoenix-imperial',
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
  /** Palier de rareté (1 = Classique, 2 = Mythique, 3 = Légendaire). */
  tier?: 1 | 2 | 3;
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
    id: 'carnet-kraft',
    faceTone: 'light',
    cardBg: '#eadbc2',
    label: 'Carnet Kraft',
    description: 'Papier ligné kraft, crayon rouge et coutures d’encre.',
    accent: '#c2410c',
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
    id: 'bauhaus',
    faceTone: 'light',
    cardBg: '#f4efe6',
    label: 'Bauhaus',
    description: 'Crème chaud, aplats géométriques et couleurs primaires.',
    accent: '#dc2626',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'pop-comics',
    faceTone: 'light',
    cardBg: '#fbf7ef',
    label: 'Pop Comics',
    description: 'Trame BD halftone, contours encrés et jaune éclatant.',
    accent: '#e11d48',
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
    id: 'art-deco',
    faceTone: 'dark',
    cardBg: '#0c0e14',
    ink: { red: '#dc2626', black: '#e5c158' },
    label: 'Art Déco',
    description: 'Obsidienne sombre, chevrons dorés et symétrie 1925.',
    accent: '#d4af37',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'vitrail',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#2b1020',
    ink: { red: '#fb7185', black: '#93c5fd' },
    label: 'Vitrail',
    description: 'Mosaïque cathédrale rubis, saphir et plomb doré.',
    accent: '#f59e0b',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'steampunk',
    tier: 2,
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
    id: 'constellations',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#110d24',
    ink: { red: '#fb7185', black: '#c7d2fe' },
    label: 'Constellations',
    description: 'Voûte indigo nocturne, astres d’argent et tracés célestes.',
    accent: '#a5b4fc',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'abysses',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#090e1c',
    ink: { red: '#f472b6', black: '#67e8f9' },
    label: 'Abysses',
    description: 'Bleu abyssal et filaments bioluminescents cyan-magenta.',
    accent: '#38bdf8',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'emeraude-royale',
    tier: 2,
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
    id: 'magma',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#161111',
    ink: { red: '#f97316', black: '#fca5a5' },
    label: 'Magma',
    description: 'Basalte volcanique riveté et fissures de lave en fusion.',
    accent: '#f97316',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'neon-arcade',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#140712',
    ink: { red: '#fb7185', black: '#38bdf8' },
    label: 'Néon Arcade',
    description: 'Borne synthwave noire, double cadre rose néon et cyan.',
    accent: '#fb7185',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'neon-cyberpunk',
    tier: 3,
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
  {
    id: 'noir-victorien',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#181310',
    ink: { red: '#b91c1c', black: '#d6b676' },
    label: 'Noir Victorien',
    description: 'Velours sépia, arabesques d’or ancien et damas carmin.',
    accent: '#c8a055',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'pharaon',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#6c1814',
    ink: { red: '#f87171', black: '#fde047' },
    label: 'Pharaon',
    description: 'Grès pourpre du désert, hiéroglyphes et or solaire.',
    accent: '#e0b660',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'crayon',
    tier: 1,
    faceTone: 'light',
    cardBg: '#c9a982',
    label: 'Crayonné',
    description: 'Papier kraft dessiné au crayon rouge et hachures à la main.',
    accent: '#dc2626',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'trame-pop',
    tier: 1,
    faceTone: 'light',
    cardBg: '#fbf8f1',
    label: 'Trame Pop',
    description: 'Papier crème, contours encrés et trame halftone magenta-cyan.',
    accent: '#f43f5e',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'tropical',
    tier: 1,
    faceTone: 'light',
    cardBg: '#fcf7ea',
    label: 'Tropical',
    description: 'Ivoire ensoleillé, frises polynésiennes corail et turquoise.',
    accent: '#ec4899',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'graffiti',
    tier: 1,
    faceTone: 'light',
    cardBg: '#f4f0e8',
    label: 'Graffiti',
    description: 'Mur urbain clair, éclaboussures d’aérosol et coulures street art.',
    accent: '#e11d48',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'origami',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#8c1522',
    ink: { red: '#fda4af', black: '#cbd5e1' },
    label: 'Origami',
    description: 'Papier washi carmin plié en facettes et coins rabattus.',
    accent: '#fb7185',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'textile',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#5e1419',
    ink: { red: '#fda4af', black: '#93c5fd' },
    label: 'Textile',
    description: 'Drap tissé grenat et coutures brodées au point de croix.',
    accent: '#f43f5e',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'cassette',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#1c0814',
    ink: { red: '#fb7185', black: '#38bdf8' },
    label: 'Cassette',
    description: 'Boîtier audio rétro 80s, bobines et ondes néon rose-cyan.',
    accent: '#f43f5e',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'marbre-deco',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#3e0e18',
    ink: { red: '#fda4af', black: '#fcd34d' },
    label: 'Marbre Déco',
    description: 'Marbre pourpre veiné, filets or rose et éventails 1925.',
    accent: '#e2a39b',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'gemmes',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#270917',
    ink: { red: '#fb7185', black: '#38bdf8' },
    label: 'Gemmes',
    description: 'Cristaux facettés rubis et saphir sur prisme joaillier.',
    accent: '#38bdf8',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'jardin-lumineux',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#0d1413',
    ink: { red: '#fb7185', black: '#5eead4' },
    label: 'Jardin Lumineux',
    description: 'Nuit botanique obsidienne, fleurs luminescentes et or fin.',
    accent: '#2dd4bf',
    ext: 'svg',
    facesExt: 'png',
    placeholder: false,
    faces: true,
  },
  {
    id: 'aurore-boreale',
    tier: 1,
    faceTone: 'dark',
    cardBg: '#071b24',
    ink: { red: '#fb7185', black: '#5eead4' },
    label: 'Aurore Boréale',
    description: 'Voiles polaires émeraude et cyan scintillants.',
    accent: '#2dd4bf',
    ext: null,
    facesExt: null,
    placeholder: false,
    faces: false,
  },
  {
    id: 'cosmos-dore',
    tier: 2,
    faceTone: 'dark',
    cardBg: '#0f102b',
    ink: { red: '#fb7185', black: '#fde68a' },
    label: 'Cosmos Doré',
    description: 'Nébuleuse indigo traversée d’orbites solaires.',
    accent: '#fbbf24',
    ext: null,
    facesExt: null,
    placeholder: false,
    faces: false,
  },
  {
    id: 'phoenix-imperial',
    tier: 3,
    faceTone: 'dark',
    cardBg: '#23090a',
    ink: { red: '#fb923c', black: '#fde047' },
    label: 'Phénix Impérial',
    description: 'Plumes d’or ardent et braises impériales.',
    accent: '#f97316',
    ext: null,
    facesExt: null,
    placeholder: false,
    faces: false,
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
  if (skin.id === 'aucun') return {};
  const vars: Record<string, string> = {
    '--skin-accent': skin.accent,
  };
  if (skin.ext) {
    const faceSample = cardFaceUrl(skin.id, 'heart-7');
    vars['--skin-card-back'] = `url("${skinAssetUrl(skin.id, 'back')}")`;
    vars['--skin-table'] = `url("${skinAssetUrl(skin.id, 'table')}")`;
    if (faceSample) {
      vars['--skin-sample-face'] = `url("${faceSample}")`;
    }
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
  'data-skin-tier'?: '1' | '2' | '3';
  style: CSSProperties;
} {
  const skin = resolveSkin(id);
  if (skin.id === 'aucun') {
    return { 'data-skin': skin.id, style: {} };
  }
  const tier = String(skin.tier ?? 1) as '1' | '2' | '3';
  return {
    'data-skin': skin.id,
    'data-skin-tone': skin.faceTone,
    'data-skin-tier': tier,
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
