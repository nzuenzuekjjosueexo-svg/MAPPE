import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeMobileHandLayout } from './handLayout.ts';
import { CARD_RATIO } from './fan.ts';

describe('computeMobileHandLayout', () => {
  it('computes single-row non-overlapping mobile layouts for 1..7 cards at 340px and 390px', () => {
    for (const width of [340, 390]) {
      for (const count of [1, 2, 3, 4, 5, 6, 7]) {
        const layout = computeMobileHandLayout(count, width, CARD_RATIO);
        assert.equal(layout.mode, 'row', `expected row mode for count=${count}, width=${width}`);
        assert.ok(layout.cardWidth >= 44, `cardWidth >= 44 for count=${count}, width=${width}`);
        const totalWidth = count * layout.cardWidth + Math.max(0, count - 1) * layout.gap;
        assert.ok(
          totalWidth <= width,
          `totalWidth (${totalWidth}) should fit within ${width} for count=${count}`,
        );
        assert.ok(layout.topLiftPad >= 12, 'reserves lift padding above cards');
      }
    }
  });

  it('scales cardHeight cleanly when an illustrated skin ratio (1.56) is active', () => {
    const base = computeMobileHandLayout(5, 360, CARD_RATIO);
    const skinned = computeMobileHandLayout(5, 360, 1.56);

    assert.equal(skinned.cardWidth, base.cardWidth);
    assert.ok(skinned.cardHeight > base.cardHeight, 'skinned card is taller');
    assert.equal(skinned.cardHeight, Math.round(skinned.cardWidth * 1.56 * 10) / 10);
  });

  it('switches to multi-row grid without overlap in narrow landscape rails', () => {
    const rail = computeMobileHandLayout(7, 220, 1.56);
    assert.equal(rail.mode, 'grid');
    assert.ok(rail.columns >= 2);
    assert.ok(rail.rowGap >= rail.topLiftPad + 6);
  });
});
