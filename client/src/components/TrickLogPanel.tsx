import type { Card, PlayerView, Suit } from '../types';
import { SUIT_COLORS_ON_DARK } from '../utils/cards';
import { useI18n } from '../i18n';
import { MiniCard } from './MiniCard';
import { SidePanel } from './SidePanel';
import { IconCrown, IconLog, IconTrophy, SuitIcon } from './Icons';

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
  selfId?: string | null;
}

export function TrickLogPanel({ open, onClose, tricks, players, selfId }: TrickLogPanelProps) {
  const { t } = useI18n();
  const ordered = [...tricks].sort((a, b) => b.turnNumber - a.turnNumber);

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={t.trickLog.title}
      subtitle={ordered.length > 0 ? `${ordered.length} ${t.trickLog.playedCount}` : undefined}
    >
      {ordered.length === 0 ? (
        <div className="py-12 text-center">
          <IconLog className="w-8 h-8 mx-auto mb-3 text-[#8D98A8]" />
          <p className="font-display text-base font-bold text-slate-200">{t.trickLog.emptyTitle}</p>
          <p className="mt-1.5 text-sm text-[#8D98A8] leading-relaxed">{t.trickLog.emptyBody}</p>
        </div>
      ) : (
        <ol className="flex flex-col gap-3">
          {ordered.map((trick) => {
            const winnerName =
              trick.winnerId === selfId
                ? t.common.you.toLowerCase()
                : (players[trick.winnerId]?.name ?? '—');
            const winning = trick.plays.find((p) => p.playerId === trick.winnerId)?.card ?? null;

            return (
              <li
                key={trick.turnNumber}
                className="rounded-xl bg-[#1E212C] border border-white/8 p-3"
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-[0.68rem] font-mono uppercase tracking-wider text-[#8D98A8]">
                    {t.game.turn} {trick.turnNumber}
                  </span>
                  <span
                    className="flex items-center gap-1 text-xs font-semibold"
                    style={{ color: SUIT_COLORS_ON_DARK[trick.demandedSuit] }}
                  >
                    <SuitIcon suit={trick.demandedSuit} className="w-3.5 h-3.5 shrink-0" />
                    {t.suits[trick.demandedSuit]}
                  </span>
                </div>

                <ul className="flex flex-col gap-1.5">
                  {trick.plays.map((play, index) => {
                    const followed = play.card.suit === trick.demandedSuit;
                    const isWinner = play.playerId === trick.winnerId;
                    const isLeader = index === 0;
                    const name =
                      play.playerId === selfId
                        ? t.common.you
                        : (players[play.playerId]?.name ?? t.trickLog.leftPlayer);

                    return (
                      <li key={play.playerId} className="flex items-center gap-2.5">
                        <span
                          className={
                            followed ? 'shrink-0' : 'shrink-0 opacity-45 saturate-[0.35]'
                          }
                        >
                          <MiniCard card={play.card} />
                        </span>
                        <span
                          className={[
                            'text-sm truncate flex-1 min-w-0 inline-flex items-center gap-1.5',
                            isWinner ? 'text-amber-300 font-semibold' : 'text-slate-200',
                          ].join(' ')}
                        >
                          <span className="truncate">{name}</span>
                          {isLeader && (
                            <span
                              className="text-amber-300/80 shrink-0"
                              title={t.trickLog.leaderTitle}
                            >
                              <IconCrown className="w-3.5 h-3.5" />
                              <span className="sr-only">{t.game.stateLeader}</span>
                            </span>
                          )}
                        </span>
                        {!followed && (
                          <span
                            className="shrink-0 text-[0.65rem] uppercase tracking-wider text-[#8D98A8]"
                            title={t.trickLog.sleptTitle}
                          >
                            {t.trickLog.slept}
                          </span>
                        )}
                        {isWinner && (
                          <span className="shrink-0 text-amber-300" title={t.trickLog.wonTrickTitle}>
                            <IconTrophy className="w-3.5 h-3.5" />
                            <span className="sr-only">{t.game.moodWinner}</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <p className="mt-2.5 pt-2 border-t border-white/[0.07] text-xs text-white/50">
                  {t.trickLog.wonBy}{' '}
                  <strong className="text-amber-200/90 font-semibold">{winnerName}</strong>
                  {winning && (
                    <>
                      {' '}
                      {t.trickLog.withCard} {winning.rank}
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center ml-1 align-middle"
                        style={{ color: SUIT_COLORS_ON_DARK[winning.suit] }}
                      >
                        <SuitIcon suit={winning.suit} className="w-3.5 h-3.5" />
                      </span>
                      <span className="sr-only">
                        {' '}
                        {t.trickLog.ofSuit} {t.suits[winning.suit]}
                      </span>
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
