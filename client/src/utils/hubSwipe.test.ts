import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getNextHubTab,
  HUB_SWIPE_TABS,
  normalizeHubTab,
  resolveSwipeDelta,
} from './hubSwipe';

test('normalizeHubTab normalise tables vers home et rejette les écrans hors hub', () => {
  assert.equal(normalizeHubTab('tables'), 'home');
  assert.equal(normalizeHubTab('home'), 'home');
  assert.equal(normalizeHubTab('shop'), 'shop');
  assert.equal(normalizeHubTab('profile'), 'profile');
  assert.equal(normalizeHubTab('leaderboard'), 'leaderboard');
  assert.equal(normalizeHubTab('tournaments'), 'tournaments');
  assert.equal(normalizeHubTab('game'), null);
  assert.equal(normalizeHubTab('waiting'), null);
});

test('resolveSwipeDelta distingue gauche, droite, geste court et scroll vertical', () => {
  assert.equal(resolveSwipeDelta(90, 12), -1);
  assert.equal(resolveSwipeDelta(-90, -10), 1);
  assert.equal(resolveSwipeDelta(40, 0), 0);
  assert.equal(resolveSwipeDelta(-55, 0), 0);
  assert.equal(resolveSwipeDelta(70, 65), 0);
  assert.equal(resolveSwipeDelta(-80, 90), 0);
});

test('getNextHubTab tourne en boucle circulaire sur les 5 onglets quand connecté', () => {
  assert.deepEqual(HUB_SWIPE_TABS, ['shop', 'profile', 'home', 'leaderboard', 'tournaments']);
  // Glisser vers la droite (delta -1 : précédent)
  assert.equal(getNextHubTab('home', -1, true), 'profile');
  assert.equal(getNextHubTab('profile', -1, true), 'shop');
  assert.equal(getNextHubTab('shop', -1, true), 'tournaments');
  // Glisser vers la gauche (delta +1 : suivant)
  assert.equal(getNextHubTab('home', 1, true), 'leaderboard');
  assert.equal(getNextHubTab('leaderboard', 1, true), 'tournaments');
  assert.equal(getNextHubTab('tournaments', 1, true), 'shop');
  // Sous-écran tables traité comme home
  assert.equal(getNextHubTab('tables', -1, true), 'profile');
  assert.equal(getNextHubTab('tables', 1, true), 'leaderboard');
});

test('getNextHubTab ignore les onglets désactivés hors connexion', () => {
  assert.equal(getNextHubTab('home', -1, false), 'profile');
  assert.equal(getNextHubTab('home', 1, false), 'profile');
  assert.equal(getNextHubTab('profile', -1, false), 'home');
  assert.equal(getNextHubTab('profile', 1, false), 'home');
  assert.equal(getNextHubTab('game', 1, false), null);
});
