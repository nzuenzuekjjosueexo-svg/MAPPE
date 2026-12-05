import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SEAT_LAYOUTS,
  TRICK_PUSH,
  placeTrickCard,
  rotateSeats,
  seatJitter,
  seatPositions,
  seatStyle,
  type SeatAnchor,
} from './seat.ts';

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function trickBox(
  anchor: SeatAnchor,
  pushScale: number,
  cardW: number,
  cardH: number,
  ownerPadBottom = 22,
): Rect {
  const { tx, ty } = placeTrickCard(`card-${anchor}`, anchor, pushScale);
  return {
    left: tx - cardW / 2,
    right: tx + cardW / 2,
    top: ty - cardH / 2,
    bottom: ty + cardH / 2 + ownerPadBottom,
  };
}

test('rotateSeats places self first and preserves clockwise table order', () => {
  assert.deepEqual(rotateSeats(['a', 'b', 'c', 'd'], 'c'), ['c', 'd', 'a', 'b']);
  assert.deepEqual(rotateSeats(['a', 'b'], 'z'), ['a', 'b']);
});

test('lateral seats anchor safely inside left/right edges without negative half-width overflow', () => {
  for (const mode of ['desktop', 'mobile'] as const) {
    for (const count of [3, 4] as const) {
      const positions = seatPositions(count, mode);
      const leftSide = positions.find((p) => p.anchor === 'left' || p.anchor === 'top-left');
      const rightSide = positions.find((p) => p.anchor === 'right' || p.anchor === 'top-right');

      assert.ok(leftSide, `${mode}-${count} has left side seat`);
      assert.equal(leftSide.transformOrigin, 'left center');
      assert.ok(leftSide.transform.startsWith('translate(0, -50%)'));
      assert.equal(leftSide.right, undefined);

      assert.ok(rightSide, `${mode}-${count} has right side seat`);
      assert.equal(rightSide.transformOrigin, 'right center');
      assert.ok(rightSide.transform.startsWith('translate(0, -50%)'));
      assert.equal(rightSide.left, 'auto');
      assert.ok(rightSide.right !== undefined);

      const style = seatStyle(rightSide);
      assert.equal(style.right, rightSide.right);
      assert.equal(style.transformOrigin, 'right center');
    }
  }
});

test('mobile portrait hides only self seat on table felt (rendered in hand bar)', () => {
  for (const count of [2, 3, 4] as const) {
    const mob = SEAT_LAYOUTS.mobile[count];
    assert.equal(mob[0].hidden, true);
    for (let i = 1; i < mob.length; i += 1) {
      assert.equal(mob[i].hidden, false);
    }
  }
});

test('seatJitter stays tightly bounded to avoid trick card collisions', () => {
  for (let i = 0; i < 40; i += 1) {
    const j = seatJitter(`heart-${3 + (i % 7)}-${i}`);
    assert.ok(j.rot >= -3 && j.rot <= 3);
    assert.ok(j.dx >= -2 && j.dx <= 2);
    assert.ok(j.dy >= -2 && j.dy <= 2);
  }
});

test('played cards in 4-player and 3-player tricks do not overlap across desktop, mobile, and landscape', () => {
  const configs = [
    { name: 'desktop-4p', anchors: ['bottom', 'left', 'top', 'right'] as SeatAnchor[], scale: 1, w: 62, h: 87 },
    { name: 'desktop-3p', anchors: ['bottom', 'left', 'right'] as SeatAnchor[], scale: 1, w: 62, h: 87 },
    { name: 'mobile-4p', anchors: ['bottom', 'left', 'top', 'right'] as SeatAnchor[], scale: 0.78, w: 50, h: 70 },
    { name: 'mobile-3p', anchors: ['bottom', 'top-left', 'top-right'] as SeatAnchor[], scale: 0.78, w: 50, h: 70 },
    { name: 'landscape-4p', anchors: ['bottom', 'left', 'top', 'right'] as SeatAnchor[], scale: 0.68, w: 46, h: 65 },
  ];

  for (const cfg of configs) {
    const boxes = cfg.anchors.map((a) => ({
      anchor: a,
      rect: trickBox(a, cfg.scale, cfg.w, cfg.h, cfg.name === 'landscape-4p' ? 16 : 20),
    }));
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        assert.equal(
          rectsOverlap(boxes[i].rect, boxes[j].rect),
          false,
          `${cfg.name}: ${boxes[i].anchor} overlaps ${boxes[j].anchor}`,
        );
      }
    }
  }

  assert.ok(Math.abs(TRICK_PUSH.left.dx) > 72);
  assert.ok(Math.abs(TRICK_PUSH.top.dy) > 50);
});
