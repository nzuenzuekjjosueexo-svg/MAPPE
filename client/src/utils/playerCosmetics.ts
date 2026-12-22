import type {
  AvatarFrameId,
  BattleBannerId,
  BattleStatId,
  NameStyleId,
  PlayerTitleId,
  TrickFxId,
  UserStats,
} from '../types';
import type { Locale } from '../prefs/prefs';

export interface NameStyleMeta {
  id: NameStyleId;
  className: string;
  swatch: string;
}

export const NAME_STYLE_META: Record<NameStyleId, NameStyleMeta> = {
  classique: {
    id: 'classique',
    className: 'player-name-fx--classique',
    swatch: '#f8fafc',
  },
  'cyan-neon': {
    id: 'cyan-neon',
    className: 'player-name-fx--cyan-neon',
    swatch: '#00d4ff',
  },
  emeraude: {
    id: 'emeraude',
    className: 'player-name-fx--emeraude',
    swatch: '#34d399',
  },
  rubis: {
    id: 'rubis',
    className: 'player-name-fx--rubis',
    swatch: '#fb7185',
  },
  'or-royal': {
    id: 'or-royal',
    className: 'player-name-fx--or-royal',
    swatch: '#fbbf24',
  },
  amethyste: {
    id: 'amethyste',
    className: 'player-name-fx--amethyste',
    swatch: '#c084fc',
  },
  chromatique: {
    id: 'chromatique',
    className: 'player-name-fx--chromatique',
    swatch: 'linear-gradient(90deg, #00d4ff, #a855f7, #f43f5e, #fbbf24)',
  },
};

export const PLAYER_TITLE_LABELS: Record<PlayerTitleId, string | null> = {
  aucun: null,
  apprenti: 'Apprenti de la Table',
  'roi-du-3': 'Maître du 3',
  'tout-ou-rien': 'Tout ou Rien',
  'chasseur-de-7': 'Chasseur de 7',
  stratege: 'Fin Stratège',
  'maitre-kora': 'Roi du Kora',
  legende: 'Légende de La Mappe',
  'vainqueur-777': 'Triple Sept',
  'as-du-21': 'As du 21',
  'dompteur-kora': 'Dompteur du 3',
  centurion: 'Centurion',
  'habitue-table': 'Habitué du Feutre',
};

export const PLAYER_TITLE_LABELS_EN: Record<PlayerTitleId, string | null> = {
  aucun: null,
  apprenti: 'Table Apprentice',
  'roi-du-3': 'Master of 3',
  'tout-ou-rien': 'All or Nothing',
  'chasseur-de-7': 'Seven Hunter',
  stratege: 'Sharp Tactician',
  'maitre-kora': 'Kora King',
  legende: 'Legend of La Mappe',
  'vainqueur-777': 'Triple Seven',
  'as-du-21': 'Ace of 21',
  'dompteur-kora': 'Tamer of 3',
  centurion: 'Centurion',
  'habitue-table': 'Felt Regular',
};

export const AVATAR_FRAME_CLASSES: Record<AvatarFrameId, string> = {
  aucun: 'avatar-frame--aucun',
  cyan: 'avatar-frame--cyan',
  emeraude: 'avatar-frame--emeraude',
  braise: 'avatar-frame--braise',
  'or-royal': 'avatar-frame--or-royal',
  prismatique: 'avatar-frame--prismatique',
};

export const BATTLE_BANNER_CLASSES: Record<BattleBannerId, string> = {
  classique: 'battle-banner--classique',
  aurore: 'battle-banner--aurore',
  emeraude: 'battle-banner--emeraude',
  braise: 'battle-banner--braise',
  'or-imperial': 'battle-banner--or-imperial',
  galaxie: 'battle-banner--galaxie',
};

export const BATTLE_STAT_META: Record<BattleStatId, { id: BattleStatId; shortLabel: string }> = {
  trophies: { id: 'trophies', shortLabel: 'Trophées' },
  wins: { id: 'wins', shortLabel: 'Victoires' },
  level: { id: 'level', shortLabel: 'Niveau XP' },
  triple7: { id: 'triple7', shortLabel: 'Triple 7' },
  dumpAll: { id: 'dumpAll', shortLabel: 'Tout déposer' },
};

export const TRICK_FX_META: Record<TrickFxId, { id: TrickFxId; accent: string }> = {
  classique: { id: 'classique', accent: '#fbbf24' },
  foudre: { id: 'foudre', accent: '#00d4ff' },
  flammes: { id: 'flammes', accent: '#fb7185' },
  'pluie-or': { id: 'pluie-or', accent: '#f59e0b' },
  'nova-prismatique': { id: 'nova-prismatique', accent: '#e879f9' },
};

export function resolveNameStyleClass(id?: NameStyleId | string | null): string {
  if (id && id in NAME_STYLE_META) {
    return NAME_STYLE_META[id as NameStyleId].className;
  }
  return NAME_STYLE_META.classique.className;
}

export function resolveNameStyleSwatch(id?: NameStyleId | string | null): string {
  if (id && id in NAME_STYLE_META) {
    return NAME_STYLE_META[id as NameStyleId].swatch;
  }
  return NAME_STYLE_META.classique.swatch;
}

export function resolvePlayerTitleLabel(
  id?: PlayerTitleId | string | null,
  locale: Locale = 'fr',
): string | null {
  if (id && id in PLAYER_TITLE_LABELS) {
    return locale === 'en'
      ? PLAYER_TITLE_LABELS_EN[id as PlayerTitleId]
      : PLAYER_TITLE_LABELS[id as PlayerTitleId];
  }
  return null;
}

export function resolveAvatarFrameClass(id?: AvatarFrameId | string | null): string {
  if (id && id in AVATAR_FRAME_CLASSES) {
    return AVATAR_FRAME_CLASSES[id as AvatarFrameId];
  }
  return AVATAR_FRAME_CLASSES.aucun;
}

export function resolveBattleBannerClass(id?: BattleBannerId | string | null): string {
  if (id && id in BATTLE_BANNER_CLASSES) {
    return BATTLE_BANNER_CLASSES[id as BattleBannerId];
  }
  return BATTLE_BANNER_CLASSES.classique;
}

export function resolveBattleStatMeta(id?: BattleStatId | string | null): {
  id: BattleStatId;
  shortLabel: string;
} {
  if (id && id in BATTLE_STAT_META) {
    return BATTLE_STAT_META[id as BattleStatId];
  }
  return BATTLE_STAT_META.trophies;
}

export function formatLiveBattleStatLabel(
  statId: BattleStatId | string | null | undefined,
  stats: Pick<UserStats, 'trophies' | 'wins' | 'level' | 'triple7Wins' | 'dumpAllWins'> | null | undefined,
  levelFallback = 1,
  locale: Locale = 'fr',
): string {
  const trophies = stats?.trophies ?? 0;
  const wins = stats?.wins ?? 0;
  const level = stats?.level ?? levelFallback;
  const triple7Wins = stats?.triple7Wins ?? 0;
  const dumpAllWins = stats?.dumpAllWins ?? 0;
  if (locale === 'en') {
    switch (statId) {
      case 'wins':
        return `${wins} win${wins === 1 ? '' : 's'}`;
      case 'level':
        return `Lv. ${level}`;
      case 'triple7':
        return `${triple7Wins} Triple 7`;
      case 'dumpAll':
        return `${dumpAllWins} Dump all`;
      case 'trophies':
      default:
        return `${trophies} trophies`;
    }
  }
  switch (statId) {
    case 'wins':
      return `${wins} victoire${wins > 1 ? 's' : ''}`;
    case 'level':
      return `Niv. ${level}`;
    case 'triple7':
      return `${triple7Wins} Triple 7`;
    case 'dumpAll':
      return `${dumpAllWins} Tout déposer`;
    case 'trophies':
    default:
      return `${trophies} trophées`;
  }
}

export function resolveTrickFxMeta(id?: TrickFxId | string | null): {
  id: TrickFxId;
  accent: string;
} {
  if (id && id in TRICK_FX_META) {
    return TRICK_FX_META[id as TrickFxId];
  }
  return TRICK_FX_META.classique;
}
