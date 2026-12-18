import { useEffect, useMemo, useState } from 'react';
import type { CosmeticCatalogueAck, CosmeticEntryView, PackKind } from '../types';
import { resolveSkin, skinProps } from '../utils/skins';
import { preloadSkinGalleryPreviews, preloadSkinPack } from '../utils/skinPreloader';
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

const TIER_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Palier I',
  2: 'Palier II',
  3: 'Palier III',
};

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
    return raw.filter((e) => !resolveSkin(e.id).placeholder && e.id !== 'aucun');
  }, [cosmetics?.skins]);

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
            ? `Skin « ${entry.label} » forgé avec vos Éclats !`
            : `Skin « ${entry.label} » acheté ! Vous pouvez maintenant l’équiper.`,
      });
    } else {
      setFeedback({
        tone: 'err',
        text: res.error ?? 'Impossible de finaliser cette opération.',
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
        text: res.error ?? 'Impossible d’acheter ce paquet pour le moment.',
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
        text: `Skin « ${entry.label} » équipé pour vos prochaines parties.`,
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
            <span>Retour</span>
          </button>

          <h1 className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 min-w-0 text-base sm:text-xl font-display font-extrabold text-slate-50 flex items-center gap-2">
            <IconShop className="w-5 h-5 text-amber-300 shrink-0" />
            <span className="truncate">Boutique</span>
          </h1>

          <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#151822] border border-amber-400/35"
              aria-label={`Solde : ${effectiveCoins} pièces d'or`}
            >
              <IconCoin className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-sm font-display font-extrabold text-amber-300 tabular-nums">
                {effectiveCoins}
              </span>
            </div>

            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#151822] border border-fuchsia-400/35"
              aria-label={`Solde : ${effectiveShards} Éclats`}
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
            Hors ligne — reconnexion au serveur en cours…
          </div>
        )}

        {/* Navigation segmentée principale (3 onglets) */}
        <div
          className="grid grid-cols-3 gap-1 seg-track"
          role="tablist"
          aria-label="Sections de la boutique"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'skins'}
            data-active={mainTab === 'skins'}
            onClick={() => setMainTab('skins')}
            className="seg-btn min-h-[40px] py-2 px-2 text-xs sm:text-sm"
          >
            Skins ({counts.all})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === 'packs'}
            data-active={mainTab === 'packs'}
            onClick={() => setMainTab('packs')}
            className="seg-btn min-h-[40px] py-2 px-2 text-xs sm:text-sm flex items-center justify-center gap-1.5"
          >
            <span>Paquets &amp; Forge</span>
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
            Infos &amp; Gains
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
              Fermer
            </button>
          </div>
        )}

        {mainTab === 'skins' && (
          <div className="space-y-4">
            {weeklyDealEntry && !weeklyDealEntry.unlocked && (
              <div className="studio-subcard p-3.5 border-amber-400/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-amber-200">
                  Offre de la semaine (-{cosmetics?.weeklyDeal?.discountPercent ?? 20}%) :{' '}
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
                    <span className="tabular-nums">{weeklyDealEntry.priceCoins} pièces</span>
                  </button>
                )}
              </div>
            )}

            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[#11131B] border border-white/10"
              role="tablist"
              aria-label="Filtrer les skins"
            >
              {(
                [
                  ['all', `Tous (${counts.all})`],
                  ['for_sale', `À débloquer (${counts.forSale})`],
                  ['affordable', `Abordables (${counts.affordable})`],
                  ['owned', `Possédés (${counts.owned})`],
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
                Chargement du catalogue de skins…
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="studio-card p-7 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-200">
                  Aucun skin ne correspond à ce filtre pour le moment.
                </p>
                <p className="text-xs text-[#8D98A8]">
                  {filter === 'affordable'
                    ? 'Remportez des parties, ouvrez votre cadeau quotidien ou des Paquets Mystères pour accumuler pièces et Éclats.'
                    : 'Consultez l’onglet Tous pour parcourir la collection complète.'}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="btn-secondary min-h-[40px] px-4 rounded-xl text-xs"
                  >
                    Afficher tous les skins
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
                  const unlockMeta = entry.unlockLabel ?? `Niveau ${entry.requiredLevel}`;
                  const tierLabel = entry.tier ? TIER_LABELS[entry.tier] : null;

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
                              {entry.purchased ? 'Collection' : 'Débloqué'}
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
                                ? 'Obtenu en boutique, forge ou paquet'
                                : entry.requiredLevel <= 1 && !entry.altUnlock && !entry.achievementId
                                  ? 'Inclus dès le départ'
                                  : `Débloqué · ${unlockMeta}`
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
                              <span>Équipé</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!connected || anyBusy}
                              onClick={() => void handleEquip(entry)}
                              className="btn-secondary w-full min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-45"
                            >
                              {isBusyEquip ? 'Application…' : 'Équiper'}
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
                                  {isBusyCoins ? 'Achat…' : `${priceCoins} pièces`}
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
                                  {isBusyShards ? 'Forge…' : `Forger · ${priceShards}`}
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
                    <span>Paquets Mystères</span>
                  </h2>
                  <p className="text-xs text-[#B4BECB] mt-0.5 tabular-nums">
                    4 taps par palier (réinitialisés à chaque montée) · Rare 50% · Super Rare 28% · Épique 15% · Mythique 5% · Légendaire 2%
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
                        ? `Ouvrir mes paquets (${pendingCount})`
                        : 'Aucun paquet en attente'}
                    </span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="studio-subcard p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-display font-bold text-slate-50">
                      Paquet Mystère Standard
                    </div>
                    <p className="text-xs text-[#8D98A8] leading-snug">
                      De Rare à Légendaire · Contient pièces, XP, Éclats et skins/cosmétiques.
                    </p>
                    <div className="text-[0.7rem] text-[#7CEBFF] font-semibold tabular-nums">
                      Limite quotidienne : {standardRemaining}/{packShop?.maxDailyShopPacks ?? 2} restant aujourd’hui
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
                        ? 'Achat…'
                        : standardRemaining <= 0
                          ? 'Épuisé aujourd’hui'
                          : `Acheter · ${standardPrice} pièces`}
                    </span>
                  </button>
                </div>

                <div className="studio-subcard p-4 border-violet-400/35 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-display font-bold text-violet-200">
                      Paquet Mystère Épique+
                    </div>
                    <p className="text-xs text-[#8D98A8] leading-snug">
                      Épique minimum garanti · Hautes chances de skins complets et d’Éclats.
                    </p>
                    <div className="text-[0.7rem] text-violet-300 font-semibold tabular-nums">
                      Offre hebdomadaire : {epicRemaining}/{packShop?.maxWeeklyPrestigePacks ?? 1} restant cette semaine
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
                        ? 'Achat…'
                        : epicRemaining <= 0
                          ? 'Épuisé cette semaine'
                          : `Acheter · ${epicPrice} pièces`}
                    </span>
                  </button>
                </div>
              </div>
            </section>

            <section className="studio-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-display font-bold text-fuchsia-200 flex items-center gap-2">
                  <IconShard className="w-4 h-4 text-fuchsia-300 shrink-0" />
                  <span>Forge aux Éclats</span>
                </h3>
                <p className="text-xs text-[#B4BECB] leading-relaxed">
                  Vos Éclats ({effectiveShards}) proviennent des Paquets Mystères, des doublons convertis et du Cadeau quotidien. Utilisez-les depuis l’onglet Skins pour forger n’importe quel skin verrouillé.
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
                Voir les skins forgeables
              </button>
            </section>
          </div>
        )}

        {mainTab === 'guide' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <section className="studio-card p-4 space-y-2">
              <h2 className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                <IconCoin className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Gagner des pièces</span>
              </h2>
              <ul className="space-y-1.5 text-xs text-[#B4BECB]">
                <li className="flex justify-between gap-2">
                  <span>Victoire en ligne</span>
                  <span className="font-bold text-amber-300 tabular-nums">+20 pièces</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>Victoire par Tout déposer</span>
                  <span className="font-bold text-amber-300 tabular-nums">+5 bonus</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>Triple 7 / Kora / Rafale / Carnage</span>
                  <span className="font-bold text-amber-300 tabular-nums">+10 bonus</span>
                </li>
                <li className="flex justify-between gap-2">
                  <span>Victoire solo face aux robots</span>
                  <span className="font-bold text-amber-300 tabular-nums">+5 (5/jour max)</span>
                </li>
              </ul>
            </section>

            <section className="studio-card p-4 space-y-2">
              <h2 className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                <IconGift className="w-4 h-4 text-[#00D4FF] shrink-0" />
                <span>Cadeau quotidien &amp; Paquets</span>
              </h2>
              <ul className="space-y-1.5 text-xs text-[#B4BECB] leading-relaxed">
                <li>• Cadeau quotidien gratuit chaque jour : pièces (≤ 100), Éclats (≤ 50) ou paquets sans répétition directe.</li>
                <li>• Méga Paquet garanti tous les 7 jours de cadeaux quotidiens.</li>
                <li>• Paquets du jour en jouant : 1re, 3e et 6e victoires + 3/3 défis quotidiens.</li>
              </ul>
            </section>

            <section className="studio-card p-4 space-y-2 md:col-span-2">
              <h2 className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                <IconTrophy className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Skins exclusifs de série active</span>
              </h2>
              <p className="text-xs text-[#B4BECB] leading-relaxed">
                Disputez au moins une partie par jour pour débloquer les apparences de fidélité :{' '}
                <strong className="text-teal-300">Aurore Boréale (3 jours)</strong>,{' '}
                <strong className="text-amber-300">Cosmos Doré (7 jours)</strong> et{' '}
                <strong className="text-orange-300">Phénix Impérial (14 jours)</strong>.
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
