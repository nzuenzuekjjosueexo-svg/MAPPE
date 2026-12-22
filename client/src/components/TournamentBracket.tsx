import { useMemo, useState } from 'react';
import type {
  TournamentMatchReadyEvent,
  TournamentMatchView,
  TournamentSnapshot,
} from '../types';
import { useI18n } from '../i18n';
import { isNativePlatform } from '../utils/native';
import { IconArrowLeft, IconBolt, IconCrown, IconTrophy } from './Icons';

interface TournamentBracketProps {
  snapshot: TournamentSnapshot;
  playerId: string;
  pendingMatch: TournamentMatchReadyEvent | null;
  error: string | null;
  onJoinMatch: (roomCode: string) => void;
  onSpectateMatch?: (roomCode: string) => void;
  onRestartMatch: (tournamentId: string, matchId: string) => void;
  onCancel: (tournamentId: string) => Promise<boolean>;
  onBack: () => void;
  onClearError: () => void;
}

export function TournamentBracket({
  snapshot,
  playerId,
  pendingMatch,
  error,
  onJoinMatch,
  onSpectateMatch,
  onRestartMatch,
  onCancel,
  onBack,
  onClearError,
}: TournamentBracketProps) {
  const { t, locale } = useI18n();
  const { tournament, players, matches, standings } = snapshot;
  const isCreator = tournament.createdBy === playerId;
  const completed = tournament.status === 'completed';
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    !isNativePlatform() && typeof Notification !== 'undefined'
      ? Notification.permission
      : 'denied',
  );

  const nameOf = useMemo(() => {
    const map = new Map(players.map((p) => [p.userId, p.displayName]));
    return (id: string | null) => (id ? map.get(id) ?? '—' : '—');
  }, [players]);

  const rounds = useMemo(() => {
    const byRound = new Map<number, TournamentMatchView[]>();
    for (const m of matches) {
      const list = byRound.get(m.round) ?? [];
      list.push(m);
      byRound.set(m.round, list);
    }
    return [...byRound.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([round, list]) => ({ round, list: list.sort((a, b) => a.slot - b.slot) }));
  }, [matches]);

  const myActiveMatch = matches.find(
    (m) => m.status === 'active' && m.roomCode && m.players.includes(playerId),
  );
  const champion = tournament.championUserId;

  const cancelTitle =
    locale === 'en'
      ? `${t.tournamentRooms.cancelConfirmPrefix}${tournament.name}"? ${t.tournamentRooms.cancelBracketBody}`
      : `${t.tournamentRooms.cancelConfirmPrefix}${tournament.name} » ? ${t.tournamentRooms.cancelBracketBody}`;

  const renderMatch = (m: TournamentMatchView) => {
    const mine = m.players.includes(playerId);
    const needsRestart = m.status === 'active' && !m.roomCode;
    return (
      <div
        key={m.id}
        className={[
          'studio-subcard p-3.5 transition',
          mine ? 'border-[#00D4FF]/50 bg-[#00D4FF]/8' : '',
        ].join(' ')}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
            {t.tournamentRooms.tablePrefix} {m.slot + 1}
          </span>
          <span
            className={[
              'text-[0.7rem] font-semibold',
              m.status === 'active'
                ? 'text-[#00D4FF]'
                : m.status === 'reported'
                  ? 'text-emerald-400'
                  : 'text-[#8D98A8]',
            ].join(' ')}
          >
            {t.tournamentRooms.statuses[m.status]}
          </span>
        </div>
        <ul className="grid gap-1">
          {m.players.map((id) => {
            const isWinner = id === m.winnerUserId;
            return (
              <li
                key={id}
                className={[
                  'flex items-center gap-2 text-sm px-2.5 py-1.5 rounded-lg',
                  isWinner ? 'bg-amber-400/12 text-amber-200 font-semibold' : 'text-slate-200',
                ].join(' ')}
              >
                {isWinner && <IconTrophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                <span className="truncate">{nameOf(id)}</span>
                {id === playerId && <span className="text-[#8D98A8] text-xs">{t.common.youParens}</span>}
              </li>
            );
          })}
        </ul>
        {m.status === 'active' && m.roomCode && mine && (
          <button
            type="button"
            onClick={() => onJoinMatch(m.roomCode!)}
            className="btn-primary mt-2.5 w-full min-h-[40px] rounded-xl text-xs"
          >
            {t.tournamentRooms.rejoinMyTable}
          </button>
        )}
        {m.status === 'active' && m.roomCode && !mine && onSpectateMatch && (
          <button
            type="button"
            onClick={() => onSpectateMatch(m.roomCode!)}
            className="btn-secondary mt-2.5 w-full min-h-[38px] rounded-xl text-xs text-[#00D4FF]"
          >
            {t.tournamentRooms.spectateMatch}
          </button>
        )}
        {needsRestart && (
          <div className="mt-2.5">
            <p className="text-xs text-amber-200 mb-1.5">{t.tournamentRooms.matchInterrupted}</p>
            {isCreator ? (
              <button
                type="button"
                onClick={() => onRestartMatch(tournament.id, m.id)}
                className="w-full py-2 rounded-xl text-xs font-semibold text-amber-100 bg-amber-500/15 border border-amber-400/40 transition hover:bg-amber-500/25"
              >
                {t.tournamentRooms.restartMatch}
              </button>
            ) : (
              <p className="text-xs text-[#8D98A8]">{t.tournamentRooms.waitingOrganizer}</p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="app-shell">
      <div className="w-full max-w-4xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm shrink-0"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>{t.tournaments.title}</span>
          </button>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-50 text-center truncate px-2 min-w-0">
            {tournament.name}
          </h1>
          {!isNativePlatform() && !completed && notifPerm === 'default' ? (
            <button
              type="button"
              onClick={async () => {
                if (typeof Notification === 'undefined') return;
                const p = await Notification.requestPermission();
                setNotifPerm(p);
              }}
              className="btn-secondary min-h-[38px] px-3 rounded-xl text-xs shrink-0"
            >
              {t.tournamentRooms.alertsBtn}
            </button>
          ) : (
            <span className="w-20 hidden sm:block" aria-hidden />
          )}
        </header>

        {!completed &&
          isCreator &&
          (confirmingCancel ? (
            <div className="studio-card p-4 mb-5 border-rose-500/35 animate-pop-in">
              <p className="text-sm text-rose-200 leading-relaxed">{cancelTitle}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(false)}
                  className="btn-secondary flex-1 py-2.5 rounded-xl text-xs"
                >
                  {t.tournamentRooms.continueTournament}
                </button>
                <button
                  type="button"
                  onClick={() => void onCancel(tournament.id)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold text-rose-50 bg-rose-600 transition hover:bg-rose-500"
                >
                  {t.tournamentRooms.confirmCancel}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingCancel(true)}
              className="w-full mb-5 py-2.5 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/25 transition hover:bg-rose-500/20"
            >
              {t.tournamentRooms.cancelTournament}
            </button>
          ))}

        {completed && (
          <div className="studio-hero p-6 mb-5 text-center animate-pop-in border-amber-400/35">
            <IconTrophy className="w-10 h-10 mx-auto mb-2 text-amber-300" />
            <p className="text-xs text-[#B4BECB] uppercase tracking-wider">{t.tournamentRooms.championLabel}</p>
            <p className="text-2xl font-display font-extrabold text-amber-200 mt-1">
              {nameOf(champion)}
            </p>
          </div>
        )}

        {!completed && myActiveMatch && (
          <button
            type="button"
            onClick={() => onJoinMatch(myActiveMatch.roomCode!)}
            className="btn-primary w-full min-h-[50px] mb-5 rounded-xl text-sm animate-pop-in"
          >
            <IconBolt className="w-4 h-4" />
            <span>{t.tournamentRooms.rejoinActiveMatch}</span>
          </button>
        )}

        {!completed && !myActiveMatch && pendingMatch && (
          <button
            type="button"
            onClick={() => onJoinMatch(pendingMatch.roomCode)}
            className="btn-primary w-full min-h-[50px] mb-5 rounded-xl text-sm animate-pop-in"
          >
            <IconBolt className="w-4 h-4" />
            <span>{t.tournamentRooms.joinNextMatch}</span>
          </button>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-xs bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
          >
            <span>{error}</span>
            <button type="button" onClick={onClearError} className="underline hover:text-white">
              {t.common.close}
            </button>
          </div>
        )}

        {tournament.format === 'round_robin' && (
          <div className="studio-card p-5 mb-5">
            <h2 className="text-base font-display font-bold text-slate-50 mb-3">
              {t.tournamentRooms.roundRobinStanding}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[#8D98A8] text-xs uppercase tracking-wider">
                    <th className="text-left font-medium py-2 pl-2">#</th>
                    <th className="text-left font-medium py-2">{t.tournamentRooms.playerCol}</th>
                    <th className="text-right font-medium py-2">{t.tournamentRooms.ptsCol}</th>
                    <th className="text-right font-medium py-2 pr-2">{t.tournamentRooms.winsCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((s, i) => (
                    <tr
                      key={s.userId}
                      className={[
                        'border-t border-white/8',
                        s.userId === playerId ? 'bg-[#00D4FF]/10' : '',
                      ].join(' ')}
                    >
                      <td className="py-2.5 pl-2 font-mono text-[#8D98A8]">{i + 1}</td>
                      <td className="py-2.5 font-medium text-slate-100">
                        <span className="inline-flex items-center gap-1.5">
                          {i === 0 && completed && (
                            <IconCrown className="w-3.5 h-3.5 text-amber-300" />
                          )}
                          <span>{s.displayName}</span>
                          {s.userId === playerId && (
                            <span className="text-[#00D4FF] text-xs">{t.common.youParens}</span>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-[#00D4FF]">
                        {s.points}
                      </td>
                      <td className="py-2.5 pr-2 text-right font-mono text-[#B4BECB]">{s.wins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {rounds.map(({ round, list }) => (
            <div key={round} className="studio-card p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8] mb-3">
                {tournament.format === 'single_elim'
                  ? `${t.tournamentRooms.roundPrefix} ${round}`
                  : `${t.tournamentRooms.matchRoundPrefix} ${round}`}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">{list.map(renderMatch)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
