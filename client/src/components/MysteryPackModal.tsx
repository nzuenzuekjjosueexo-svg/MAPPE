import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  PackOpenOutcomeView,
  PackRarity,
  PendingPackView,
} from '../types';
import { resolveSkin, skinProps } from '../utils/skins';
import { computePackTapProgress } from '../utils/packTapLogic';
import { localizeCosmeticLabel, useI18n } from '../i18n';
import { sfx } from '../audio/sfx';
import {
  IconCheck,
  IconCoin,
  IconCrown,
  IconPack,
  IconShard,
  IconTrophy,
} from './Icons';

export interface MysteryPackModalProps {
  open: boolean;
  connected: boolean;
  pendingPacks: PendingPackView[];
  onOpenPack: (packId?: string) => Promise<PackOpenOutcomeView | null>;
  onEquipSkin: (skinId: string) => Promise<boolean>;
  onOpenShop?: () => void;
  onClose: () => void;
}

const RARITY_STYLES: Record<
  PackRarity,
  {
    stars: string;
    border: string;
    glow: string;
    text: string;
    surface: string;
    pipFill: string;
  }
> = {
  rare: {
    stars: '★',
    border: 'border-sky-400/55',
    glow: 'shadow-[0_0_28px_rgba(56,189,248,0.22)]',
    text: 'text-sky-200',
    surface: 'bg-sky-500/14',
    pipFill: 'bg-sky-400 border-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.55)]',
  },
  super_rare: {
    stars: '★★',
    border: 'border-[#00D4FF]/65',
    glow: 'shadow-[0_0_32px_rgba(0,212,255,0.28)]',
    text: 'text-[#7CEBFF]',
    surface: 'bg-[#00D4FF]/15',
    pipFill: 'bg-[#00D4FF] border-cyan-100 shadow-[0_0_10px_rgba(0,212,255,0.6)]',
  },
  epic: {
    stars: '★★★',
    border: 'border-violet-400/65',
    glow: 'shadow-[0_0_36px_rgba(167,139,250,0.34)]',
    text: 'text-violet-200',
    surface: 'bg-violet-500/18',
    pipFill: 'bg-violet-400 border-violet-200 shadow-[0_0_10px_rgba(167,139,250,0.6)]',
  },
  mythic: {
    stars: '★★★★',
    border: 'border-rose-400/70',
    glow: 'shadow-[0_0_40px_rgba(251,113,133,0.38)]',
    text: 'text-rose-200',
    surface: 'bg-rose-500/20',
    pipFill: 'bg-rose-400 border-rose-200 shadow-[0_0_10px_rgba(251,113,133,0.6)]',
  },
  legendary: {
    stars: '★★★★★',
    border: 'border-amber-300/80',
    glow: 'shadow-[0_0_48px_rgba(251,191,36,0.45)]',
    text: 'text-amber-200',
    surface: 'bg-amber-400/20',
    pipFill: 'bg-amber-300 border-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.7)]',
  },
};

type Phase = 'ready' | 'tapping' | 'revealed';

export function MysteryPackModal({
  open,
  connected,
  pendingPacks,
  onOpenPack,
  onEquipSkin,
  onOpenShop,
  onClose,
}: MysteryPackModalProps) {
  const { locale, t } = useI18n();
  const [phase, setPhase] = useState<Phase>('ready');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<PackOpenOutcomeView | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [pulseTick, setPulseTick] = useState(0);
  const [equippedSkinId, setEquippedSkinId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPhase('ready');
      setBusy(false);
      setError(null);
      setOutcome(null);
      setStepIndex(0);
      setPulseTick(0);
      setEquippedSkinId(null);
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

  const activePack = pendingPacks[0] ?? null;

  const handleStartOpen = async () => {
    if (!connected || busy || !activePack) return;
    sfx.unlock();
    setError(null);
    setBusy(true);
    const result = await onOpenPack(activePack.id);
    setBusy(false);
    if (!result) {
      setError(t.mysteryPack.openError);
      return;
    }
    sfx.play('pack-tap');
    setOutcome(result);
    setStepIndex(0);
    setPulseTick((n) => n + 1);
    setEquippedSkinId(null);
    setPhase('tapping');
  };

  const revealNow = (curOutcome: PackOpenOutcomeView) => {
    const high = curOutcome.rarity === 'mythic' || curOutcome.rarity === 'legendary';
    sfx.play(high ? 'pack-open-legendary' : 'pack-open-rare');
    setPhase('revealed');
  };

  const handleTapPack = () => {
    if (!outcome || phase !== 'tapping') return;
    sfx.unlock();
    const steps = outcome.steps.length > 0 ? outcome.steps : [outcome.rarity];
    if (stepIndex < steps.length - 1) {
      const prevRarity = steps[stepIndex];
      const nextIndex = stepIndex + 1;
      const nextRarity = steps[nextIndex];
      setStepIndex(nextIndex);
      setPulseTick((n) => n + 1);
      sfx.play(nextRarity !== prevRarity ? 'pack-upgrade' : 'pack-tap');
      return;
    }
    revealNow(outcome);
  };

  const handleResetNext = () => {
    setError(null);
    setOutcome(null);
    setStepIndex(0);
    setPulseTick(0);
    setEquippedSkinId(null);
    setPhase('ready');
  };

  const handleEquip = async (skinId: string) => {
    if (busy || !connected) return;
    setBusy(true);
    const ok = await onEquipSkin(skinId);
    setBusy(false);
    if (ok) {
      setEquippedSkinId(skinId);
    }
  };

  const baseRarity: PackRarity = activePack?.kind === 'epic_plus' ? 'epic' : 'rare';
  const tapProgress = computePackTapProgress(
    outcome?.steps ?? [],
    stepIndex,
    outcome?.rarity ?? baseRarity,
  );
  const currentRarity: PackRarity =
    phase === 'revealed' && outcome
      ? outcome.rarity
      : phase === 'tapping' && outcome
        ? tapProgress.currentRarity
        : baseRarity;
  const style = RARITY_STYLES[currentRarity];
  const currentRarityLabel = t.mysteryPack.rarities[currentRarity];

  const tapPromptLabel =
    tapProgress.currentRarity === 'legendary' && tapProgress.tapsRemainingInTier === 1
      ? t.mysteryPack.tapLastLegendary
      : tapProgress.tapsRemainingInTier === 1
        ? t.mysteryPack.tapLastTier
        : tapProgress.justUpgraded
          ? t.mysteryPack.tapUpgraded
          : t.mysteryPack.tapPrompt;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mystery-pack-title"
        className={[
          'w-full max-w-md max-h-[92dvh] overflow-y-auto no-scrollbar rounded-2xl bg-[#141722] border p-5 sm:p-6 shadow-2xl space-y-4 transition-colors duration-200',
          style.border,
          style.glow,
        ].join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="mystery-pack-title" className="text-lg font-display font-extrabold text-slate-50">
              {t.mysteryPack.title}
            </h2>
            <p className="text-xs text-[#8D98A8] mt-0.5 tabular-nums">
              {phase === 'tapping'
                ? pendingPacks.length > 0
                  ? `${t.mysteryPack.openingProgress} · ${pendingPacks.length} ${t.mysteryPack.pendingSuffix}`
                  : t.mysteryPack.openingProgress
                : pendingPacks.length > 0
                  ? `${pendingPacks.length} ${pendingPacks.length > 1 ? t.mysteryPack.packPlural : t.mysteryPack.packSingular} ${t.mysteryPack.pendingSuffix}`
                  : phase === 'revealed'
                    ? t.mysteryPack.openingDone
                    : t.mysteryPack.noPending}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="btn-secondary min-h-[36px] px-3 rounded-xl text-xs shrink-0"
          >
            {t.common.close}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {phase === 'ready' && (
          <>
            {activePack ? (
              <div className="space-y-4 text-center">
                <div
                  className={[
                    'mx-auto rounded-2xl border p-6 flex flex-col items-center gap-3 transition-transform',
                    style.border,
                    style.surface,
                  ].join(' ')}
                >
                  <div className="w-20 h-20 rounded-2xl bg-[#0F121A] border border-white/15 grid place-items-center">
                    <IconPack className={`w-10 h-10 ${style.text}`} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-base font-display font-extrabold text-slate-50">
                      {t.mysteryPack.kinds[activePack.kind]}
                    </div>
                    <div className="text-xs text-[#B4BECB]">
                      {t.mysteryPack.sources[activePack.source]}
                    </div>
                  </div>
                  <p className="text-[0.72rem] text-[#8D98A8] leading-relaxed max-w-xs">
                    {activePack.kind === 'epic_plus'
                      ? t.mysteryPack.epicPlusGuaranteed
                      : t.mysteryPack.standardGuaranteed}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!connected || busy}
                  onClick={() => void handleStartOpen()}
                  className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-bold"
                >
                  {busy ? t.mysteryPack.preparing : t.mysteryPack.openPack}
                </button>
              </div>
            ) : (
              <div className="studio-subcard p-5 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-100">
                  {t.mysteryPack.emptyTitle}
                </p>
                <p className="text-xs text-[#8D98A8] leading-relaxed">
                  {t.mysteryPack.emptyBody}
                </p>
                {onOpenShop && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenShop();
                    }}
                    className="btn-primary w-full min-h-[44px] rounded-xl text-xs font-bold"
                  >
                    {t.mysteryPack.goToShop}
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {phase === 'tapping' && outcome && (
          <div className="space-y-4 text-center">
            <div className="flex items-center justify-center gap-1" aria-hidden="true">
              {tapProgress.tierLadder.map((tier, idx) => {
                const st = RARITY_STYLES[tier];
                const reached = idx <= tapProgress.currentTierIndex;
                return (
                  <span
                    key={tier}
                    className={[
                      'px-2 py-1 rounded-lg text-[0.62rem] font-bold tracking-wide border transition-colors duration-200',
                      reached
                        ? `${st.surface} ${st.border} ${st.text}`
                        : 'bg-white/[0.03] border-white/10 text-[#687385]',
                    ].join(' ')}
                  >
                    {t.mysteryPack.rarities[tier]}
                  </span>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-2" aria-hidden="true">
                {Array.from({ length: tapProgress.tapsPerTier }).map((_, idx) => {
                  const filled = idx < tapProgress.tapsInCurrentTier;
                  return (
                    <span
                      key={idx}
                      className={[
                        'h-2.5 w-10 rounded-full border transition-all duration-200',
                        filled ? style.pipFill : 'bg-white/5 border-white/15',
                      ].join(' ')}
                    />
                  );
                })}
              </div>
              <div className="text-[0.72rem] text-[#B4BECB] font-semibold tabular-nums">
                {tapProgress.tapsInCurrentTier}/{tapProgress.tapsPerTier} {t.mysteryPack.tapsCounter}{' '}
                {tapProgress.tapsRemainingInTier}{' '}
                {tapProgress.tapsRemainingInTier > 1
                  ? t.mysteryPack.remainingPlural
                  : t.mysteryPack.remainingSingular}
              </div>
            </div>

            <button
              key={pulseTick}
              type="button"
              onClick={handleTapPack}
              className={[
                'w-full min-h-[210px] rounded-2xl border-2 p-6 flex flex-col items-center justify-center gap-3 cursor-pointer transition-transform active:scale-95 hover:scale-[1.01] animate-pop-in',
                style.border,
                style.surface,
              ].join(' ')}
            >
              {tapProgress.justUpgraded && (
                <span
                  className={[
                    'px-2.5 py-0.5 rounded-md border text-[0.68rem] font-extrabold uppercase tracking-wider',
                    style.border,
                    style.text,
                    'bg-[#0F121A]/80',
                  ].join(' ')}
                >
                  {t.mysteryPack.upgradedBadge}
                </span>
              )}
              <IconPack className={`w-14 h-14 ${style.text}`} />
              <div className={`text-xl font-display font-extrabold tracking-wide ${style.text}`}>
                {currentRarityLabel}
              </div>
              <div className={`text-xs tracking-[0.2em] ${style.text}`} aria-hidden="true">
                {style.stars}
              </div>
              <span className="text-xs font-semibold text-slate-100 mt-1 tabular-nums">
                {tapPromptLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={() => revealNow(outcome)}
              className="btn-secondary w-full min-h-[40px] rounded-xl text-xs"
            >
              {t.mysteryPack.revealAll}
            </button>
          </div>
        )}

        {phase === 'revealed' && outcome && (
          <div className="space-y-4">
            <div
              className={[
                'rounded-2xl border p-4 text-center space-y-1.5 animate-pop-in',
                style.border,
                style.surface,
              ].join(' ')}
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                {outcome.rarity === 'legendary' || outcome.rarity === 'mythic' ? (
                  <IconCrown className={`w-4 h-4 ${style.text}`} />
                ) : (
                  <IconTrophy className={`w-4 h-4 ${style.text}`} />
                )}
                <span className={style.text}>
                  {t.mysteryPack.packLabel} {currentRarityLabel} · {style.stars}
                </span>
              </div>
            </div>

            {outcome.reward.unlockedCosmetic && (
              <div className="studio-subcard p-4 border-amber-400/35 space-y-3">
                <div className="text-[0.7rem] uppercase tracking-wider font-bold text-amber-200">
                  {outcome.reward.unlockedCosmetic.kind === 'skin'
                    ? t.mysteryPack.newSkin
                    : t.mysteryPack.newCosmetic}
                </div>

                {outcome.reward.unlockedCosmetic.kind === 'skin' ? (
                  <div
                    className="flex items-center gap-3"
                    {...skinProps(outcome.reward.unlockedCosmetic.id)}
                  >
                    <div
                      className="skin-preview w-24 shrink-0"
                      data-empty={
                        resolveSkin(outcome.reward.unlockedCosmetic.id).ext ? undefined : 'true'
                      }
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="text-sm font-display font-bold text-slate-50 truncate">
                        {localizeCosmeticLabel(
                          outcome.reward.unlockedCosmetic.kind,
                          outcome.reward.unlockedCosmetic.id,
                          outcome.reward.unlockedCosmetic.label,
                          locale,
                        )}
                      </div>
                      {equippedSkinId === outcome.reward.unlockedCosmetic.id ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                          <IconCheck className="w-3.5 h-3.5" />
                          {t.mysteryPack.equippedOnDeck}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || !connected}
                          onClick={() =>
                            void handleEquip(outcome.reward.unlockedCosmetic!.id)
                          }
                          className="btn-primary min-h-[38px] px-3.5 rounded-xl text-xs font-bold"
                        >
                          {busy ? t.common.applying : t.mysteryPack.equipSkin}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-sm font-display font-bold text-slate-50">
                    {localizeCosmeticLabel(
                      outcome.reward.unlockedCosmetic.kind,
                      outcome.reward.unlockedCosmetic.id,
                      outcome.reward.unlockedCosmetic.label,
                      locale,
                    )}
                  </div>
                )}
              </div>
            )}

            {outcome.reward.duplicateConverted && (
              <div className="studio-subcard p-3 border-cyan-400/30 text-xs text-cyan-100">
                {t.mysteryPack.duplicateConverted}{' '}
                <strong className="tabular-nums">+{outcome.reward.duplicateCoins} {t.common.piecesWord}</strong>
                {' · '}
                <strong className="tabular-nums">+{outcome.reward.duplicateShards} {t.common.shardsWord}</strong>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="studio-subcard p-3 text-center">
                <div className="inline-flex items-center justify-center gap-1 text-sm font-display font-extrabold text-amber-300 tabular-nums">
                  <IconCoin className="w-4 h-4 shrink-0" />
                  <span>+{outcome.reward.coinsGained}</span>
                </div>
                <div className="text-[0.65rem] text-[#8D98A8] mt-0.5">{t.mysteryPack.coinsLabel}</div>
              </div>
              <div className="studio-subcard p-3 text-center">
                <div className="inline-flex items-center justify-center gap-1 text-sm font-display font-extrabold text-fuchsia-300 tabular-nums">
                  <IconShard className="w-4 h-4 shrink-0" />
                  <span>+{outcome.reward.shardsGained}</span>
                </div>
                <div className="text-[0.65rem] text-[#8D98A8] mt-0.5">{t.mysteryPack.shardsLabel}</div>
              </div>
              <div className="studio-subcard p-3 text-center">
                <div className="text-sm font-display font-extrabold text-[#7CEBFF] tabular-nums">
                  +{outcome.reward.xpGained} XP
                </div>
                <div className="text-[0.65rem] text-[#8D98A8] mt-0.5">{t.mysteryPack.xpLabel}</div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {pendingPacks.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={handleResetNext}
                    className="btn-primary flex-1 min-h-[44px] rounded-xl text-sm font-bold"
                  >
                    {t.mysteryPack.openNext} ({pendingPacks.length})
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="btn-secondary min-h-[44px] px-4 rounded-xl text-xs"
                  >
                    {t.common.close}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-primary w-full min-h-[44px] rounded-xl text-sm font-bold"
                >
                  {t.mysteryPack.awesome}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
