import type { Card, PlayerView, Suit } from '../types';
import { SUIT_COLORS_ON_DARK, SUIT_LABELS, SUIT_SYMBOLS } from '../utils/cards';
import { MiniCard } from './MiniCard';
import { SidePanel } from './SidePanel';

/**
 * Un pli résolu, tel que la file d'animation du lot G l'archive.
 * `plays` est ordonné : le meneur d'abord, puis l'ordre de table.
 */
export interface TrickRecord {
  turnNumber: number;
  demandedSuit: Suit;
  plays: Array<{ playerId: string; card: Card }>;
  winnerId: string;
}

export interface TrickLogPanelProps {
  open: boolean;
  onClose: () => void;
  tricks: TrickRecord[];
  players: Record<string, PlayerView>;
  /** Permet d'écrire « Vous » à la place du pseudo. Facultatif. */
  selfId?: string | null;
}

/**
 * Journal des plis de la partie en cours — le plus récent en haut.
 * Vue pure : aucune accumulation ici, le lot G fournit `tricks`.
 */
export function TrickLogPanel({ open, onClose, tricks, players, selfId }: TrickLogPanelProps) {
  // Tri défensif : l'ordre d'arrivée de la source n'est pas garanti.
  const ordered = [...tricks].sort((a, b) => b.turnNumber - a.turnNumber);

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Journal des plis"
      subtitle={
        ordered.length > 0
          ? `${ordered.length} pli${ordered.length > 1 ? 's' : ''} joué${ordered.length > 1 ? 's' : ''}`
          : undefined
      }
    >
      {ordered.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-4xl mb-3" aria-hidden="true">
            📜
          </p>
          <p className="font-display text-lg text-white/70">Le journal est vierge</p>
          <p className="mt-1.5 text-sm text-white/40 leading-relaxed">
            Chaque pli résolu viendra s'inscrire ici, avec les cartes de tout le monde.
          </p>
        </div>
      ) : (
        <ol className="flex flex-col gap-3">
          {ordered.map((trick) => {
            const winnerName =
              trick.winnerId === selfId ? 'vous' : (players[trick.winnerId]?.name ?? 'un joueur');
            const winning = trick.plays.find((p) => p.playerId === trick.winnerId)?.card ?? null;

            return (
              <li
                key={trick.turnNumber}
                className="rounded-2xl bg-white/[0.04] border border-white/10 p-3"
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-[0.65rem] uppercase tracking-[0.18em] text-white/40">
                    Tour {trick.turnNumber}
                  </span>
                  <span
                    className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-black/30 border border-white/10"
                    style={{ color: SUIT_COLORS_ON_DARK[trick.demandedSuit] }}
                  >
                    <span aria-hidden="true">{SUIT_SYMBOLS[trick.demandedSuit]}</span>
                    {SUIT_LABELS[trick.demandedSuit]}
                  </span>
                </div>

                <ul className="flex flex-col gap-1.5">
                  {trick.plays.map((play, index) => {
                    const followed = play.card.suit === trick.demandedSuit;
                    const isWinner = play.playerId === trick.winnerId;
                    const isLeader = index === 0;
                    const name =
                      play.playerId === selfId
                        ? 'Vous'
                        : (players[play.playerId]?.name ?? 'Joueur parti');

                    return (
                      <li key={play.playerId} className="flex items-center gap-2.5">
                        <span className={followed ? 'shrink-0' : 'shrink-0 opacity-45 saturate-[0.35]'}>
                          <MiniCard card={play.card} />
                        </span>
                        <span
                          className={[
                            'text-sm truncate flex-1 min-w-0',
                            isWinner ? 'text-amber-200 font-semibold' : 'text-white/70',
                          ].join(' ')}
                        >
                          {name}
                          {isLeader && (
                            <span className="ml-1 text-white/35" title="A mené le pli">
                              <span aria-hidden="true">👑</span>
                              <span className="sr-only">meneur</span>
                            </span>
                          )}
                        </span>
                        {!followed && (
                          <span
                            className="shrink-0 text-[0.6rem] uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white/5 text-white/40"
                            title="N'a pas suivi la couleur demandée"
                          >
                            dort
                          </span>
                        )}
                        {isWinner && (
                          <span className="shrink-0 text-sm" title="Remporte le pli">
                            <span aria-hidden="true">🏆</span>
                            <span className="sr-only">remporte le pli</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <p className="mt-2.5 pt-2 border-t border-white/[0.07] text-xs text-white/50">
                  Remporté par{' '}
                  <strong className="text-amber-200/90 font-semibold">{winnerName}</strong>
                  {winning && (
                    <>
                      {' '}
                      avec le {winning.rank}
                      <span
                        aria-hidden="true"
                        style={{ color: SUIT_COLORS_ON_DARK[winning.suit] }}
                      >
                        {' '}
                        {SUIT_SYMBOLS[winning.suit]}
                      </span>
                      <span className="sr-only"> de {SUIT_LABELS[winning.suit]}</span>
                    </>
                  )}
                  .
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </SidePanel>
  );
}
