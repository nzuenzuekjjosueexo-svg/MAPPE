import type { DailyQuestState, UserStats } from '../types';
import { IconBolt, IconCheck, IconTrophy } from './Icons';

interface DailyQuestsCardProps {
  stats: UserStats | null;
  compact?: boolean;
}

export function DailyQuestsCard({ stats, compact = false }: DailyQuestsCardProps) {
  const daily: DailyQuestState | undefined = stats?.dailyQuests;
  const winStreak = stats?.winStreak ?? 0;
  const bestWinStreak = stats?.bestWinStreak ?? 0;
  const koraWins = stats?.koraWins ?? 0;

  if (!daily && winStreak === 0 && bestWinStreak === 0 && koraWins === 0) {
    return null;
  }

  return (
    <section className="studio-card p-5 flex flex-col gap-3.5" aria-label="Quêtes du jour et séries">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconBolt className="w-4 h-4 text-amber-300 shrink-0" />
          <h2 className="text-sm font-display font-bold text-slate-50">
            {compact ? 'Défis du jour' : 'Quêtes du jour & séries'}
          </h2>
        </div>

        {daily && (
          <span
            className={[
              'px-2.5 py-0.5 rounded-md text-[0.7rem] font-semibold border',
              daily.firstWinClaimed
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-amber-500/15 border-amber-400/35 text-amber-200',
            ].join(' ')}
          >
            {daily.firstWinClaimed ? '1re victoire du jour validée ✓' : '1re victoire : +30 XP · +3 trophées'}
          </span>
        )}
      </div>

      {!compact && (
        <div className="grid grid-cols-3 gap-2">
          <div className="studio-subcard p-3">
            <div className="text-lg font-display font-extrabold text-amber-300 tabular-nums">
              {winStreak}
            </div>
            <div className="text-[0.68rem] text-[#8D98A8]">Série actuelle</div>
          </div>
          <div className="studio-subcard p-3">
            <div className="text-lg font-display font-extrabold text-emerald-300 tabular-nums">
              {bestWinStreak}
            </div>
            <div className="text-[0.68rem] text-[#8D98A8]">Meilleure série</div>
          </div>
          <div className="studio-subcard p-3">
            <div className="text-lg font-display font-extrabold text-[#00D4FF] tabular-nums">
              {koraWins}
            </div>
            <div className="text-[0.68rem] text-[#8D98A8]">Coups Kora</div>
          </div>
        </div>
      )}

      {daily && daily.quests.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {daily.quests.map((q) => {
            const pct = q.target > 0 ? Math.min(100, Math.round((q.progress / q.target) * 100)) : 0;
            return (
              <li
                key={q.kind}
                className={[
                  'studio-subcard p-3 transition',
                  q.completed ? 'border-emerald-400/35 bg-emerald-500/8' : '',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-100 flex items-center gap-1.5 min-w-0">
                    {q.completed ? (
                      <IconCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <IconTrophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    )}
                    <span className="truncate">{q.title}</span>
                  </span>
                  <span className="font-mono text-[0.7rem] text-[#B4BECB] shrink-0 tabular-nums">
                    {Math.min(q.progress, q.target)}/{q.target}
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-black/45 overflow-hidden">
                  <div
                    className={[
                      'h-full rounded-full transition-[width] duration-300',
                      q.completed ? 'bg-emerald-400' : 'bg-[#00D4FF]',
                    ].join(' ')}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[0.68rem] text-[#8D98A8]">
                  <span>
                    Récompense : +{q.rewardXp} XP
                    {q.rewardTrophies > 0 ? ` · +${q.rewardTrophies} trophées` : ''}
                  </span>
                  {q.completed && <span className="text-emerald-300 font-semibold">Accomplie</span>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-[#8D98A8]">
          Jouez une partie pour activer vos objectifs quotidiens.
        </p>
      )}
    </section>
  );
}
