import { useState } from 'react';
import type {
  LeaderboardEntry,
  PendingPackView,
  PendingSeasonRewardView,
  SeasonRewardTierPreview,
  SeasonSummary,
  UserSeasonStateView,
} from '../types';
import { rankStyle } from '../utils/rank';
import { translateRankLabel, translateSeasonLabel, useI18n } from '../i18n';
import {
  IconArrowLeft,
  IconCoin,
  IconMedal,
  IconPack,
  IconRefresh,
  IconShard,
  IconTrophy,
} from './Icons';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';

interface LeaderboardProps {
  connected: boolean;
  entries: LeaderboardEntry[];
  currentUserId: string | null;
  season?: SeasonSummary | null;
  seasonTiers?: SeasonRewardTierPreview[];
  seasonState?: UserSeasonStateView | null;
  trophies?: number;
  onClaimSeasonReward?: () => Promise<{
    ok: boolean;
    error?: string;
    claimedReward?: PendingSeasonRewardView;
    awardedPacks?: PendingPackView[];
  }>;
  onOpenMysteryPacks?: () => void;
  onSelectPlayer?: (userId: string) => void;
  onRefresh: () => void;
  onBack: () => void;
}

function positionTone(index: number): string {
  if (index === 0) return 'text-amber-300 bg-amber-500/15 border-amber-400/35';
  if (index === 1) return 'text-slate-200 bg-slate-400/15 border-slate-300/35';
  if (index === 2) return 'text-orange-300 bg-orange-500/15 border-orange-400/35';
  return 'text-[#8D98A8] bg-[#11131B] border-white/8';
}

function formatPackSummary(
  packKinds: Array<'standard' | 'epic_plus'>,
  standardLabel: string,
  epicLabel: string,
): string {
  if (packKinds.length === 0) return '—';
  const epics = packKinds.filter((k) => k === 'epic_plus').length;
  const stds = packKinds.filter((k) => k === 'standard').length;
  const parts: string[] = [];
  if (epics > 0) parts.push(`${epics} ${epicLabel}`);
  if (stds > 0) parts.push(`${stds} ${standardLabel}`);
  return parts.join(' + ');
}

function activeTierForTrophies(
  tiers: SeasonRewardTierPreview[],
  peakTrophies: number,
): SeasonRewardTierPreview | null {
  let matched: SeasonRewardTierPreview | null = null;
  for (const tier of tiers) {
    if (peakTrophies >= tier.minTrophies) matched = tier;
  }
  return matched;
}

export function Leaderboard({
  connected,
  entries,
  currentUserId,
  season = null,
  seasonTiers = [],
  seasonState = null,
  trophies = 0,
  onClaimSeasonReward,
  onOpenMysteryPacks,
  onSelectPlayer,
  onRefresh,
  onBack,
}: LeaderboardProps) {
  const { locale, t } = useI18n();
  const [claiming, setClaiming] = useState(false);
  const [showTiers, setShowTiers] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<{
    text: string;
    hasPacks: boolean;
    tone: 'ok' | 'err';
  } | null>(null);

  const pendingReward = seasonState?.pendingReward ?? null;
  const peakTrophies = Math.max(seasonState?.seasonPeakTrophies ?? 0, trophies);
  const currentProjectedTier = activeTierForTrophies(seasonTiers, peakTrophies);
  const earnedBadges = seasonState?.badges ?? [];

  const handleClaim = async () => {
    if (!onClaimSeasonReward || claiming) return;
    setClaiming(true);
    setClaimFeedback(null);
    const res = await onClaimSeasonReward();
    setClaiming(false);
    if (res.ok && res.claimedReward) {
      const packCount = res.awardedPacks?.length ?? 0;
      setClaimFeedback({
        text: `${res.claimedReward.seasonLabel} · ${res.claimedReward.tierLabel} (+${res.claimedReward.coins} ${t.common.piecesWord}, +${res.claimedReward.shards} ${t.common.shardsWord}${packCount > 0 ? `, +${packCount}` : ''}).`,
        hasPacks: packCount > 0,
        tone: 'ok',
      });
    } else {
      setClaimFeedback({
        text: res.error ?? t.leaderboard.claimError,
        hasPacks: false,
        tone: 'err',
      });
    }
  };

  return (
    <div className="app-shell">
      <div className="w-full max-w-3xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="hidden lg:inline-flex btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm shrink-0"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>{t.common.home}</span>
          </button>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-50 truncate">
            {t.leaderboard.title}
          </h1>
          <button
            type="button"
            onClick={onRefresh}
            disabled={!connected}
            aria-label={t.leaderboard.refreshAria}
            className="btn-secondary min-h-[42px] min-w-[42px] px-3 rounded-xl text-sm shrink-0"
          >
            <IconRefresh className="w-4 h-4" />
          </button>
        </header>

        <div className="studio-card p-5 sm:p-6 space-y-4">
          {season && (
            <section className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IconTrophy className="w-5 h-5 text-amber-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-display font-bold text-amber-100 truncate">
                      {translateSeasonLabel(season.label, locale)}
                    </div>
                    <div className="text-[0.7rem] text-[#C8D1DD]">
                      {t.leaderboard.seasonPeak}:{' '}
                      <strong className="font-mono text-amber-200 tabular-nums">
                        {peakTrophies} tr.
                      </strong>
                      {currentProjectedTier && (
                        <span>
                          {' '}
                          · {t.leaderboard.tierLabel}{' '}
                          <strong className="text-slate-100">
                            {translateRankLabel(currentProjectedTier.label, locale)}
                          </strong>
                        </span>
                      )}
                      {seasonState && (
                        <span>
                          {' '}
                          · {seasonState.seasonGamesPlayed} {t.leaderboard.rankedMatches}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-md bg-black/30 border border-amber-400/25 font-mono text-xs font-bold text-amber-300 tabular-nums">
                    {season.daysLeft} {t.leaderboard.daysLeft}
                  </span>
                  {seasonTiers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowTiers((v) => !v)}
                      className="btn-secondary min-h-[32px] px-2.5 rounded-lg text-[0.7rem]"
                    >
                      {showTiers ? t.leaderboard.hideTiers : t.leaderboard.showTiers}
                    </button>
                  )}
                </div>
              </div>

              {pendingReward && (
                <div className="rounded-xl bg-[#151822]/90 border border-amber-400/45 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-bold text-amber-200">
                      {t.leaderboard.rewardReady} — {translateSeasonLabel(pendingReward.seasonLabel, locale)} ({translateRankLabel(pendingReward.tierLabel, locale)})
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-200">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <IconCoin className="w-3.5 h-3.5 text-amber-300" />
                        +{pendingReward.coins}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <IconShard className="w-3.5 h-3.5 text-[#00D4FF]" />
                        +{pendingReward.shards} {t.common.shardsWord}
                      </span>
                      {pendingReward.packKinds.length > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <IconPack className="w-3.5 h-3.5 text-emerald-300" />
                          {formatPackSummary(
                            pendingReward.packKinds,
                            t.leaderboard.standardPack,
                            t.leaderboard.epicPack,
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  {onClaimSeasonReward && (
                    <button
                      type="button"
                      disabled={!connected || claiming}
                      onClick={() => void handleClaim()}
                      className="btn-primary min-h-[40px] px-4 rounded-xl text-xs shrink-0"
                    >
                      {claiming ? t.leaderboard.claiming : t.leaderboard.claimReward}
                    </button>
                  )}
                </div>
              )}

              {claimFeedback && (
                <div
                  role="status"
                  className={[
                    'px-3.5 py-2.5 rounded-xl text-xs border flex flex-wrap items-center justify-between gap-2',
                    claimFeedback.tone === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-100',
                  ].join(' ')}
                >
                  <span>{claimFeedback.text}</span>
                  {claimFeedback.hasPacks && onOpenMysteryPacks && (
                    <button
                      type="button"
                      onClick={onOpenMysteryPacks}
                      className="btn-secondary min-h-[30px] px-2.5 rounded-lg text-[0.7rem] text-[#7CEBFF]"
                    >
                      {t.leaderboard.openPacksBtn}
                    </button>
                  )}
                </div>
              )}

              {showTiers && seasonTiers.length > 0 && (
                <div className="pt-2 border-t border-amber-400/20">
                  <div className="text-[0.68rem] uppercase tracking-wider font-semibold text-amber-200/80 mb-2">
                    {t.leaderboard.tiersHeading}
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {seasonTiers.map((tier) => {
                      const active = currentProjectedTier?.tierKey === tier.tierKey;
                      return (
                        <div
                          key={tier.tierKey}
                          className={[
                            'px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-x-3 gap-y-1',
                            active
                              ? 'bg-amber-400/15 border-amber-300/60 text-slate-50'
                              : 'bg-[#11131B]/75 border-white/10 text-[#C8D1DD]',
                          ].join(' ')}
                        >
                          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                            <span className="font-semibold">{translateRankLabel(tier.label, locale)}</span>
                            <span className="font-mono text-[0.68rem] text-[#8D98A8]">
                              ≥ {tier.minTrophies} tr.
                            </span>
                          </div>
                          <div className="font-mono text-[0.68rem] tabular-nums whitespace-nowrap">
                            <span className="text-amber-300">
                              {tier.coins}
                              {t.common.coinsShort}
                            </span>
                            <span className="mx-1 text-white/30">·</span>
                            <span className="text-[#00D4FF]">
                              {tier.shards}
                              {t.common.shardsShort}
                            </span>
                            {tier.packKinds.length > 0 && (
                              <>
                                <span className="mx-1 text-white/30">·</span>
                                <span className="text-emerald-300">
                                  {formatPackSummary(
                                    tier.packKinds,
                                    t.leaderboard.standardPack,
                                    t.leaderboard.epicPack,
                                  )}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[0.66rem] text-[#C8D1DD]/75">
                    {t.leaderboard.seasonResetNote}
                  </p>
                </div>
              )}

              {earnedBadges.length > 0 && (
                <div className="pt-2 border-t border-amber-400/20 flex flex-wrap items-center gap-1.5">
                  <span className="text-[0.66rem] uppercase tracking-wider text-amber-200/75 font-semibold mr-1">
                    {t.leaderboard.seasonBadgesLabel}:
                  </span>
                  {earnedBadges.slice(0, 6).map((b) => (
                    <span
                      key={b.seasonId}
                      className="px-2 py-0.5 rounded-md bg-[#11131B]/85 border border-amber-400/35 text-[0.66rem] font-semibold text-amber-100"
                    >
                      {translateSeasonLabel(b.seasonLabel, locale)} · {translateRankLabel(b.tierLabel, locale)} ({b.peakTrophies} tr.)
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/8">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#1E212C] border border-white/10 grid place-items-center text-emerald-400 shrink-0">
                <IconMedal className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-bold text-slate-50">
                  {t.leaderboard.topPlayersTitle}
                </h2>
                <p className="text-xs text-[#8D98A8]">{t.leaderboard.topPlayersSub}</p>
              </div>
            </div>
            <span className="text-xs font-mono text-[#8D98A8] hidden sm:inline">
              {entries.length} {t.leaderboard.playersCount}
            </span>
          </div>

          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#8D98A8]">{t.leaderboard.emptyState}</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {entries.map((entry, index) => {
                const badge = rankStyle(entry.rank ?? null);
                const isSelf = entry.userId === currentUserId;
                const rowBody = (
                  <>
                    <span
                      className={`w-8 h-8 rounded-lg border grid place-items-center font-mono text-xs font-bold shrink-0 ${positionTone(index)}`}
                    >
                      {index + 1}
                    </span>
                    <PlayerAvatar
                      size="sm"
                      name={entry.displayName || t.common.guest}
                      avatarUrl={entry.avatarUrl}
                      avatarFrame={entry.avatarFrame}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <StyledPlayerName
                          name={entry.displayName || t.common.guest}
                          nameStyle={entry.nameStyle}
                          playerTitle={entry.playerTitle}
                          showTitle
                          suffix={
                            isSelf ? (
                              <span className="ml-0.5 text-xs font-normal text-[#00D4FF] shrink-0">
                                {t.common.youParens}
                              </span>
                            ) : undefined
                          }
                          nameClassName="text-sm font-semibold text-slate-50"
                        />
                        {entry.playerTag && (
                          <span className="font-mono text-[0.68rem] text-[#8D98A8] shrink-0">
                            {entry.playerTag}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#8D98A8] truncate mt-0.5">
                        <span className={badge.textClass}>
                          {translateRankLabel(badge.label, locale)}
                        </span>
                        <span> · </span>
                        <span className="font-mono tabular-nums">
                          {entry.wins}/{entry.gamesPlayed} {t.leaderboard.winsPlayedShort}
                        </span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-display font-extrabold leading-none text-amber-300 tabular-nums">
                        {entry.trophies ?? 0}
                      </div>
                      <div className="text-[0.65rem] text-[#8D98A8] font-mono mt-1">
                        ELO {entry.elo}
                      </div>
                    </div>
                  </>
                );
                const rowClass = [
                  'flex items-center gap-3 px-3.5 py-3 rounded-xl border transition',
                  isSelf
                    ? 'bg-[#00D4FF]/10 border-[#00D4FF]/45'
                    : 'bg-[#1E212C] border-white/8',
                ].join(' ');
                return (
                  <li key={entry.userId}>
                    {onSelectPlayer ? (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(entry.userId)}
                        className={`${rowClass} w-full text-left hover:border-[#00D4FF]/50`}
                      >
                        {rowBody}
                      </button>
                    ) : (
                      <div className={rowClass}>{rowBody}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
