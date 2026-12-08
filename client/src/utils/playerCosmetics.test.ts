import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLiveBattleStatLabel,
  resolveAvatarFrameClass,
  resolveBattleBannerClass,
  resolveBattleStatMeta,
  resolveNameStyleClass,
  resolveNameStyleSwatch,
  resolvePlayerTitleLabel,
  resolveTrickFxMeta,
} from './playerCosmetics';

test('playerCosmetics resolves valid and fallback values cleanly', () => {
  assert.equal(resolveNameStyleClass('chromatique'), 'player-name-fx--chromatique');
  assert.equal(resolveNameStyleClass('inexistant'), 'player-name-fx--classique');
  assert.equal(resolveNameStyleClass(null), 'player-name-fx--classique');

  assert.equal(resolveNameStyleSwatch('or-royal'), '#fbbf24');
  assert.equal(resolveNameStyleSwatch('bad'), '#f8fafc');

  assert.equal(resolvePlayerTitleLabel('aucun'), null);
  assert.equal(resolvePlayerTitleLabel('roi-du-3'), 'Maître du 3');
  assert.equal(resolvePlayerTitleLabel('legende'), 'Légende de La Mappe');
  assert.equal(resolvePlayerTitleLabel('vainqueur-777'), 'Triple Sept');
  assert.equal(resolvePlayerTitleLabel('as-du-21'), 'As du 21');
  assert.equal(resolvePlayerTitleLabel('dompteur-kora'), 'Dompteur du 3');
  assert.equal(resolvePlayerTitleLabel('centurion'), 'Centurion');
  assert.equal(resolvePlayerTitleLabel('habitue-table'), 'Habitué du Feutre');
  assert.equal(resolvePlayerTitleLabel('bad'), null);

  assert.equal(resolveAvatarFrameClass('aucun'), 'avatar-frame--aucun');
  assert.equal(resolveAvatarFrameClass('or-royal'), 'avatar-frame--or-royal');
  assert.equal(resolveAvatarFrameClass('prismatique'), 'avatar-frame--prismatique');
  assert.equal(resolveAvatarFrameClass(undefined), 'avatar-frame--aucun');

  assert.equal(resolveBattleBannerClass('braise'), 'battle-banner--braise');
  assert.equal(resolveBattleBannerClass('bad'), 'battle-banner--classique');
  assert.equal(resolveBattleBannerClass(null), 'battle-banner--classique');

  assert.equal(resolveBattleStatMeta('triple7').shortLabel, 'Triple 7');
  assert.equal(resolveBattleStatMeta('bad').id, 'trophies');

  assert.equal(
    formatLiveBattleStatLabel('trophies', {
      trophies: 320,
      wins: 12,
      level: 5,
      triple7Wins: 1,
      dumpAllWins: 2,
    }),
    '320 trophées',
  );
  assert.equal(
    formatLiveBattleStatLabel('wins', {
      trophies: 320,
      wins: 12,
      level: 5,
      triple7Wins: 1,
      dumpAllWins: 2,
    }),
    '12 victoires',
  );
  assert.equal(
    formatLiveBattleStatLabel('level', {
      trophies: 320,
      wins: 12,
      level: 5,
      triple7Wins: 1,
      dumpAllWins: 2,
    }),
    'Niv. 5',
  );
  assert.equal(
    formatLiveBattleStatLabel('triple7', {
      trophies: 320,
      wins: 12,
      level: 5,
      triple7Wins: 1,
      dumpAllWins: 2,
    }),
    '1 Triple 7',
  );
  assert.equal(
    formatLiveBattleStatLabel('dumpAll', {
      trophies: 320,
      wins: 12,
      level: 5,
      triple7Wins: 1,
      dumpAllWins: 2,
    }),
    '2 Tout déposer',
  );

  assert.equal(resolveTrickFxMeta('pluie-or').accent, '#f59e0b');
  assert.equal(resolveTrickFxMeta('bad').id, 'classique');
});
