import type { RankInfo, RankTierId } from '../types';

export interface RankStyle {
  label: string;
  badgeClass: string;
  textClass: string;
  accentColor: string;
}

const TIER_STYLES: Record<RankTierId, Omit<RankStyle, 'label'>> = {
  bois: {
    badgeClass: 'bg-amber-950/50 border-amber-700/40 text-amber-200',
    textClass: 'text-amber-200',
    accentColor: '#D97706',
  },
  bronze: {
    badgeClass: 'bg-orange-950/50 border-orange-500/40 text-orange-200',
    textClass: 'text-orange-300',
    accentColor: '#EA580C',
  },
  argent: {
    badgeClass: 'bg-slate-800/70 border-slate-400/35 text-slate-200',
    textClass: 'text-slate-200',
    accentColor: '#CBD5E1',
  },
  or: {
    badgeClass: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
    textClass: 'text-amber-300',
    accentColor: '#F59E0B',
  },
  prestige: {
    badgeClass: 'bg-sky-500/15 border-[#00D4FF]/40 text-[#00D4FF]',
    textClass: 'text-[#00D4FF]',
    accentColor: '#00D4FF',
  },
};

const FALLBACK: RankStyle = { label: 'Bois', ...TIER_STYLES.bois };

export function rankStyle(rank: RankInfo | null | undefined): RankStyle {
  if (!rank) return FALLBACK;
  const tier = TIER_STYLES[rank.tier];
  if (!tier) return { ...FALLBACK, label: rank.label };
  return { label: rank.label, ...tier };
}

export function formatTrophyDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return '0';
}
