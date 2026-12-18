import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SKIN_IDS,
  SKINS,
  cardFaceUrl,
  resolveSkin,
  skinAssetUrl,
  skinProps,
  skinStyle,
} from './skins';
import { RANKS, SUITS } from '../types';
import { SKINS as SERVER_SKINS } from '../../../server/src/types/game';
import { findUncataloguedIds } from '../../../server/src/game/xp';

test('client and server skin lists match and have zero uncatalogued IDs', () => {
  assert.equal(SKIN_IDS.length, 31);
  assert.deepEqual([...SKIN_IDS], [...SERVER_SKINS]);
  assert.deepEqual(findUncataloguedIds(), []);
});

test('all non-default skins have placeholder=false and complete assets for asset-backed packs', () => {
  const publicDir = path.resolve(process.cwd(), 'client', 'public');

  for (const skin of SKINS) {
    assert.equal(skin.placeholder, false, `${skin.id} should not be marked placeholder`);
    if (skin.id === 'aucun') {
      assert.equal(skinAssetUrl(skin.id, 'back'), null);
      assert.equal(cardFaceUrl(skin.id, 'heart-7'), null);
      assert.deepEqual(skinProps('aucun'), { 'data-skin': 'aucun', style: {} });
      continue;
    }

    if (!skin.ext) {
      // Pure-CSS streak skins intentionally have no image pack assets.
      assert.equal(skinAssetUrl(skin.id, 'back'), null);
      assert.equal(skinAssetUrl(skin.id, 'table'), null);
      assert.equal(cardFaceUrl(skin.id, 'heart-7'), null);
      const props = skinProps(skin.id);
      assert.equal(props['data-skin'], skin.id);
      assert.equal(props['data-skin-tone'], skin.faceTone);
      continue;
    }

    const backUrl = skinAssetUrl(skin.id, 'back');
    const tableUrl = skinAssetUrl(skin.id, 'table');
    assert.equal(backUrl, `/skins/${skin.id}/back.svg`);
    assert.equal(tableUrl, `/skins/${skin.id}/table.svg`);
    assert.ok(fs.existsSync(path.join(publicDir, backUrl!)), `missing ${backUrl}`);
    assert.ok(fs.existsSync(path.join(publicDir, tableUrl!)), `missing ${tableUrl}`);

    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const faceUrl = cardFaceUrl(skin.id, `${suit}-${rank}`);
        assert.equal(faceUrl, `/skins/${skin.id}/faces/${suit}-${rank}.png`);
        assert.ok(fs.existsSync(path.join(publicDir, faceUrl!)), `missing ${faceUrl}`);
      }
    }

    const style = skinStyle(skin.id) as Record<string, string>;
    assert.ok(style['--skin-sample-face']?.includes('heart-7.png'));
    const props = skinProps(skin.id);
    assert.equal(props['data-skin'], skin.id);
    assert.equal(props['data-skin-tone'], skin.faceTone);
  }

  assert.equal(resolveSkin('unknown-legacy-skin').id, 'aucun');
});
