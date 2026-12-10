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
import { IconCheck, IconLock } from './Icons';

export interface SkinGalleryProps {
  entries: CosmeticEntryView[];
  selectedId: string;
  level: number;
  onSelect: (id: string) => Promise<boolean>;
}

export function SkinGallery({ entries, selectedId, level, onSelect }: SkinGalleryProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cacheStatus, setCacheStatus] = useState<LocalSkinCacheStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    preloadSkinGalleryPreviews();
    let cancelled = false;
    void getLocalSkinCacheStatus().then((status) => {
      if (!cancelled) setCacheStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleEntries = entries.filter((e) => !resolveSkin(e.id).placeholder);
  if (visibleEntries.length === 0) return null;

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
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#151822]/90 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-100">
            Téléchargement hors ligne des skins
          </div>
          <div className="text-[0.72rem] text-[#8D98A8]">
            {downloading && downloadProgress
              ? `Mise en cache des textures… ${downloadProgress.completed} / ${downloadProgress.total}`
              : isComplete
                ? `Les ${packCount} packs (${totalAssets} cartes et plateaux) sont stockés localement pour un affichage instantané.`
                : `Préchargez les ${packCount} packs (${cachedAssets}/${totalAssets} en cache) pour supprimer tout délai au premier coup.`}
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

      <div className="skin-gallery">
        {visibleEntries.map((entry) => {
          const def = resolveSkin(entry.id);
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
              <span className="skin-preview" data-empty={def.ext ? undefined : 'true'} aria-hidden />

              <span className="skin-card__label">{entry.label}</span>
              <span className="skin-card__hint">{entry.hint}</span>

              {locked ? (
                <span className="skin-card__lock inline-flex items-center gap-1">
                  <IconLock className="w-3 h-3 shrink-0" />
                  <span>
                    Niv. {entry.requiredLevel} (vous : {level})
                  </span>
                </span>
              ) : (
                <span className="skin-card__lock text-[#00D4FF]">
                  {busyId === entry.id ? '…' : isSelected ? 'Équipé' : 'Équiper'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
