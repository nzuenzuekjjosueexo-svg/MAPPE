import type { CSSProperties } from 'react';
import type { SpecialMoveView } from '../types';
import { useI18n } from '../i18n';

/* ==========================================================================
   Mise en scène plein écran d'un coup spécial — Kora, Rafale, Carnage.

   Composant PUREMENT PRÉSENTATIONNEL : aucun minuteur, aucun effet de bord.
   C'est la file d'animation de `useGame` qui décide combien de temps il reste
   monté (étape `special_move`, ~2,4 s), exactement comme pour les autres
   étapes. Le sortir du composant évite le piège classique du minuteur interne
   relancé à chaque rendu.

   L'information reste lisible même si la chorégraphie saute (onglet en
   arrière-plan, resynchronisation) : le même coup est rappelé sous l'écran de
   fin de partie via `SpecialMoveRecap`, alimenté par le snapshot serveur.
   ========================================================================== */

export interface SpecialMoveOverlayProps {
  move: SpecialMoveView;
  /** Pseudo de l'auteur. Le composant ne connaît pas la salle. */
  authorName: string;
  /** `true` quand c'est le joueur local qui a porté le coup. */
  isSelf: boolean;
}

export function SpecialMoveOverlay({ move, authorName, isSelf }: SpecialMoveOverlayProps) {
  const { t } = useI18n();
  const sm = t.gameplayExtras.specialMove;
  const localizedHint =
    move.kind === 'carnage'
      ? `3 × 3 · ${t.rules.carnageBody}`
      : move.kind === 'rafale'
        ? `2 × 3 · ${t.rules.rafaleBody}`
        : move.kind === 'kora'
          ? t.rules.koraBody
          : move.hint;

  return (
    <div className="special-move" data-kind={move.kind} role="status" aria-live="assertive">
      <div className="special-move__veil" aria-hidden />
      <div className="special-move__halo" aria-hidden />

      <div className="special-move__panel">
        {/* Un jeton par pli remporté au 3 : la lecture immédiate du coup. */}
        <div className="special-move__pips" aria-hidden>
          {Array.from({ length: move.penalties }, (_, i) => (
            <span
              key={i}
              className="special-move__pip"
              style={{ '--pip-delay': `${i * 130}ms` } as CSSProperties}
            >
              3
            </span>
          ))}
        </div>

        <h2 className="special-move__title">{move.label}</h2>

        <p className="special-move__author">
          {isSelf ? (
            <>
              <strong>{t.common.you}</strong> {sm.youStrike}
            </>
          ) : (
            <>
              <strong>{authorName}</strong> {sm.otherStrike}
            </>
          )}
        </p>

        <p className="special-move__hint">{localizedHint}</p>

        <div className="special-move__stakes">
          <span className="special-move__gain">
            +{move.authorBonus} {sm.trophiesWord}
          </span>
          <span className="special-move__sep">·</span>
          <span className="special-move__loss">
            {move.targetPenalty}{' '}
            {move.targetUserIds.length > 1 ? sm.perOpponent : sm.opponentSingular}
          </span>
        </div>
      </div>
    </div>
  );
}

export interface SpecialMoveRecapProps {
  move: SpecialMoveView;
  authorName: string;
  isSelf: boolean;
}

/** Rappel compact du coup spécial, sous le résultat de fin de partie. */
export function SpecialMoveRecap({ move, authorName, isSelf }: SpecialMoveRecapProps) {
  const { t } = useI18n();
  const sm = t.gameplayExtras.specialMove;
  const turns = move.turns.join(', ');
  return (
    <div className="special-move-recap" data-kind={move.kind}>
      <div className="special-move-recap__title">{move.label}</div>
      <p className="special-move-recap__body">
        {isSelf ? sm.youWonPrefix : `${authorName} ${sm.otherWonSuffix}`}{' '}
        {move.penalties > 1 ? `${sm.turnsLabel} ${turns}` : `${sm.turnLabel} ${turns}`}{' '}
        {sm.unbeaten3Suffix}
        <br />
        <span className="special-move__gain">
          +{move.authorBonus} {sm.trophiesWord}
        </span>
        {' · '}
        <span className="special-move__loss">
          {move.targetPenalty}{' '}
          {move.targetUserIds.length > 1 ? sm.forEachOpponent : sm.forOpponent}
        </span>
      </p>
    </div>
  );
}
