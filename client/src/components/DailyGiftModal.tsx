import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DailyGiftClaimOutcome, DailyGiftStatusSummary } from '../types';
import { sfx } from '../audio/sfx';
import { useI18n } from '../i18n';
import { IconCheck, IconCoin, IconGift, IconPack, IconShard } from './Icons';

export interface DailyGiftModalProps {
  open: boolean;
  connected: boolean;
  dailyGiftStatus: DailyGiftStatusSummary | null;
  onClaimDailyGift: () => Promise<{
    ok: boolean;
    error?: string;
    reward?: DailyGiftClaimOutcome;
  }>;
  onOpenMysteryPacks?: () => void;
  onClose: () => void;
}

const STREAK_SKIN_MILESTONES = [
  { days: 3, skinKey: 'aurora', accent: 'text-teal-300' },
  { days: 7, skinKey: 'cosmos', accent: 'text-amber-300' },
  { days: 14, skinKey: 'phoenix', accent: 'text-orange-300' },
] as const;

export function DailyGiftModal({
  open,
  connected,
  dailyGiftStatus,
  onClaimDailyGift,
  onOpenMysteryPacks,
  onClose,
}: DailyGiftModalProps) {
  const { locale, t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimedReward, setClaimedReward] = useState<DailyGiftClaimOutcome | null>(null);

  useEffect(() => {
    if (!open) {
      setBusy(false);
      setError(null);
      setClaimedReward(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const status = dailyGiftStatus;
  const canClaim = status ? status.canClaimToday : true;
  const giftStreakDays = claimedReward?.giftStreakDays ?? status?.giftStreakDays ?? 0;
  const cycleDay = claimedReward
    ? ((claimedReward.giftStreakDays - 1) % 7) + 1
    : canClaim
      ? ((giftStreakDays % 7) + 1)
      : giftStreakDays > 0
        ? ((giftStreakDays - 1) % 7) + 1
        : 1;
  const nextMegaDay = status?.nextMegaMilestoneDay ?? 7;
  const playStreakDays = status?.playStreakDays ?? 0;
  const activePlayDays = status?.activePlayDays ?? 0;
  const recentHistory = status?.recentGiftHistory ?? [];

  const handleClaim = async () => {
    if (!connected || busy || !canClaim) return;
    sfx.unlock();
    setBusy(true);
    setError(null);
    const res = await onClaimDailyGift();
    setBusy(false);
    if (!res.ok || !res.reward) {
      setError(res.error ?? t.dailyGift.claimError);
      return;
    }
    sfx.play('trick-win');
    setClaimedReward(res.reward);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-gift-title"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#151822] border border-amber-400/35 p-5 sm:p-6 shadow-2xl space-y-4 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/35 grid place-items-center text-amber-300 shrink-0">
              <IconGift className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 id="daily-gift-title" className="text-base font-display font-bold text-slate-50">
                {t.dailyGift.title}
              </h2>
              <p className="text-xs text-[#8D98A8] tabular-nums">
                {t.dailyGift.cycleSubtitlePrefix} {cycleDay}/7 · {t.dailyGift.megaPackOnDay} {nextMegaDay}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="btn-secondary min-h-[34px] px-2.5 rounded-lg text-xs shrink-0"
          >
            {t.common.close}
          </button>
        </div>

        {/* Barre 7 jours vers le Méga Paquet */}
        <div className="studio-subcard p-3 space-y-2">
          <div className="flex items-center justify-between text-[0.72rem]">
            <span className="font-semibold text-slate-200">{t.dailyGift.megaProgressLabel}</span>
            <span className="font-mono text-amber-300 tabular-nums">
              {t.dailyGift.streakLabel} {giftStreakDays} {t.common.daysShort}
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {([1, 2, 3, 4, 5, 6, 7] as const).map((dayNum) => {
              const isSeventh = dayNum === 7;
              const filled = canClaim && !claimedReward ? dayNum < cycleDay : dayNum <= cycleDay;
              const isCurrent = canClaim && !claimedReward && dayNum === cycleDay;
              return (
                <div
                  key={dayNum}
                  className={[
                    'rounded-lg border py-1.5 text-center text-[0.68rem] font-bold tabular-nums transition',
                    filled
                      ? 'bg-emerald-500/18 border-emerald-400/45 text-emerald-200'
                      : isCurrent
                        ? 'bg-amber-500/20 border-amber-400/65 text-amber-200 animate-pulse'
                        : isSeventh
                          ? 'bg-violet-500/12 border-violet-400/35 text-violet-200'
                          : 'bg-[#11131B] border-white/10 text-[#8D98A8]',
                  ].join(' ')}
                  title={isSeventh ? t.dailyGift.megaTooltip : `${t.dailyGift.dayWord} ${dayNum}`}
                >
                  {isSeventh ? '★7' : `${locale === 'en' ? 'D' : 'J'}${dayNum}`}
                </div>
              );
            })}
          </div>
          <p className="text-[0.68rem] text-[#8D98A8] leading-snug">
            {t.dailyGift.rulesSummary}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Zone d'ouverture ou résultat du cadeau */}
        {claimedReward ? (
          <div className="rounded-2xl border border-amber-300/45 bg-gradient-to-br from-amber-500/15 via-[#181C29] to-[#00D4FF]/10 p-4 text-center space-y-3 animate-pop-in">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-[0.7rem] font-bold text-emerald-200">
              <IconCheck className="w-3.5 h-3.5" />
              <span>
                {claimedReward.megaMilestone
                  ? `${t.dailyGift.megaRewardLabel} ${claimedReward.megaMilestone}`
                  : t.dailyGift.claimedTodayLabel}
              </span>
            </div>

            <div className="text-lg font-display font-extrabold text-slate-50">
              {claimedReward.label}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold tabular-nums">
              {claimedReward.coinsGained > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200">
                  <IconCoin className="w-3.5 h-3.5" />
                  <span>+{claimedReward.coinsGained} {t.common.piecesWord}</span>
                </span>
              )}
              {claimedReward.shardsGained > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200">
                  <IconShard className="w-3.5 h-3.5" />
                  <span>+{claimedReward.shardsGained} {t.common.shardsWord}</span>
                </span>
              )}
              {claimedReward.xpGained > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00D4FF]/15 border border-[#00D4FF]/35 text-[#7CEBFF]">
                  <span>+{claimedReward.xpGained} XP</span>
                </span>
              )}
              {claimedReward.awardedPack && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-400/45 text-violet-200">
                  <IconPack className="w-3.5 h-3.5" />
                  <span>
                    {claimedReward.awardedPack.kind === 'epic_plus'
                      ? t.dailyGift.epicPlusPack
                      : t.dailyGift.standardPack}
                  </span>
                </span>
              )}
            </div>

            {claimedReward.awardedPack && onOpenMysteryPacks && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMysteryPacks();
                }}
                className="btn-primary w-full min-h-[42px] rounded-xl text-xs font-bold"
              >
                <IconPack className="w-4 h-4 shrink-0" />
                <span>{t.dailyGift.openPackNow}</span>
              </button>
            )}
          </div>
        ) : canClaim ? (
          <div className="rounded-2xl border border-amber-400/40 bg-[#11131B] p-4 text-center space-y-3">
            <p className="text-xs text-[#C8D1DD]">
              {status?.nextIsMegaMilestone
                ? t.dailyGift.megaReadyPrompt
                : t.dailyGift.normalReadyPrompt}
            </p>
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void handleClaim()}
              className="btn-primary w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold disabled:opacity-45"
            >
              <IconGift className="w-4 h-4 shrink-0" />
              <span>{busy ? t.dailyGift.opening : t.dailyGift.openGiftBtn}</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#11131B] p-4 text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <IconCheck className="w-4 h-4" />
              <span>{t.dailyGift.alreadyClaimed}</span>
            </div>
            <p className="text-xs text-[#8D98A8]">
              {t.dailyGift.comeBackTomorrow}
            </p>
          </div>
        )}

        {/* Skins de série active */}
        <div className="studio-subcard p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-100">{t.dailyGift.activeStreakTitle}</span>
            <span className="text-[#7CEBFF] font-mono tabular-nums">
              {playStreakDays} {t.dailyGift.streakSummaryConsec} · {activePlayDays} {t.dailyGift.streakSummaryActive}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {STREAK_SKIN_MILESTONES.map((m) => {
              const unlocked = activePlayDays >= m.days || playStreakDays >= m.days;
              return (
                <div
                  key={m.days}
                  className={[
                    'rounded-lg border px-2 py-1.5 text-center text-[0.66rem]',
                    unlocked
                      ? 'bg-emerald-500/12 border-emerald-400/40'
                      : 'bg-[#11131B] border-white/10',
                  ].join(' ')}
                >
                  <div className={`font-bold ${unlocked ? 'text-emerald-200' : m.accent}`}>
                    {unlocked ? '✓ ' : ''}
                    {m.days} {t.dailyGift.daysWord}
                  </div>
                  <div className="text-[#B4BECB] truncate mt-0.5">{t.streakSkins[m.skinKey]}</div>
                </div>
              );
            })}
          </div>
          <p className="text-[0.66rem] text-[#8D98A8]">
            {t.dailyGift.streakHint}
          </p>
        </div>

        {recentHistory.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[0.68rem] uppercase tracking-wider font-semibold text-[#8D98A8]">
              {t.dailyGift.recentGiftsTitle}
            </div>
            <ul className="space-y-1">
              {recentHistory.slice(-4).reverse().map((item) => (
                <li
                  key={`${item.dayKey}-${item.kind}-${item.amount}`}
                  className="px-3 py-1.5 rounded-lg bg-[#11131B] border border-white/8 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-slate-200 truncate">{item.label}</span>
                  <span className="font-mono text-[0.68rem] text-[#8D98A8] shrink-0">
                    {item.dayKey}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
