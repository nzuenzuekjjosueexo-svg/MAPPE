/**
 * Préchargeur mémoire + Cache Storage pour les packs de skins et avatars.
 *
 * Chaque skin non-défaut comprend 30 fichiers (`table.svg`, `back.svg`, et 28
 * faces `faces/{suit}-{rank}.png`). En les décodant via `img.decode()` et en
 * conservant une référence forte aux `HTMLImageElement` chargées, le passage
 * main → table et les cartes adverses ne déclenchent aucun décodage asynchrone.
 */

import { RANKS, SUITS } from '../types';
import { SKIN_CACHE_NAME, requestSwCacheSkinPack } from '../pwa';
import { isNativePlatform } from './native';
import { SKINS, cardFaceUrl, resolveSkin, skinAssetUrl, type SkinId } from './skins';

export interface SkinPackManifestEntry {
  skinId: SkinId;
  label: string;
  urls: string[];
}

export interface LocalSkinCacheStatus {
  cached: number;
  total: number;
  complete: boolean;
}

export interface PreloadSkinOptions {
  /** URLs à décoder en premier (ex. les cartes actuellement en main). */
  priorityUrls?: readonly string[];
  /** Inclure les 28 faces individuelles (défaut : `true`). */
  includeFaces?: boolean;
  /** Demander aussi au service worker de persister le pack en Cache Storage. */
  notifySw?: boolean;
}

const PRELOAD_BATCH_SIZE = 8;
const MAX_RETAINED_IMAGES = 75;

const retainedImages = new Map<string, HTMLImageElement>();
const readyUrls = new Set<string>();
const inFlight = new Map<string, Promise<boolean>>();
const readyListeners = new Map<string, Set<() => void>>();

let activeDownloadAll: Promise<{ cached: number; total: number }> | null = null;

function notifyReady(url: string): void {
  const listeners = readyListeners.get(url);
  if (!listeners) return;
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      /* Isoler chaque abonné. */
    }
  }
}

export function isAssetReady(url: string | null | undefined): boolean {
  if (!url) return false;
  return readyUrls.has(url);
}

export function markAssetReady(url: string | null | undefined): void {
  if (!url) return;
  if (readyUrls.has(url)) return;
  readyUrls.add(url);
  notifyReady(url);
}

export function subscribeAssetReady(
  url: string | null | undefined,
  listener: () => void,
): () => void {
  if (!url) return () => {};
  let set = readyListeners.get(url);
  if (!set) {
    set = new Set();
    readyListeners.set(url, set);
  }
  set.add(listener);
  return () => {
    const current = readyListeners.get(url);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) readyListeners.delete(url);
  };
}

/** Retourne toutes les URLs statiques d'un skin (`table`, `back`, + 28 faces). */
export function allSkinAssetUrls(
  skinId: string | null | undefined,
  opts?: { includeFaces?: boolean },
): string[] {
  const skin = resolveSkin(skinId);
  if (!skin.ext) return [];

  const urls: string[] = [];
  const tableUrl = skinAssetUrl(skin.id, 'table');
  const backUrl = skinAssetUrl(skin.id, 'back');
  if (tableUrl) urls.push(tableUrl);
  if (backUrl) urls.push(backUrl);

  if (skin.faces && opts?.includeFaces !== false) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const face = cardFaceUrl(skin.id, `${suit}-${rank}`);
        if (face) urls.push(face);
      }
    }
  }

  return urls;
}

/** Manifeste complet de tous les packs illustrés. */
export function allSkinPackManifest(): {
  packs: SkinPackManifestEntry[];
  allUrls: string[];
} {
  const packs: SkinPackManifestEntry[] = [];
  const seen = new Set<string>();
  const allUrls: string[] = [];

  for (const skin of SKINS) {
    if (!skin.ext || skin.placeholder) continue;
    const urls = allSkinAssetUrls(skin.id, { includeFaces: true });
    packs.push({ skinId: skin.id, label: skin.label, urls });
    for (const url of urls) {
      if (!seen.has(url)) {
        seen.add(url);
        allUrls.push(url);
      }
    }
  }

  return { packs, allUrls };
}

/** Fusionne URLs prioritaires et pack complet sans doublon, en gardant l'ordre. */
export function orderUrlsWithPriority(
  baseUrls: readonly string[],
  priorityUrls?: readonly string[],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  if (priorityUrls) {
    for (const url of priorityUrls) {
      if (url && !seen.has(url)) {
        seen.add(url);
        ordered.push(url);
      }
    }
  }
  for (const url of baseUrls) {
    if (url && !seen.has(url)) {
      seen.add(url);
      ordered.push(url);
    }
  }
  return ordered;
}

/**
 * Charge, décode (`img.decode()`) et retient en mémoire une image afin qu'elle
 * se peigne de manière synchrone dès l'insertion d'un nœud `<img />`.
 */
export function preloadAssetUrl(url: string | null | undefined): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  if (readyUrls.has(url)) {
    const existingImg = retainedImages.get(url);
    if (existingImg) {
      retainedImages.delete(url);
      retainedImages.set(url, existingImg);
    }
    return Promise.resolve(true);
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(false);
  }

  const existing = inFlight.get(url);
  if (existing) return existing;

  const task = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.decoding = 'async';

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      inFlight.delete(url);
      if (ok && img.naturalWidth > 0) {
        if (retainedImages.has(url)) {
          retainedImages.delete(url);
        } else if (retainedImages.size >= MAX_RETAINED_IMAGES) {
          const oldestUrl = retainedImages.keys().next().value;
          if (oldestUrl !== undefined) {
            retainedImages.delete(oldestUrl);
            readyUrls.delete(oldestUrl);
          }
        }
        retainedImages.set(url, img);
        markAssetReady(url);
        resolve(true);
      } else {
        resolve(false);
      }
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .catch(() => {
            /* Certaines images SVG simples n'ont pas besoin d'un decode bitmap distinct. */
          })
          .finally(() => finish(true));
      } else {
        finish(true);
      }
    };
    img.onerror = () => finish(false);
    img.src = url;
  });

  inFlight.set(url, task);
  return task;
}

async function runInBatches<T>(
  items: readonly T[],
  batchSize: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    await Promise.all(slice.map(worker));
  }
}

const swRequestedPacks = new Set<string>();

/** Précharge et décode un pack de skin complet (plateau, dos et 28 faces). */
export async function preloadSkinPack(
  skinId: string | null | undefined,
  opts?: PreloadSkinOptions,
): Promise<void> {
  const skin = resolveSkin(skinId);
  const includeFaces = opts?.includeFaces !== false;
  const baseUrls = allSkinAssetUrls(skin.id, { includeFaces });
  if (baseUrls.length === 0) return;

  const ordered = orderUrlsWithPriority(baseUrls, opts?.priorityUrls);
  const packKey = `${skin.id}:${includeFaces ? 'full' : 'common'}`;
  if (opts?.notifySw !== false && !swRequestedPacks.has(packKey)) {
    swRequestedPacks.add(packKey);
    requestSwCacheSkinPack(ordered);
  }

  await runInBatches(ordered, PRELOAD_BATCH_SIZE, async (url) => {
    await preloadAssetUrl(url);
  });
}

/** Précharge les vignettes de la galerie d'apparence (table, dos et 7 de cœur). */
export function preloadSkinGalleryPreviews(): void {
  const previewUrls: string[] = [];
  for (const skin of SKINS) {
    if (!skin.ext || skin.placeholder) continue;
    const tableUrl = skinAssetUrl(skin.id, 'table');
    const backUrl = skinAssetUrl(skin.id, 'back');
    const sampleFace = cardFaceUrl(skin.id, 'heart-7');
    if (tableUrl) previewUrls.push(tableUrl);
    if (backUrl) previewUrls.push(backUrl);
    if (sampleFace) previewUrls.push(sampleFace);
  }
  void runInBatches(previewUrls, PRELOAD_BATCH_SIZE, async (url) => {
    await preloadAssetUrl(url);
  });
}

/** Précharge les avatars et les skins équipés des joueurs présents autour de la table. */
export function preloadPlayerVisuals(
  players: Record<string, { avatarUrl?: string | null; skin?: string } | undefined> | null | undefined,
): void {
  if (!players) return;
  const avatarUrls = new Set<string>();
  const skins = new Set<string>();
  for (const player of Object.values(players)) {
    const url = player?.avatarUrl?.trim();
    if (url && (url.startsWith('/') || url.startsWith('http://') || url.startsWith('https://'))) {
      avatarUrls.add(url);
    }
    const skinId = player?.skin?.trim();
    if (skinId && skinId !== 'aucun') {
      skins.add(skinId);
    }
  }
  if (avatarUrls.size > 0) {
    void runInBatches([...avatarUrls], 6, async (url) => {
      await preloadAssetUrl(url);
    });
  }
  for (const skinId of skins) {
    void preloadSkinPack(skinId);
  }
}

/** Vérifie combien des textures des packs sont déjà stockées localement. */
export async function getLocalSkinCacheStatus(): Promise<LocalSkinCacheStatus> {
  const { allUrls } = allSkinPackManifest();
  const total = allUrls.length;
  if (isNativePlatform()) {
    return { cached: total, total, complete: total > 0 };
  }
  if (typeof window === 'undefined' || !('caches' in window)) {
    const memReady = allUrls.filter((u) => readyUrls.has(u)).length;
    return { cached: memReady, total, complete: total > 0 && memReady >= total };
  }

  try {
    const exists = await window.caches.has(SKIN_CACHE_NAME);
    if (!exists) {
      return { cached: 0, total, complete: false };
    }
    const cache = await window.caches.open(SKIN_CACHE_NAME);
    const checks = await Promise.all(
      allUrls.map(async (url) => {
        if (readyUrls.has(url)) return true;
        const match = await cache.match(url);
        return Boolean(match);
      }),
    );
    const cached = checks.filter(Boolean).length;
    return { cached, total, complete: total > 0 && cached >= total };
  } catch {
    return { cached: 0, total, complete: false };
  }
}

/**
 * Télécharge et décode l'ensemble des packs dans le Cache Storage du navigateur
 * pour garantir un basculement et un jeu instantanés.
 */
export async function downloadAllSkinPacks(
  onProgress?: (progress: { completed: number; total: number }) => void,
): Promise<{ cached: number; total: number }> {
  if (activeDownloadAll) return activeDownloadAll;

  const { allUrls } = allSkinPackManifest();
  const total = allUrls.length;

  const task = (async () => {
    let completed = 0;
    let cachedCount = 0;
    const cache =
      typeof window !== 'undefined' && 'caches' in window
        ? await window.caches.open(SKIN_CACHE_NAME).catch(() => null)
        : null;

    if (allUrls.length > 0) {
      requestSwCacheSkinPack(allUrls);
    }

    await runInBatches(allUrls, PRELOAD_BATCH_SIZE, async (url) => {
      try {
        if (cache) {
          const existing = await cache.match(url);
          if (existing) {
            cachedCount += 1;
          } else if (typeof fetch === 'function') {
            const resp = await fetch(url, { cache: 'default' });
            if (resp.ok) {
              await cache.put(url, resp.clone());
              cachedCount += 1;
            }
          }
        }
        const ok = await preloadAssetUrl(url);
        if (!cache && ok) cachedCount += 1;
      } catch {
        /* Ignorer un échec ponctuel réseau ; les autres packs restent utilisables. */
      } finally {
        completed += 1;
        onProgress?.({ completed, total });
      }
    });

    return { cached: cachedCount, total };
  })();

  activeDownloadAll = task;
  try {
    return await task;
  } finally {
    if (activeDownloadAll === task) {
      activeDownloadAll = null;
    }
  }
}

/** Utile uniquement dans les tests unitaires pour isoler l'état mémoire. */
export function _resetPreloaderStateForTests(): void {
  retainedImages.clear();
  readyUrls.clear();
  inFlight.clear();
  readyListeners.clear();
  swRequestedPacks.clear();
}
