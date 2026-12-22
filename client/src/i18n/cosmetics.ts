import type { Locale } from '../prefs/prefs';
import type { CosmeticAltUnlockView, CosmeticKind } from '../types';

interface CosmeticTextEn {
  label: string;
  hint: string;
  unlockLabel?: string;
}

const COSMETIC_EN: Record<CosmeticKind, Record<string, CosmeticTextEn>> = {
  card_back: {
    classique: { label: 'Classic', hint: 'The signature midnight blue card back.' },
    quadrille: { label: 'Checkered', hint: 'Crisp criss-cross lines in classic bistro style.' },
    vagues: { label: 'Waves', hint: 'Cyan ripples rolling beneath a glossy finish.' },
    braise: { label: 'Ember', hint: 'Deep crimson lit with glowing sparks.' },
    astral: { label: 'Astral', hint: 'Violet night sky dusted with golden stars.' },
    'or-royal': { label: 'Royal Gold', hint: 'Gilded filigree reserved for table regulars.' },
  },
  table_theme: {
    'felt-green': { label: 'Green Felt', hint: 'The classic tournament felt.' },
    'felt-burgundy': { label: 'Burgundy Felt', hint: 'Warm gentleman’s club atmosphere.' },
    wood: { label: 'Waxed Wood', hint: 'Polished tabletop, right at home.' },
    midnight: { label: 'Midnight', hint: 'Deep indigo built for late-night matches.' },
    'sable-royal': { label: 'Royal Sand', hint: 'Warm sand felt trimmed in gold.' },
    emeraude: { label: 'Emerald', hint: 'Deep jewel-toned gemstone green.' },
    ardoise: { label: 'Slate', hint: 'Minimalist mineral charcoal.' },
    'velours-nuit': { label: 'Night Velvet', hint: 'Deep violet with a soft velvet grain.' },
  },
  skin: {
    aucun: { label: 'Default', hint: 'Original CSS-crafted card table look.' },
    minimaliste: { label: 'Minimalist', hint: 'Pure white, clean geometric lines and sharp corners.' },
    'carnet-kraft': { label: 'Kraft Notebook', hint: 'Lined kraft paper, red pencil and ink stitching.' },
    royal: {
      label: 'Royal',
      hint: 'Antique ivory, gold leaf and classic illumination.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    bauhaus: {
      label: 'Bauhaus',
      hint: 'Warm cream, bold geometric blocks and primary colors.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'pop-comics': {
      label: 'Pop Comics',
      hint: 'Halftone comic dots, inked outlines and vibrant yellow.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'ukiyo-e': {
      label: 'Ukiyo-e Print',
      hint: 'Rice paper texture, Japanese waves and vermilion ink.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'art-deco': {
      label: 'Art Deco',
      hint: 'Dark obsidian, gold chevrons and 1925 symmetry.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    vitrail: {
      label: 'Stained Glass',
      hint: 'Cathedral mosaic in ruby, sapphire and gold lead.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    steampunk: {
      label: 'Steampunk',
      hint: 'Aged parchment, clockwork gears and engraved brass.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    constellations: {
      label: 'Constellations',
      hint: 'Midnight indigo dome, silver stars and celestial lines.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    abysses: {
      label: 'Abyssal',
      hint: 'Deep-sea blue with bioluminescent cyan-magenta glow.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'emeraude-royale': {
      label: 'Royal Emerald',
      hint: 'Deep imperial green with silver filigree and ruby accents.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    magma: {
      label: 'Magma',
      hint: 'Riveted volcanic basalt veined with molten lava.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'neon-arcade': {
      label: 'Neon Arcade',
      hint: 'Black synthwave cabinet framed in neon pink and cyan.',
      unlockLabel: '150 wins · or Shop / Packs / Forge',
    },
    'neon-cyberpunk': {
      label: 'Neon Cyberpunk',
      hint: 'Nocturnal circuit traces in electric cyan and magenta.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'noir-victorien': {
      label: 'Victorian Noir',
      hint: 'Sepia velvet, antique gold filigree and carmine damask.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    pharaon: {
      label: 'Pharaoh',
      hint: 'Purple desert sandstone, hieroglyphs and solar gold.',
      unlockLabel: '750 trophies · or Shop / Packs / Forge',
    },
    crayon: {
      label: 'Sketch Pencil',
      hint: 'Kraft sheet sketched in red pencil with hand cross-hatching.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'trame-pop': {
      label: 'Pop Halftone',
      hint: 'Cream stock, inked contours and magenta-cyan dots.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    tropical: {
      label: 'Tropical',
      hint: 'Sunlit ivory, coral and turquoise Polynesian motifs.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    graffiti: {
      label: 'Graffiti',
      hint: 'Urban wall canvas with spray-paint splatters and drips.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    origami: {
      label: 'Origami',
      hint: 'Crimson washi paper folded in crisp geometric facets.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    textile: {
      label: 'Textile',
      hint: 'Woven garnet cloth finished with cross-stitched seams.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    cassette: {
      label: 'Cassette',
      hint: 'Retro 80s tape shell, reels and pink-cyan soundwaves.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'marbre-deco': {
      label: 'Deco Marble',
      hint: 'Veined purple marble, rose-gold lines and 1925 fans.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    gemmes: {
      label: 'Gemstones',
      hint: 'Faceted ruby and sapphire crystals on a jeweler prism.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'jardin-lumineux': {
      label: 'Luminous Garden',
      hint: 'Obsidian botanical night with glowing blooms and fine gold.',
      unlockLabel: 'Shop · Mystery Packs · Forge',
    },
    'aurore-boreale': {
      label: 'Aurora Borealis',
      hint: 'Shimmering polar veils in emerald and cyan.',
      unlockLabel: 'Active streak · 3 play days',
    },
    'cosmos-dore': {
      label: 'Golden Cosmos',
      hint: 'Indigo nebula crossed by golden solar orbits.',
      unlockLabel: 'Active streak · 7 play days',
    },
    'phoenix-imperial': {
      label: 'Imperial Phoenix',
      hint: 'Blazing gold plumes and imperial embers.',
      unlockLabel: 'Active streak · 14 play days',
    },
  },
  name_style: {
    classique: { label: 'Pure White', hint: 'Crisp and readable on every table.' },
    'cyan-neon': { label: 'Cyan Glow', hint: 'Electric blue arena gleam.' },
    emeraude: { label: 'Emerald', hint: 'Bright luminous green.' },
    rubis: { label: 'Ruby Flame', hint: 'Fiery coral and carmine gradient.' },
    'or-royal': { label: 'Royal Gold', hint: 'Gilded lettering of champions.' },
    amethyste: { label: 'Amethyst', hint: 'Violet and magenta gradient.' },
    chromatique: { label: 'Chromatic', hint: 'Animated rainbow shimmer, ultimate prestige.' },
  },
  player_title: {
    aucun: { label: 'No title', hint: 'Displays only your nickname.' },
    apprenti: { label: 'Table Apprentice', hint: 'Your very first title of mastery.' },
    'roi-du-3': { label: 'Master of the 3', hint: 'For those who save the 3 until the end.' },
    'tout-ou-rien': { label: 'All or Nothing', hint: 'Specialist in ≤ 21 hand dumps.' },
    'chasseur-de-7': { label: '7 Hunter', hint: 'Always hunting for the Triple 7.' },
    stratege: { label: 'Sharp Strategist', hint: 'Reads every trick before anyone else.' },
    'maitre-kora': { label: 'Kora King', hint: 'Feared in the closing turn.' },
    legende: { label: 'Legend of La Mappe', hint: 'Supreme prestige title.' },
    'vainqueur-777': {
      label: 'Triple Seven',
      hint: 'Win a match by declaring three 7s.',
      unlockLabel: 'Achievement: Win with a Triple 7',
    },
    'as-du-21': {
      label: 'Ace of 21',
      hint: 'Master the risky Dump All play.',
      unlockLabel: 'Achievement: 5 Dump All wins',
    },
    'dompteur-kora': {
      label: 'Tamer of the 3',
      hint: 'Close out a match with Kora, Rafale, or Carnage.',
      unlockLabel: 'Achievement: Land Kora, Rafale, or Carnage',
    },
    centurion: {
      label: 'Centurion',
      hint: 'Stack up victories across the felt.',
      unlockLabel: 'Achievement: 25 wins',
    },
    'habitue-table': {
      label: 'Felt Regular',
      hint: 'Always ready whenever a seat opens.',
      unlockLabel: 'Achievement: 50 matches played',
    },
  },
  avatar_frame: {
    aucun: { label: 'Classic', hint: 'Clean minimal border with no ornament.' },
    cyan: { label: 'Cyan Halo', hint: 'Glowing electric blue ring.' },
    emeraude: { label: 'Emerald', hint: 'Shining jade green border.' },
    braise: { label: 'Ember', hint: 'Warm amber and flame ring.' },
    'or-royal': { label: 'Royal Gold', hint: 'Gilded crown framing your avatar.' },
    prismatique: { label: 'Prismatic', hint: 'Animated chromatic halo.' },
  },
  battle_banner: {
    classique: { label: 'Night Slate', hint: 'Clean dark backdrop for your duels.' },
    aurore: { label: 'Cyan Dawn', hint: 'Electric blue halos and arena reflections.' },
    emeraude: { label: 'Emerald Felt', hint: 'Jade gleam inspired by royal tables.' },
    braise: { label: 'Blazing Ember', hint: 'Ruby gradient and golden sparks.' },
    'or-imperial': { label: 'Imperial Gold', hint: 'Golden banner of champions.' },
    galaxie: { label: 'Prismatic Nebula', hint: 'Multicolor neon radiance.' },
  },
  battle_stat: {
    trophies: { label: 'Trophies', hint: 'Showcases your total trophy count.' },
    wins: { label: 'Wins', hint: 'Displays your total match victories.' },
    level: { label: 'XP Level', hint: 'Displays your experience level.' },
    triple7: { label: 'Triple 7', hint: 'Your declared Triple 7 wins.' },
    dumpAll: { label: 'Dump All', hint: 'Your ≤ 21 Dump All victories.' },
  },
  trick_fx: {
    classique: { label: 'Golden Spark', hint: 'Classic gold sparks on every trick won.' },
    foudre: { label: 'Electric Arc', hint: 'Cyan shockwave and neon discharge.' },
    flammes: { label: 'Ember Burst', hint: 'Incandescent ruby and gold swirl.' },
    'pluie-or': { label: 'Gold Rain', hint: 'Glittering gold shower across the felt.' },
    'nova-prismatique': { label: 'Prismatic Nova', hint: 'Twin rainbow wave and starburst.' },
  },
};

export function localizeCosmeticLabel(
  kind: CosmeticKind,
  id: string,
  fallback: string,
  locale: Locale = 'fr',
): string {
  if (locale === 'fr') return fallback;
  return COSMETIC_EN[kind]?.[id]?.label ?? fallback;
}

export function localizeAltBadge(badge: string, locale: Locale = 'fr'): string {
  if (locale === 'fr') return badge;
  const winsMatch = badge.match(/^(\d+)\s+victoires?$/i);
  if (winsMatch) return `${winsMatch[1]} wins`;
  const daysMatch = badge.match(/^(\d+)\s+jours?\s+de\s+jeu\s+actifs?$/i);
  if (daysMatch) return `${daysMatch[1]} active play days`;
  const gamesMatch = badge.match(/^(\d+)\s+parties?\s+jouées?$/i);
  if (gamesMatch) return `${gamesMatch[1]} matches played`;
  if (/750\s+trophées/i.test(badge)) return '750 trophies (Gold Rank)';
  return badge;
}

export function localizeCosmeticEntry<
  T extends {
    kind: CosmeticKind;
    id: string;
    label: string;
    hint: string;
    unlockLabel?: string;
    altUnlock?: CosmeticAltUnlockView;
  },
>(entry: T, locale: Locale = 'fr'): T {
  if (locale === 'fr') return entry;
  const en = COSMETIC_EN[entry.kind]?.[entry.id];
  if (!en) return entry;
  return {
    ...entry,
    label: en.label,
    hint: en.hint,
    unlockLabel: en.unlockLabel ?? entry.unlockLabel,
    altUnlock: entry.altUnlock
      ? { ...entry.altUnlock, badge: localizeAltBadge(entry.altUnlock.badge, locale) }
      : entry.altUnlock,
  };
}
