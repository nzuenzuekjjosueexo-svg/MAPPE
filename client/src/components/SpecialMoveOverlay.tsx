import type { SpecialMoveView } from '../types';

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
              style={{ '--pip-delay': `${i * 130}ms` } as React.CSSProperties}
            >
              3
            </span>
          ))}
        </div>

        <h2 className="special-move__title">{move.label}</h2>

        <p className="special-move__author">
          {isSelf ? (
            <>
              <strong>Vous</strong> portez le coup
            </>
          ) : (
            <>
              <strong>{authorName}</strong> porte le coup
            </>
          )}
        </p>

        <p className="special-move__hint">{move.hint}</p>

        <div className="special-move__stakes">
          <span className="special-move__gain">+{move.authorBonus} trophées</span>
          <span className="special-move__sep">·</span>
          <span className="special-move__loss">
            {move.targetPenalty} {move.targetUserIds.length > 1 ? 'par adversaire' : 'adversaire'}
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
  const turns = move.turns.join(', ');
  return (
    <div className="special-move-recap" data-kind={move.kind}>
      <div className="special-move-recap__title">{move.label}</div>
      <p className="special-move-recap__body">
        {isSelf ? 'Vous avez' : `${authorName} a`} remporté{' '}
        {move.penalties > 1 ? `les tours ${turns}` : `le tour ${turns}`} avec un 3 imbattu.
        <br />
        <span className="special-move__gain">+{move.authorBonus} trophées</span>
        {' · '}
        <span className="special-move__loss">
          {move.targetPenalty} pour {move.targetUserIds.length > 1 ? 'chaque adversaire' : 'l’adversaire'}
        </span>
      </p>
    </div>
  );
}
