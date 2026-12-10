import type { MatchHistoryEntry } from '../types';
import { WIN_REASON_LABELS } from '../utils/cards';
import { IconTrophy } from './Icons';

interface MatchHistoryListProps {
  matches: MatchHistoryEntry[];
  viewerUserId: string;
  emptyLabel?: string;
}

const SPECIAL_LABELS: Record<string, string> = {
  kora: 'Kora',
  rafale: 'Rafale',
  carnage: 'Carnage',
};

function formatMatchDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function MatchHistoryList({
  matches,
  viewerUserId,
  emptyLabel = 'Aucune partie terminée récemment.',
}: MatchHistoryListProps) {
  if (matches.length === 0) {
    return <p className="text-xs text-[#8D98A8] py-4 text-center">{emptyLabel}</p>;
  }

  return (
    <ul className="flex flex-col gap-2">
      {matches.map((m) => {
        const self = m.participants.find((p) => p.userId === viewerUserId);
        const won = self ? self.won : m.winnerUserId === viewerUserId;
        const delta = self?.trophyDelta ?? 0;
        const opponents = m.participants
          .filter((p) => p.userId !== viewerUserId)
          .map((p) => p.displayName);

        return (
          <li
            key={m.id}
            className="studio-subcard p-3 flex items-center justify-between gap-3 min-w-0"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={[
                    'px-2 py-0.5 rounded-md text-[0.68rem] font-bold',
                    won
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-400/35',
                  ].join(' ')}
                >
                  {won ? 'Victoire' : 'Défaite'}
                </span>
                {m.winReason && (
                  <span className="text-[0.68rem] text-[#B4BECB]">
                    {WIN_REASON_LABELS[m.winReason] ?? m.winReason}
                  </span>
                )}
                {m.specialMoveKind && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[0.65rem] font-semibold bg-amber-500/15 text-amber-200 border border-amber-400/30">
                    <IconTrophy className="w-2.5 h-2.5" />
                    {SPECIAL_LABELS[m.specialMoveKind] ?? m.specialMoveKind}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-200 truncate mt-1">
                {opponents.length > 0 ? `vs ${opponents.join(', ')}` : `Salon ${m.roomCode}`}
              </p>
              <p className="text-[0.65rem] text-[#8D98A8] mt-0.5">
                {formatMatchDate(m.playedAt)} · Salon {m.roomCode}
              </p>
            </div>

            {delta !== 0 && (
              <div
                className={[
                  'font-display text-sm font-extrabold tabular-nums shrink-0',
                  delta > 0 ? 'text-lime-300' : 'text-rose-300',
                ].join(' ')}
              >
                {delta > 0 ? `+${delta}` : delta}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
