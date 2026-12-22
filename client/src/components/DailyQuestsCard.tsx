import type { DailyQuestState, UserStats } from '../types';
import { IconCheck } from './Icons';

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
    <section
      className="arcade-mission-card p-3.5 sm:p-4 flex flex-col gap-3"
      aria-label="Missions du jour et séries"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-sm sm:text-base font-display font-black uppercase tracking-wider text-white drop-shadow-[0_2px_0_rgba(146,64,14,0.85)]">
          {compact ? 'Mission du jour' : 'Missions du jour & séries'}
        </h2>

        {daily && (
          <span
            className={[
              'px-2.5 py-0.5 rounded-full text-[0.68rem] font-display font-extrabold border-2 shadow-sm',
              daily.firstWinClaimed
                ? 'bg-emerald-500 border-emerald-100 text-white'
                : 'bg-[#7c2d12]/80 border-[#ffea94] text-[#fff6cc]',
            ].join(' ')}
          >
            {daily.firstWinClaimed ? '1re victoire validée ✓' : '1re vict. : +30 XP'}
          </span>
        )}
      </div>

      {!compact && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-[#7c2d12]/60 border-2 border-[#ffea94]/70 p-2.5 text-center">
            <div className="text-lg font-display font-black text-[#ffe478] tabular-nums">
              {winStreak}
            </div>
            <div className="text-[0.68rem] font-bold text-[#fff4c4]">Série actuelle</div>
          </div>
          <div className="rounded-2xl bg-[#7c2d12]/60 border-2 border-[#ffea94]/70 p-2.5 text-center">
            <div className="text-lg font-display font-black text-emerald-300 tabular-nums">
              {bestWinStreak}
            </div>
            <div className="text-[0.68rem] font-bold text-[#fff4c4]">Record série</div>
          </div>
          <div className="rounded-2xl bg-[#7c2d12]/60 border-2 border-[#ffea94]/70 p-2.5 text-center">
            <div className="text-lg font-display font-black text-sky-200 tabular-nums">
              {koraWins}
            </div>
            <div className="text-[0.68rem] font-bold text-[#fff4c4]">Coups Kora</div>
          </div>
        </div>
      )}

      {daily && daily.quests.length > 0 ? (
        <div className="flex flex-col gap-2">
          {daily.quests.map((q) => {
            const pct = q.target > 0 ? Math.min(100, Math.round((q.progress / q.target) * 100)) : 0;
            return (
              <div
                key={q.kind}
                className={[
                  'p-2.5 sm:p-3 flex items-center gap-3 transition',
                  q.completed ? 'arcade-quest-row--done' : 'arcade-quest-row',
                ].join(' ')}
              >
                <div className="w-11 h-11 rounded-xl bg-white/95 border-2 border-white shadow-inner grid place-items-center shrink-0 overflow-hidden">
                  {q.completed ? (
                    <IconCheck className="w-6 h-6 text-emerald-600" />
                  ) : (
                    <img
                      src="/assets/ui/gift-box.jpg"
                      alt="Récompense de mission"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-[0.82rem] font-display font-extrabold text-white drop-shadow-[0_1px_0_rgba(0,0,0,0.45)] truncate">
                      {q.title}
                    </span>
                    <span className="text-[0.68rem] font-display font-extrabold text-[#fff2c2] shrink-0 whitespace-nowrap">
                      +{q.rewardXp} XP
                      {q.rewardTrophies > 0 ? ` · +${q.rewardTrophies}🏆` : ''}
                    </span>
                  </div>

                  <div className="mt-1.5 relative h-5 arcade-progress-track flex items-center justify-center">
                    <div
                      className={[
                        'absolute inset-y-0 left-0 transition-[width] duration-300',
                        q.completed ? 'bg-emerald-300' : 'arcade-progress-fill-amber',
                      ].join(' ')}
                      style={{ width: `${Math.max(pct, pct > 0 ? 12 : 0)}%` }}
                    />
                    <span className="relative z-10 text-[10.5px] font-display font-black text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)] tabular-nums">
                      {q.completed
                        ? 'Accomplie ✓'
                        : `${Math.min(q.progress, q.target)}/${q.target}`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="arcade-quest-row p-3 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/95 border-2 border-white overflow-hidden shrink-0">
            <img
              src="/assets/ui/gift-box.jpg"
              alt="Mission du jour"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-xs font-bold text-white drop-shadow-[0_1px_0_rgba(0,0,0,0.4)]">
            Joue une partie pour activer tes missions quotidiennes !
          </p>
        </div>
      )}
    </section>
  );
}
