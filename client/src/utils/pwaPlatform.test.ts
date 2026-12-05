import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canShowInstallAction,
  detectPWAPlatform,
  isEmbeddedContext,
  isStandaloneDisplay,
} from './pwaPlatform';

test('detectPWAPlatform identifie iOS (iPhone, iPadOS tactile) et ignore MSStream', () => {
  assert.equal(
    detectPWAPlatform({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    }),
    'ios',
  );
  assert.equal(
    detectPWAPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    }),
    'ios',
  );
  assert.equal(
    detectPWAPlatform({
      userAgent: 'Mozilla/5.0 (Windows Phone; iPhone compatible)',
      hasMSStream: true,
    }),
    'desktop',
  );
});

test('detectPWAPlatform identifie Android et Desktop', () => {
  assert.equal(
    detectPWAPlatform({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0 Mobile Safari/537.36',
    }),
    'android',
  );
  assert.equal(
    detectPWAPlatform({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0',
      platform: 'Linux x86_64',
      maxTouchPoints: 0,
    }),
    'desktop',
  );
});

test('isStandaloneDisplay et canShowInstallAction masquent le bouton uniquement si déjà installé', () => {
  assert.equal(isStandaloneDisplay({ matchMediaStandalone: true }), true);
  assert.equal(isStandaloneDisplay({ matchMediaStandalone: false, navigatorStandalone: true }), true);
  assert.equal(isStandaloneDisplay({ matchMediaStandalone: false, navigatorStandalone: false }), false);

  assert.equal(canShowInstallAction({ isStandalone: true }), false);
  assert.equal(canShowInstallAction({ isStandalone: false }), true);
});

test('isEmbeddedContext gère les exceptions cross-origin en renvoyant true', () => {
  assert.equal(isEmbeddedContext(() => false), false);
  assert.equal(
    isEmbeddedContext(() => {
      throw new Error('Blocked a frame with origin');
    }),
    true,
  );
});
