import type { MatchHistoryEntry } from '../types';
import { useI18n, type Locale } from '../i18n';
import { IconTrophy } from './Icons';

interface MatchHistoryListProps {
  matches: MatchHistoryEntry[];
  viewerUserId: string;
  selfUserId?: string | null;
  emptyLabel?: string;
  onInspectPlayer?: (userId: string) => void;
}

const SPECIAL_LABELS: Record<string, string> = {
  kora: 'Kora',
  rafale: 'Rafale',
  carnage: 'Carnage',
};

function formatMatchDate(ts: number, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'fr-FR', {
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
  selfUserId,
  emptyLabel,
  onInspectPlayer,
}: MatchHistoryListProps) {
  const { t, locale } = useI18n();

  if (matches.length === 0) {
    return (
      <p className="text-xs text-[#8D98A8] py-4 text-center">
        {emptyLabel ?? t.matchHistory.emptyDefault}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {matches.map((m) => {
        const self = m.participants.find((p) => p.userId === viewerUserId);
        const won = self ? self.won : m.winnerUserId === viewerUserId;
        const delta = self?.trophyDelta ?? 0;
        const opponents = m.participants.filter((p) => p.userId !== viewerUserId);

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
                  {won ? t.matchHistory.win : t.matchHistory.loss}
                </span>
                {m.winReason && (
                  <span className="text-[0.68rem] text-[#B4BECB]">
                    {t.winReasons[m.winReason] ?? m.winReason}
                  </span>
                )}
                {m.specialMoveKind && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[0.65rem] font-semibold bg-amber-500/15 text-amber-200 border border-amber-400/30">
                    <IconTrophy className="w-2.5 h-2.5" />
                    {SPECIAL_LABELS[m.specialMoveKind] ?? m.specialMoveKind}
                  </span>
                )}
              </div>
              {opponents.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-200">
                  <span className="text-[#8D98A8]">{t.matchHistory.vs}</span>
                  {opponents.map((opp) => {
                    const canInspect = Boolean(
                      onInspectPlayer &&
                        opp.userId &&
                        !opp.userId.startsWith('bot_') &&
                        opp.userId !== selfUserId,
                    );
                    if (!canInspect) {
                      return (
                        <span key={opp.userId} className="font-medium text-slate-200">
                          {opp.displayName}
                          {opp.playerTag && (
                            <span className="ml-1 font-mono text-[0.65rem] text-[#8D98A8]">
                              {opp.playerTag}
                            </span>
                          )}
                        </span>
                      );
                    }
                    return (
                      <button
                        key={opp.userId}
                        type="button"
                        onClick={() => onInspectPlayer?.(opp.userId)}
                        title={t.matchHistory.inspectTooltip}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/6 hover:bg-[#00D4FF]/15 border border-white/10 hover:border-[#00D4FF]/40 text-slate-100 hover:text-[#00D4FF] transition"
                      >
                        <span className="font-semibold">{opp.displayName}</span>
                        {opp.playerTag && (
                          <span className="font-mono text-[0.65rem] text-[#00D4FF]/90">
                            {opp.playerTag}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-200 truncate mt-1">
                  {t.matchHistory.roomPrefix} {m.roomCode}
                </p>
              )}
              <p className="text-[0.65rem] text-[#8D98A8] mt-1">
                {formatMatchDate(m.playedAt, locale)} · {t.matchHistory.roomPrefix} {m.roomCode}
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
