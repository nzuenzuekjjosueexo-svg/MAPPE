import type { LeaderboardEntry, SeasonSummary } from '../types';
import { rankStyle } from '../utils/rank';
import { IconArrowLeft, IconMedal, IconRefresh, IconTrophy } from './Icons';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';

interface LeaderboardProps {
  connected: boolean;
  entries: LeaderboardEntry[];
  currentUserId: string | null;
  season?: SeasonSummary | null;
  onSelectPlayer?: (userId: string) => void;
  onRefresh: () => void;
  onBack: () => void;
}

function positionTone(index: number): string {
  if (index === 0) return 'text-amber-300 bg-amber-500/15 border-amber-400/35';
  if (index === 1) return 'text-slate-200 bg-slate-400/15 border-slate-300/35';
  if (index === 2) return 'text-orange-300 bg-orange-500/15 border-orange-400/35';
  return 'text-[#8D98A8] bg-[#11131B] border-white/8';
}

export function Leaderboard({
  connected,
  entries,
  currentUserId,
  season = null,
  onSelectPlayer,
  onRefresh,
  onBack,
}: LeaderboardProps) {
  return (
    <div className="app-shell">
      <div className="w-full max-w-3xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm shrink-0"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>Accueil</span>
          </button>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-50 truncate">
            Classement général
          </h1>
          <button
            type="button"
            onClick={onRefresh}
            disabled={!connected}
            aria-label="Actualiser le classement"
            className="btn-secondary min-h-[42px] min-w-[42px] px-3 rounded-xl text-sm shrink-0"
          >
            <IconRefresh className="w-4 h-4" />
          </button>
        </header>

        <div className="studio-card p-5 sm:p-6">
          {season && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconTrophy className="w-4 h-4 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200 truncate">{season.label}</div>
                  <div className="text-[0.68rem] text-[#C8D1DD]">
                    Classement compétitif mensuel
                  </div>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-amber-300 shrink-0">
                {season.daysLeft} j restants
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 mb-4 pb-4 border-b border-white/8">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#1E212C] border border-white/10 grid place-items-center text-emerald-400 shrink-0">
                <IconMedal className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-bold text-slate-50">
                  Meilleurs joueurs
                </h2>
                <p className="text-xs text-[#8D98A8]">
                  Classés par nombre de trophées · touchez un joueur pour voir sa fiche
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-[#8D98A8] hidden sm:inline">
              {entries.length} joueur{entries.length > 1 ? 's' : ''}
            </span>
          </div>

          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#8D98A8]">
              Aucun classement pour l’instant. Jouez une partie en ligne pour apparaître ici.
            </p>
          ) : (
            <ol className="flex flex-col gap-2">
              {entries.map((entry, index) => {
                const badge = rankStyle(entry.rank ?? null);
                const isSelf = entry.userId === currentUserId;
                const rowBody = (
                  <>
                    <span
                      className={`w-8 h-8 rounded-lg border grid place-items-center font-mono text-xs font-bold shrink-0 ${positionTone(index)}`}
                    >
                      {index + 1}
                    </span>
                    <PlayerAvatar
                      size="sm"
                      name={entry.displayName || 'Invité'}
                      avatarUrl={entry.avatarUrl}
                      avatarFrame={entry.avatarFrame}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <StyledPlayerName
                          name={entry.displayName || 'Invité'}
                          nameStyle={entry.nameStyle}
                          playerTitle={entry.playerTitle}
                          showTitle
                          suffix={
                            isSelf ? (
                              <span className="ml-0.5 text-xs font-normal text-[#00D4FF] shrink-0">
                                (vous)
                              </span>
                            ) : undefined
                          }
                          nameClassName="text-sm font-semibold text-slate-50"
                        />
                        {entry.playerTag && (
                          <span className="font-mono text-[0.68rem] text-[#8D98A8] shrink-0">
                            {entry.playerTag}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#8D98A8] truncate mt-0.5">
                        <span className={badge.textClass}>{badge.label}</span>
                        <span> · </span>
                        <span className="font-mono tabular-nums">
                          {entry.wins} V / {entry.gamesPlayed} P
                        </span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-display font-extrabold leading-none text-amber-300 tabular-nums">
                        {entry.trophies ?? 0}
                      </div>
                      <div className="text-[0.65rem] text-[#8D98A8] font-mono mt-1">
                        ELO {entry.elo}
                      </div>
                    </div>
                  </>
                );
                const rowClass = [
                  'flex items-center gap-3 px-3.5 py-3 rounded-xl border transition',
                  isSelf
                    ? 'bg-[#00D4FF]/10 border-[#00D4FF]/45'
                    : 'bg-[#1E212C] border-white/8',
                ].join(' ');
                return (
                  <li key={entry.userId}>
                    {onSelectPlayer ? (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(entry.userId)}
                        className={`${rowClass} w-full text-left hover:border-[#00D4FF]/50`}
                      >
                        {rowBody}
                      </button>
                    ) : (
                      <div className={rowClass}>{rowBody}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
