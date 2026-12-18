import { useEffect, useState } from 'react';
import type { CosmeticEntryView } from '../types';
import { resolveSkin, skinProps } from '../utils/skins';
import {
  allSkinPackManifest,
  downloadAllSkinPacks,
  getLocalSkinCacheStatus,
  preloadSkinGalleryPreviews,
  type LocalSkinCacheStatus,
} from '../utils/skinPreloader';
import { isNativePlatform } from '../utils/native';
import { IconCheck, IconCoin, IconLock, IconShop, IconTrophy } from './Icons';

export interface SkinGalleryProps {
  entries: CosmeticEntryView[];
  selectedId: string;
  level: number;
  coins?: number;
  ownedOnly?: boolean;
  onSelect: (id: string) => Promise<boolean>;
  onOpenShop?: () => void;
}

type SkinFilter = 'all' | 'unlocked' | 'locked';

export function SkinGallery({
  entries,
  selectedId,
  level,
  coins = 0,
  ownedOnly = false,
  onSelect,
  onOpenShop,
}: SkinGalleryProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SkinFilter>('all');
  const [cacheStatus, setCacheStatus] = useState<LocalSkinCacheStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);

  const isNative = isNativePlatform();

  useEffect(() => {
    preloadSkinGalleryPreviews();
    if (isNative) return;
    let cancelled = false;
    void getLocalSkinCacheStatus().then((status) => {
      if (!cancelled) setCacheStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [isNative]);

  const visibleEntries = entries.filter((e) => {
    if (resolveSkin(e.id).placeholder) return false;
    if (ownedOnly) return e.unlocked;
    return true;
  });
  if (visibleEntries.length === 0) return null;

  const unlockedCount = visibleEntries.filter((e) => e.unlocked).length;
  const lockedCount = visibleEntries.length - unlockedCount;
  const filteredEntries = ownedOnly
    ? visibleEntries
    : visibleEntries.filter((entry) => {
        if (filter === 'unlocked') return entry.unlocked;
        if (filter === 'locked') return !entry.unlocked;
        return true;
      });

  const handleSelect = async (entry: CosmeticEntryView) => {
    if (!entry.unlocked || busyId !== null || entry.id === selectedId) return;
    setBusyId(entry.id);
    await onSelect(entry.id);
    setBusyId(null);
  };

  const manifest = allSkinPackManifest();
  const packCount = manifest.packs.length;
  const fallbackTotal = manifest.allUrls.length;

  const handleDownloadAll = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadProgress({ completed: 0, total: cacheStatus?.total ?? fallbackTotal });
    try {
      const result = await downloadAllSkinPacks((progress) => {
        setDownloadProgress(progress);
      });
      const updated = await getLocalSkinCacheStatus();
      setCacheStatus(
        updated.cached >= result.cached
          ? updated
          : {
              cached: result.cached,
              total: result.total,
              complete: result.total > 0 && result.cached >= result.total,
            },
      );
    } finally {
      setDownloading(false);
    }
  };

  const totalAssets = downloadProgress?.total ?? cacheStatus?.total ?? fallbackTotal;
  const cachedAssets = cacheStatus?.cached ?? 0;
  const isComplete = Boolean(cacheStatus?.complete);
  const progressPct =
    downloading && downloadProgress && downloadProgress.total > 0
      ? Math.round((downloadProgress.completed / downloadProgress.total) * 100)
      : 0;

  return (
    <section className="mt-1 space-y-3">
      {ownedOnly ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/8 px-3.5 py-2.5 text-xs overflow-hidden">
          <span className="text-slate-200 min-w-0 leading-relaxed">
            Vos skins acquis ({visibleEntries.length}). Débloquez-en davantage via la boutique, les Paquets Mystères ou la Forge.
          </span>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0 min-w-0">
            {onOpenShop && (
              <button
                type="button"
                onClick={onOpenShop}
                className="btn-primary inline-flex items-center gap-1.5 min-h-[34px] max-w-full px-3 py-1.5 rounded-lg text-xs font-bold text-left leading-tight"
              >
                <IconShop className="w-3.5 h-3.5 shrink-0" />
                <span>Obtenir plus de skins en Boutique</span>
              </button>
            )}
<<<<<<< HEAD
            {!isNative && (
              <button
                type="button"
                onClick={() => void handleDownloadAll()}
                disabled={downloading}
                className={[
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.72rem] font-semibold transition min-h-[34px] max-w-full whitespace-nowrap',
                  isComplete
                    ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                    : 'border border-[#00D4FF]/40 bg-[#00D4FF]/12 text-[#7CEBFF]',
                  downloading ? 'opacity-65 cursor-wait' : 'cursor-pointer',
                ].join(' ')}
              >
                {isComplete && !downloading && <IconCheck className="w-3.5 h-3.5 shrink-0" />}
                <span>
                  {downloading
                    ? `${progressPct}%`
                    : isComplete
                      ? 'Cache prêt'
                      : `Précharger (${cachedAssets}/${totalAssets})`}
                </span>
              </button>
            )}
=======
            <button
              type="button"
              onClick={() => void handleDownloadAll()}
              disabled={downloading}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.72rem] font-semibold transition min-h-[34px] max-w-full whitespace-nowrap',
                isComplete
                  ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  : 'border border-[#00D4FF]/40 bg-[#00D4FF]/12 text-[#7CEBFF]',
                downloading ? 'opacity-65 cursor-wait' : 'cursor-pointer',
              ].join(' ')}
            >
              {isComplete && !downloading && <IconCheck className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {downloading
                  ? `${progressPct}%`
                  : isComplete
                    ? 'Cache prêt'
                    : `Précharger (${cachedAssets}/${totalAssets})`}
              </span>
            </button>
>>>>>>> ee164e658cf78c44c994682df168660dca680275
          </div>
        </div>
      ) : (
        <>
          {!isNative && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#151822]/90 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100">
                  Téléchargement hors ligne des skins
                </div>
                <div className="text-[0.72rem] text-[#8D98A8]">
                  {downloading && downloadProgress
                    ? `Mise en cache des textures… ${downloadProgress.completed} / ${downloadProgress.total}`
                    : isComplete
                      ? `Les ${packCount} packs (${totalAssets} cartes et plateaux) sont stockés localement.`
                      : `Préchargez les ${packCount} packs (${cachedAssets}/${totalAssets} en cache) pour supprimer tout délai.`}
                </div>
                {downloading && (
                  <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#00D4FF] transition-[width] duration-150"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleDownloadAll()}
                disabled={downloading}
                className={[
                  'shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  isComplete
                    ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20'
                    : 'border border-[#00D4FF]/45 bg-[#00D4FF]/15 text-[#7CEBFF] hover:bg-[#00D4FF]/25',
                  downloading ? 'opacity-65 cursor-wait' : 'cursor-pointer',
                ].join(' ')}
              >
                {isComplete && !downloading && <IconCheck className="w-3.5 h-3.5 shrink-0" />}
                <span>
                  {downloading
                    ? `${progressPct}%`
                    : isComplete
                      ? 'Tous les skins téléchargés'
                      : 'Télécharger tous les skins'}
                </span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#8D98A8]">
              Débloquez les skins en jouant ou achetez-les en boutique ({coins} pièces).
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenShop && (
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="btn-secondary min-h-[32px] px-2.5 py-1 rounded-lg text-[0.72rem] whitespace-nowrap"
                >
                  <IconShop className="w-3.5 h-3.5 text-amber-300" />
                  <span>Ouvrir la boutique</span>
                </button>
              )}
              <div className="inline-flex rounded-lg border border-white/10 bg-[#151822] p-0.5">
                {(
                  [
                    ['all', `Tous (${visibleEntries.length})`],
                    ['unlocked', `Débloqués (${unlockedCount})`],
                    ['locked', `À débloquer (${lockedCount})`],
                  ] as const
                ).map(([id, text]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={[
                      'px-2.5 py-1 rounded-md text-[0.72rem] font-medium transition cursor-pointer',
                      filter === id
                        ? 'bg-[#00D4FF]/15 text-[#7CEBFF]'
                        : 'text-[#8D98A8] hover:text-slate-200',
                    ].join(' ')}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      <div className="skin-gallery">
        {filteredEntries.map((entry) => {
          const def = resolveSkin(entry.id);
          const tier = entry.tier ?? def.tier ?? 1;
          const isSelected = entry.id === selectedId;
          const locked = !entry.unlocked;
          return (
            <button
              key={entry.id}
              type="button"
              className="skin-card"
              aria-disabled={locked || undefined}
              aria-pressed={isSelected}
              onClick={() => void handleSelect(entry)}
              {...skinProps(entry.id)}
            >
              <span
                className="skin-preview"
                data-empty={def.id === 'aucun' ? 'true' : undefined}
                aria-hidden
              />
              {tier === 2 && (
                <span className="skin-card__tier skin-card__tier--mythic">Mythique</span>
              )}
              {tier === 3 && (
                <span className="skin-card__tier skin-card__tier--legendary">Légendaire</span>
              )}

              <span className="skin-card__label">{entry.label}</span>
              <span className="skin-card__hint">{entry.hint}</span>

              {locked ? (
                <span className="skin-card__lock inline-flex items-start gap-1 text-amber-200/90">
                  {entry.altUnlock ? (
                    <IconTrophy className="w-3 h-3 shrink-0 mt-0.5 text-amber-300" />
                  ) : (
                    <IconLock className="w-3 h-3 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-tight">
                    {typeof entry.priceCoins === 'number'
                      ? `${entry.priceCoins} pièces${typeof entry.priceShards === 'number' ? ` · ${entry.priceShards} Éclats` : ''} · ${entry.unlockLabel ?? 'Boutique · Paquets · Forge'}`
                      : (entry.unlockLabel ?? `Niv. ${entry.requiredLevel} (vous : ${level})`)}
                  </span>
                </span>
              ) : (
                <span className="skin-card__lock inline-flex items-center justify-between gap-2 text-[#00D4FF]">
                  <span>{busyId === entry.id ? '…' : isSelected ? 'Équipé' : 'Équiper'}</span>
                  {entry.purchased ? (
                    <span className="inline-flex items-center gap-1 text-[0.65rem] text-amber-200 truncate">
                      <IconCoin className="w-3 h-3 shrink-0" />
                      <span>Acheté</span>
                    </span>
                  ) : entry.altUnlock ? (
                    <span className="text-[0.65rem] text-[#8D98A8] truncate">
                      {entry.altUnlock.badge}
                    </span>
                  ) : null}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
