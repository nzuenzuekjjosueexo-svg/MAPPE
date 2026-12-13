import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMobileHandLayout } from './handLayout';

test('computeMobileHandLayout garde toutes les cartes côte à côte sans chevauchement en portrait mobile', () => {
  for (const width of [336, 366, 390, 430]) {
    for (const count of [1, 2, 3, 4, 5]) {
      const layout = computeMobileHandLayout(count, width);
      assert.equal(layout.mode, 'row');
      assert.ok(layout.cardWidth >= 44, `cible tactile >= 44px (${layout.cardWidth}px pour w=${width}, n=${count})`);
      const totalWidth = count * layout.cardWidth + Math.max(0, count - 1) * layout.gap;
      assert.ok(
        totalWidth <= width,
        `la rangée (${totalWidth}px) doit tenir dans ${width}px sans débordement ni recouvrement`,
      );
      assert.ok(layout.gap >= 5);
    }
  }
});

test('computeMobileHandLayout passe en grille multi-lignes sans recouvrement sur rail paysage étroit', () => {
  const layout = computeMobileHandLayout(5, 160);
  assert.equal(layout.mode, 'grid');
  assert.ok(layout.columns >= 2 && layout.columns <= 3);
  assert.ok(layout.cardWidth >= 44);
  const rowWidth = layout.columns * layout.cardWidth + (layout.columns - 1) * layout.gap;
  assert.ok(rowWidth <= 160);
  assert.ok(layout.rowGap >= layout.topLiftPad);
});
