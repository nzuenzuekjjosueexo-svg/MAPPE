import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  _resetPreloaderStateForTests,
  allSkinAssetUrls,
  allSkinPackManifest,
  isAssetReady,
  markAssetReady,
  orderUrlsWithPriority,
  preloadAssetUrl,
  preloadPlayerVisuals,
  preloadSkinPack,
  subscribeAssetReady,
} from './skinPreloader';

test('allSkinAssetUrls returns 30 assets per skin and empty array for default skin', () => {
  assert.deepEqual(allSkinAssetUrls('aucun'), []);
  assert.deepEqual(allSkinAssetUrls(null), []);

  const minimaliste = allSkinAssetUrls('minimaliste');
  assert.equal(minimaliste.length, 30);
  assert.equal(minimaliste[0], '/skins/minimaliste/table.svg');
  assert.equal(minimaliste[1], '/skins/minimaliste/back.svg');
  assert.ok(minimaliste.includes('/skins/minimaliste/faces/heart-7.png'));
  assert.ok(minimaliste.includes('/skins/minimaliste/faces/spade-9.png'));

  const withoutFaces = allSkinAssetUrls('royal', { includeFaces: false });
  assert.deepEqual(withoutFaces, ['/skins/royal/table.svg', '/skins/royal/back.svg']);
});

test('allSkinPackManifest lists all 17 packs (510 unique files) and every asset exists on disk', () => {
  const { packs, allUrls } = allSkinPackManifest();
  assert.equal(packs.length, 17);
  assert.equal(allUrls.length, 510);
  assert.equal(new Set(allUrls).size, 510);

  const publicDir = path.resolve(process.cwd(), 'client', 'public');
  for (const url of allUrls) {
    assert.ok(url.startsWith('/skins/'), `unexpected URL ${url}`);
    assert.ok(fs.existsSync(path.join(publicDir, url)), `missing asset on disk: ${url}`);
  }
});

test('orderUrlsWithPriority promotes hand card URLs without introducing duplicates', () => {
  const base = allSkinAssetUrls('minimaliste');
  const ordered = orderUrlsWithPriority(base, [
    '/skins/minimaliste/faces/heart-7.png',
    '/skins/minimaliste/faces/club-3.png',
    '/skins/minimaliste/faces/heart-7.png',
  ]);
  assert.equal(ordered[0], '/skins/minimaliste/faces/heart-7.png');
  assert.equal(ordered[1], '/skins/minimaliste/faces/club-3.png');
  assert.equal(ordered.length, 30);
  assert.equal(new Set(ordered).size, 30);
});

test('ready registry notifies subscribers once and deduplicates concurrent preloadAssetUrl calls', async () => {
  _resetPreloaderStateForTests();
  const url = '/skins/minimaliste/faces/heart-7.png';
  assert.equal(isAssetReady(url), false);

  let notifications = 0;
  const unsub = subscribeAssetReady(url, () => {
    notifications += 1;
  });
  markAssetReady(url);
  markAssetReady(url);
  assert.equal(isAssetReady(url), true);
  assert.equal(notifications, 1);
  unsub();

  // Simuler un environnement navigateur minimal avec Image + decode()
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalImage = (globalThis as Record<string, unknown>).Image;
  let constructedCount = 0;
  class FakeImage {
    decoding = 'auto';
    naturalWidth = 113;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = '';
    set src(value: string) {
      this._src = value;
      constructedCount += 1;
      queueMicrotask(() => this.onload?.());
    }
    get src() {
      return this._src;
    }
    async decode() {
      return undefined;
    }
  }

  (globalThis as Record<string, unknown>).window = {};
  (globalThis as Record<string, unknown>).Image = FakeImage;
  try {
    const faceUrl = '/skins/royal/faces/diamond-5.png';
    const [a, b] = await Promise.all([preloadAssetUrl(faceUrl), preloadAssetUrl(faceUrl)]);
    assert.equal(a, true);
    assert.equal(b, true);
    assert.equal(constructedCount, 1);
    assert.equal(isAssetReady(faceUrl), true);

    await preloadSkinPack('minimaliste', { notifySw: false });
    assert.equal(isAssetReady('/skins/minimaliste/table.svg'), true);
    assert.equal(isAssetReady('/skins/minimaliste/back.svg'), true);
    assert.equal(isAssetReady('/skins/minimaliste/faces/spade-9.png'), true);

    preloadPlayerVisuals({
      p1: { skin: 'aucun', avatarUrl: null },
      p2: { skin: 'carnet-kraft', avatarUrl: null },
    });
    // Laisser tourner les batches microtask de preloadPlayerVisuals
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(isAssetReady('/skins/carnet-kraft/back.svg'), true);
    assert.equal(isAssetReady('/skins/carnet-kraft/faces/heart-7.png'), true);
  } finally {
    (globalThis as Record<string, unknown>).window = originalWindow;
    (globalThis as Record<string, unknown>).Image = originalImage;
    _resetPreloaderStateForTests();
  }
});
