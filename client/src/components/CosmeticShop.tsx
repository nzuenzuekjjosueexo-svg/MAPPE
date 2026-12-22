import { useEffect, useMemo, useState } from 'react';
import type { CosmeticCatalogueAck, CosmeticEntryView, PackKind } from '../types';
import { resolveSkin, skinProps } from '../utils/skins';
import { preloadSkinGalleryPreviews, preloadSkinPack } from '../utils/skinPreloader';
import { localizeCosmeticEntry, useI18n } from '../i18n';
import {
  IconArrowLeft,
  IconCheck,
  IconCoin,
  IconGift,
  IconLock,
  IconPack,
  IconShard,
  IconShop,
  IconTrophy,
} from './Icons';

export interface CosmeticShopProps {
  connected: boolean;
  coins: number;
  shards?: number;
  level: number;
  cosmetics: CosmeticCatalogueAck | null;
  error: string | null;
  onLoadCosmetics: () => Promise<void>;
  onPurchaseSkin: (
    id: string,
    currency?: 'coins' | 'shards',
  ) => Promise<{ ok: boolean; error?: string }>;
  onPurchaseMysteryPack?: (
    kind: PackKind,
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenMysteryPacks?: () => void;
  onSelectSkin: (id: string) => Promise<boolean>;
  onClearError: () => void;
  onBack: () => void;
}

type ShopMainTab = 'skins' | 'packs' | 'guide';
type ShopFilter = 'all' | 'for_sale' | 'affordable' | 'owned';

export function CosmeticShop({
  connected,
  coins,
  shards = 0,
  cosmetics,
  error,
  onLoadCosmetics,
  onPurchaseSkin,
  onPurchaseMysteryPack,
  onOpenMysteryPacks,
  onSelectSkin,
  onClearError,
  onBack,
}: CosmeticShopProps) {
  const { locale, t } = useI18n();
  const tierLabels: Record<1 | 2 | 3, string> = {
    1: t.shop.tierLabels.t1,
    2: t.shop.tierLabels.t2,
    3: t.shop.tierLabels.t3,
  };
  const [mainTab, setMainTab] = useState<ShopMainTab>('skins');
  const [filter, setFilter] = useState<ShopFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [packBusy, setPackBusy] = useState<PackKind | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    preloadSkinGalleryPreviews();
  }, []);

  useEffect(() => {
    if (connected && !cosmetics) {
      void onLoadCosmetics();
    }
  }, [connected, cosmetics, onLoadCosmetics]);

  const effectiveCoins = Math.max(0, cosmetics?.coins ?? coins);
  const effectiveShards = Math.max(0, cosmetics?.shards ?? shards);
  const selectedSkin = cosmetics?.selectedSkin ?? 'aucun';
  const packShop = cosmetics?.packShop ?? null;
  const pendingCount =
    cosmetics?.economy?.pendingPacks.length ?? packShop?.pendingCount ?? 0;

  const entries = useMemo<CosmeticEntryView[]>(() => {
    const raw = cosmetics?.skins ?? [];
    return raw
      .filter((e) => !resolveSkin(e.id).placeholder && e.id !== 'aucun')
      .map((e) => localizeCosmeticEntry(e, locale));
  }, [cosmetics?.skins, locale]);

  const weeklyDealEntry = useMemo(() => {
    const dealId = cosmetics?.weeklyDeal?.skinId;
    if (!dealId) return null;
    return entries.find((e) => e.id === dealId) ?? null;
  }, [entries, cosmetics?.weeklyDeal?.skinId]);

  const counts = useMemo(() => {
    let forSale = 0;
    let affordable = 0;
    let owned = 0;
    for (const entry of entries) {
      if (entry.unlocked) {
        owned += 1;
      } else if (typeof entry.priceCoins === 'number' || typeof entry.priceShards === 'number') {
        forSale += 1;
        const canCoin = typeof entry.priceCoins === 'number' && effectiveCoins >= entry.priceCoins;
        const canShard =
          typeof entry.priceShards === 'number' && effectiveShards >= entry.priceShards;
        if (canCoin || canShard) {
          affordable += 1;
        }
      }
    }
    return { all: entries.length, forSale, affordable, owned };
  }, [entries, effectiveCoins, effectiveShards]);

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (filter === 'owned') return entry.unlocked;
      if (filter === 'for_sale') {
        return (
          !entry.unlocked &&
          (typeof entry.priceCoins === 'number' || typeof entry.priceShards === 'number')
        );
      }
      if (filter === 'affordable') {
        if (entry.unlocked) return false;
        const canCoin = typeof entry.priceCoins === 'number' && effectiveCoins >= entry.priceCoins;
        const canShard =
          typeof entry.priceShards === 'number' && effectiveShards >= entry.priceShards;
        return canCoin || canShard;
      }
      return true;
    });
  }, [entries, filter, effectiveCoins, effectiveShards]);

  const handlePurchase = async (entry: CosmeticEntryView, currency: 'coins' | 'shards') => {
    if (busyId !== null || packBusy !== null || !connected || entry.unlocked) return;
    setFeedback(null);
    onClearError();
    setBusyId(`${entry.id}:${currency}`);
    const res = await onPurchaseSkin(entry.id, currency);
    setBusyId(null);
    if (res.ok) {
      void preloadSkinPack(entry.id);
      setFeedback({
        tone: 'ok',
        text:
          currency === 'shards'
            ? `${t.shop.skinForgedPrefix} ${entry.label} ${t.shop.skinForgedSuffix}`
            : `${t.shop.skinBoughtPrefix} ${entry.label} ${t.shop.skinBoughtSuffix}`,
      });
    } else {
      setFeedback({
        tone: 'err',
        text: res.error ?? t.shop.skinOpErr,
      });
    }
  };

  const handleBuyPack = async (kind: PackKind) => {
    if (!onPurchaseMysteryPack || packBusy !== null || busyId !== null || !connected) return;
    setFeedback(null);
    onClearError();
    setPackBusy(kind);
    const res = await onPurchaseMysteryPack(kind);
    setPackBusy(null);
    if (res.ok) {
      onOpenMysteryPacks?.();
    } else {
      setFeedback({
        tone: 'err',
        text: res.error ?? t.shop.packBuyErr,
      });
    }
  };

  const handleEquip = async (entry: CosmeticEntryView) => {
    if (busyId !== null || packBusy !== null || !connected || !entry.unlocked || entry.id === selectedSkin) return;
    setFeedback(null);
    onClearError();
    setBusyId(entry.id);
    const ok = await onSelectSkin(entry.id);
    setBusyId(null);
    if (ok) {
      setFeedback({
        tone: 'ok',
        text: `${t.shop.skinEquippedPrefix} ${entry.label} ${t.shop.skinEquippedSuffix}`,
      });
    }
  };

  const standardPrice = packShop?.standardPrice ?? 120;
  const standardRemaining = packShop?.dailyShopPacksRemaining ?? 2;
  const epicPrice = packShop?.epicPlusPrice ?? 340;
  const epicRemaining = packShop?.weeklyPrestigePacksRemaining ?? 1;

  return (
    <div className="app-shell">
      <div className="w-full max-w-5xl mx-auto px-2 sm:px-5 py-3.5 sm:py-6 animate-fade-in min-w-0 space-y-4">
        <header className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="hidden lg:inline-flex order-1 btn-secondary min-h-[40px] px-3 rounded-xl text-xs sm:text-sm shrink-0 whitespace-nowrap"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>{t.common.back}</span>
          </button>

          <h1 className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 min-w-0 text-base sm:text-xl font-display font-extrabold text-slate-50 flex items-center gap-2">
            <IconShop className="w-5 h-5 text-amber-300 shrink-0" />
            <span className="truncate">{t.nav.shop}</span>
          </h1>

          <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#151822] border border-amber-400/35"
              aria-label={`${t.shop.coinsBalanceAria} ${effectiveCoins}`}
            >
              <IconCoin className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-sm font-display font-extrabold text-amber-300 tabular-nums">
                {effectiveCoins}
              </span>
            </div>

            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#151822] border border-fuchsia-400/35"
              aria-label={`${t.shop.shardsBalanceAria} ${effectiveShards}`}
            >
              <IconShard className="w-4 h-4 text-fuchsia-300 shrink-0" />
              <span className="text-sm font-display font-extrabold text-fuchsia-300 tabular-nums">
                {effectiveShards}
              </span>
            </div>
          </div>
        </header>

        {!connected && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200"
          >
            {t.profile.offlineReconnecting}
          </div>
        )}

        {/* Navigation segmentée principale (3 onglets) */}
        <div
          className="grid grid-cols-3 gap-1 seg-track"
          role="tablist"
          aria-label={t.shop.sectionsAria}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'skins'}
            data-active={mainTab === 'skins'}
            onClick={() => setMainTab('skins')}
            className="seg-btn min-h-[40px] py-2 px-2 text-xs sm:text-sm"
          >
            {t.shop.tabSkins} ({counts.all})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'packs'}
            data-active={mainTab === 'packs'}
            onClick={() => setMainTab('packs')}
            className="seg-btn min-h-[40px] py-2 px-2 text-xs sm:text-sm flex items-center justify-center gap-1.5"
          >
            <span>{t.shop.tabPacks}</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-[#09121B] text-[0.65rem] font-extrabold leading-none tabular-nums">
                {pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'guide'}
            data-active={mainTab === 'guide'}
            onClick={() => setMainTab('guide')}
            className="seg-btn min-h-[40px] py-2 px-2 text-xs sm:text-sm"
          >
            {t.shop.tabGuide}
          </button>
        </div>

        {(feedback || error) && (
          <div
            role={feedback?.tone === 'err' || error ? 'alert' : 'status'}
            className={[
              'flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-xs sm:text-sm animate-pop-in border',
              feedback?.tone === 'ok'
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                : 'bg-rose-500/12 border-rose-500/35 text-rose-200',
            ].join(' ')}
          >
            <span>{error ?? feedback?.text}</span>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                onClearError();
              }}
              className="shrink-0 underline text-xs hover:text-white cursor-pointer"
            >
              {t.common.close}
            </button>
          </div>
        )}

        {mainTab === 'skins' && (
          <div className="space-y-4">
            {weeklyDealEntry && !weeklyDealEntry.unlocked && (
              <div className="studio-subcard p-3.5 border-amber-400/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-amber-200">
                  {t.shop.weeklyDeal} (-{cosmetics?.weeklyDeal?.discountPercent ?? 20}%) :{' '}
                  <strong className="text-slate-50">{weeklyDealEntry.label}</strong>
                </div>
                {typeof weeklyDealEntry.priceCoins === 'number' && (
                  <button
                    type="button"
                    disabled={
                      !connected ||
                      effectiveCoins < weeklyDealEntry.priceCoins ||
                      busyId !== null ||
                      packBusy !== null
                    }
                    onClick={() => void handlePurchase(weeklyDealEntry, 'coins')}
                    className="btn-primary min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap disabled:opacity-45"
                  >
                    <IconCoin className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">{weeklyDealEntry.priceCoins} {t.common.piecesWord}</span>
                  </button>
                )}
              </div>
            )}

            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[#11131B] border border-white/10"
              role="tablist"
              aria-label={t.shop.filterAria}
            >
              {(
                [
                  ['all', `${t.shop.filterAll} (${counts.all})`],
                  ['for_sale', `${t.shop.filterForSale} (${counts.forSale})`],
                  ['affordable', `${t.shop.filterAffordable} (${counts.affordable})`],
                  ['owned', `${t.shop.filterOwned} (${counts.owned})`],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={filter === tabId}
                  onClick={() => setFilter(tabId)}
                  className={[
                    'px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold transition whitespace-nowrap cursor-pointer text-center',
                    filter === tabId
                      ? 'bg-[#00D4FF]/18 text-[#7CEBFF] border border-[#00D4FF]/40'
                      : 'text-[#8D98A8] hover:text-slate-100 border border-transparent',
                  ].join(' ')}
                >
                  {label}
                </button>
              ))}
            </div>

            {!cosmetics ? (
              <div className="studio-card p-8 text-center text-sm text-[#8D98A8]">
                {t.shop.loadingCatalog}
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="studio-card p-7 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-200">
                  {t.shop.noSkinsMatch}
                </p>
                <p className="text-xs text-[#8D98A8]">
                  {filter === 'affordable'
                    ? t.shop.noSkinsAffordableHint
                    : t.shop.noSkinsDefaultHint}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="btn-secondary min-h-[40px] px-4 rounded-xl text-xs"
                  >
                    {t.shop.showAllSkins}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredEntries.map((entry) => {
                  const def = resolveSkin(entry.id);
                  const isSelected = entry.id === selectedSkin;
                  const isOwned = entry.unlocked;
                  const priceCoins = typeof entry.priceCoins === 'number' ? entry.priceCoins : null;
                  const priceShards = typeof entry.priceShards === 'number' ? entry.priceShards : null;
                  const discountPct = entry.weeklyDiscountPercent ?? 0;
                  const canAffordCoins = priceCoins !== null && effectiveCoins >= priceCoins;
                  const canAffordShards = priceShards !== null && effectiveShards >= priceShards;
                  const isBusyCoins = busyId === `${entry.id}:coins`;
                  const isBusyShards = busyId === `${entry.id}:shards`;
                  const isBusyEquip = busyId === entry.id;
                  const anyBusy = busyId !== null || packBusy !== null;
                  const unlockMeta = entry.unlockLabel ?? `${t.common.levelWord} ${entry.requiredLevel}`;
                  const tierLabel = entry.tier ? tierLabels[entry.tier] : null;

                  return (
                    <article
                      key={entry.id}
                      data-skin={def.id}
                      data-skin-tone={def.faceTone}
                      style={skinProps(entry.id).style}
                      className={[
                        'studio-card p-3.5 flex flex-col gap-2.5 transition',
                        isSelected
                          ? 'border-[#00D4FF]/65 bg-[#121D29]'
                          : !isOwned && discountPct > 0
                            ? 'border-amber-400/55'
                            : '',
                      ].join(' ')}
                    >
                      <div
                        className="skin-preview w-full"
                        data-empty={def.id === 'aucun' ? 'true' : undefined}
                        aria-hidden
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-sm sm:text-base font-display font-bold text-slate-50 truncate">
                            {entry.label}
                          </h3>
                          {!isOwned && discountPct > 0 ? (
                            <span className="text-xs font-extrabold text-amber-300 shrink-0 tabular-nums">
                              -{discountPct}%
                            </span>
                          ) : isOwned ? (
                            <span
                              className={[
                                'text-[0.7rem] font-semibold shrink-0',
                                entry.purchased ? 'text-amber-200' : 'text-emerald-300',
                              ].join(' ')}
                            >
                              {entry.purchased ? t.shop.collectionBadge : t.shop.unlockedBadge}
                            </span>
                          ) : tierLabel ? (
                            <span className="text-[0.68rem] font-semibold text-[#8D98A8] shrink-0">
                              {tierLabel}
                            </span>
                          ) : null}
                        </div>

                        <p className="text-xs text-[#B4BECB] leading-snug line-clamp-2">
                          {entry.hint}
                        </p>

                        <div className="pt-0.5 flex items-center gap-1.5 text-[0.7rem] text-[#8D98A8]">
                          {isOwned ? (
                            <IconCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                          ) : entry.altUnlock ? (
                            <IconTrophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          ) : (
                            <IconLock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {isOwned
                              ? entry.purchased
                                ? t.shop.obtainedInShop
                                : entry.requiredLevel <= 1 && !entry.altUnlock && !entry.achievementId
                                  ? t.shop.includedFromStart
                                  : `${t.shop.unlockedBadge} · ${unlockMeta}`
                              : unlockMeta}
                          </span>
                        </div>
                      </div>

                      <div className="pt-0.5 space-y-2">
                        {isOwned ? (
                          isSelected ? (
                            <button
                              type="button"
                              disabled
                              className="w-full min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-[#00D4FF]/15 border border-[#00D4FF]/55 text-[#7CEBFF] flex items-center justify-center gap-1.5 cursor-default"
                            >
                              <IconCheck className="w-4 h-4 shrink-0" />
                              <span>{t.common.equipped}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!connected || anyBusy}
                              onClick={() => void handleEquip(entry)}
                              className="btn-secondary w-full min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-45"
                            >
                              {isBusyEquip ? t.common.applying : t.common.equip}
                            </button>
                          )
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {priceCoins !== null && (
                              <button
                                type="button"
                                disabled={!connected || !canAffordCoins || anyBusy}
                                onClick={() => void handlePurchase(entry, 'coins')}
                                className={
                                  canAffordCoins
                                    ? 'btn-primary min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap'
                                    : 'min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#1A1E29] border border-white/10 text-[#8D98A8] flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap'
                                }
                              >
                                <IconCoin className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                                <span className="tabular-nums">
                                  {isBusyCoins ? t.shop.buying : `${priceCoins} ${t.common.piecesWord}`}
                                </span>
                                {discountPct > 0 && typeof entry.basePriceCoins === 'number' && (
                                  <span className="line-through opacity-60 text-[0.65rem] tabular-nums">
                                    {entry.basePriceCoins}
                                  </span>
                                )}
                              </button>
                            )}

                            {priceShards !== null && (
                              <button
                                type="button"
                                disabled={!connected || !canAffordShards || anyBusy}
                                onClick={() => void handlePurchase(entry, 'shards')}
                                className={
                                  canAffordShards
                                    ? 'min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold bg-fuchsia-500/20 border border-fuchsia-400/55 text-fuchsia-100 hover:bg-fuchsia-500/30 transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer'
                                    : 'min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#1A1E29] border border-white/10 text-[#8D98A8] flex items-center justify-center gap-1.5 cursor-not-allowed whitespace-nowrap'
                                }
                              >
                                <IconShard className="w-3.5 h-3.5 shrink-0 text-fuchsia-300" />
                                <span className="tabular-nums">
                                  {isBusyShards ? t.shop.forging : `${t.shop.forgeAction} · ${priceShards}`}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {mainTab === 'packs' && (
          <div className="space-y-4">
            <section className="studio-hero p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-display font-bold text-slate-50 flex items-center gap-2">
                    <IconPack className="w-4 h-4 text-[#00D4FF] shrink-0" />
                    <span>{t.shop.packsTitle}</span>
                  </h2>
                  <p className="text-xs text-[#B4BECB] mt-0.5 tabular-nums">
                    {t.shop.packsOddsHint}
                  </p>
                </div>

                {onOpenMysteryPacks && (
                  <button
                    type="button"
                    onClick={onOpenMysteryPacks}
                    className={
                      pendingCount > 0
                        ? 'btn-primary min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap'
                        : 'btn-secondary min-h-[40px] px-3.5 rounded-xl text-xs whitespace-nowrap'
                    }
                  >
                    <IconPack className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">
                      {pendingCount > 0
                        ? `${t.shop.openMyPacks} (${pendingCount})`
                        : t.shop.noPendingPacks}
                    </span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="studio-subcard p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-display font-bold text-slate-50">
                      {t.shop.buyStandardBtn}
                    </div>
                    <p className="text-xs text-[#8D98A8] leading-snug">
                      {t.shop.standardPackDesc}
                    </p>
                    <div className="text-[0.7rem] text-[#7CEBFF] font-semibold tabular-nums">
                      {t.shop.dailyLimitLabel}: {standardRemaining}/{packShop?.maxDailyShopPacks ?? 2} {t.shop.remainingTodaySuffix}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={
                      !connected ||
                      !onPurchaseMysteryPack ||
                      packBusy !== null ||
                      busyId !== null ||
                      standardRemaining <= 0 ||
                      effectiveCoins < standardPrice ||
                      pendingCount >= (packShop?.maxPendingPacks ?? 20)
                    }
                    onClick={() => void handleBuyPack('standard')}
                    className="btn-primary w-full min-h-[42px] px-4 rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-45"
                  >
                    <IconCoin className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">
                      {packBusy === 'standard'
                        ? t.shop.buying
                        : standardRemaining <= 0
                          ? t.shop.soldOutToday
                          : `${t.shop.buyAction} · ${standardPrice} ${t.common.piecesWord}`}
                    </span>
                  </button>
                </div>

                <div className="studio-subcard p-4 border-violet-400/35 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-display font-bold text-violet-200">
                      {t.shop.buyEpicBtn}
                    </div>
                    <p className="text-xs text-[#8D98A8] leading-snug">
                      {t.shop.epicPackDesc}
                    </p>
                    <div className="text-[0.7rem] text-violet-300 font-semibold tabular-nums">
                      {t.shop.weeklyOfferLabel}: {epicRemaining}/{packShop?.maxWeeklyPrestigePacks ?? 1} {t.shop.remainingWeekSuffix}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={
                      !connected ||
                      !onPurchaseMysteryPack ||
                      packBusy !== null ||
                      busyId !== null ||
                      epicRemaining <= 0 ||
                      effectiveCoins < epicPrice ||
                      pendingCount >= (packShop?.maxPendingPacks ?? 20)
                    }
                    onClick={() => void handleBuyPack('epic_plus')}
                    className="btn-primary w-full min-h-[42px] px-4 rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-45"
                  >
                    <IconCoin className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">
                      {packBusy === 'epic_plus'
                        ? t.shop.buying
                        : epicRemaining <= 0
                          ? t.shop.soldOutWeek
                          : `${t.shop.buyAction} · ${epicPrice} ${t.common.piecesWord}`}
                    </span>
                  </button>
                </div>
              </div>
            </section>

            <section className="studio-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-display font-bold text-fuchsia-200 flex items-center gap-2">
                  <IconShard className="w-4 h-4 text-fuchsia-300 shrink-0" />
                  <span>{t.shop.forgeTitle}</span>
                </h3>
                <p className="text-xs text-[#B4BECB] leading-relaxed">
                  {t.shop.forgeBodyPrefix} ({effectiveShards}) {t.shop.forgeBodySuffix}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFilter('for_sale');
                  setMainTab('skins');
                }}
                className="btn-secondary min-h-[38px] px-3.5 rounded-xl text-xs text-fuchsia-200 border-fuchsia-400/35 shrink-0"
              >
                {t.shop.viewForgeableBtn}
              </button>
            </section>
          </div>
        )}

        {mainTab === 'guide' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <section className="studio-card p-4 space-y-2">
              <h2 className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                <IconCoin className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{t.shop.earnCoinsTitle}</span>
              </h2>
              <ul className="space-y-1.5 text-xs text-[#B4BECB]">
                <li className="flex justify-between gap-2">
                  <span>{t.shop.earnOnlineWin}</span>
                  <span className="font-bold text-amber-300 tabular-nums">{t.shop.rewardOnlineWinVal}</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>{t.shop.earnDumpAll}</span>
                  <span className="font-bold text-amber-300 tabular-nums">{t.shop.rewardDumpAllVal}</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>{t.shop.earnSpecialBonus}</span>
                  <span className="font-bold text-amber-300 tabular-nums">{t.shop.rewardSpecialVal}</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>{t.shop.earnSoloWin}</span>
                  <span className="font-bold text-amber-300 tabular-nums">{t.shop.rewardSoloVal}</span>
                </li>
              </ul>
            </section>

            <section className="studio-card p-4 space-y-2">
              <h2 className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                <IconGift className="w-4 h-4 text-[#00D4FF] shrink-0" />
                <span>{t.shop.dailyPacksTitle}</span>
              </h2>
              <ul className="space-y-1.5 text-xs text-[#B4BECB] leading-relaxed">
                <li>{t.shop.dailyPackBullet1}</li>
                <li>{t.shop.dailyPackBullet2}</li>
                <li>{t.shop.dailyPackBullet3}</li>
              </ul>
            </section>

            <section className="studio-card p-4 space-y-2 md:col-span-2">
              <h2 className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                <IconTrophy className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{t.shop.streakSkinsTitle}</span>
              </h2>
              <p className="text-xs text-[#B4BECB] leading-relaxed">
                {t.shop.streakSkinsIntro}{' '}
                <strong className="text-teal-300">{t.shop.streakSkin3}</strong>,{' '}
                <strong className="text-amber-300">{t.shop.streakSkin7}</strong>,{' '}
                <strong className="text-orange-300">{t.shop.streakSkin14}</strong>.
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
