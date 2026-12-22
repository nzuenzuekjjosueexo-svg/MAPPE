import type { DailyQuestState, UserStats } from '../types';
import { translateQuest, useI18n } from '../i18n';
import { IconCheck, IconGift } from './Icons';

interface DailyQuestsCardProps {
  stats: UserStats | null;
  compact?: boolean;
}

export function DailyQuestsCard({ stats, compact = false }: DailyQuestsCardProps) {
  const { locale, t } = useI18n();
  const daily: DailyQuestState | undefined = stats?.dailyQuests;
  const winStreak = stats?.winStreak ?? 0;
  const bestWinStreak = stats?.bestWinStreak ?? 0;
  const koraWins = stats?.koraWins ?? 0;

  if (!daily && winStreak === 0 && bestWinStreak === 0 && koraWins === 0) {
    return null;
  }

  return (
    <section
      className="studio-card p-4 sm:p-5 flex flex-col gap-3"
      aria-label={t.dailyQuests.title}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-display font-bold tracking-tight text-slate-100">
          {compact ? t.dailyQuests.compactTitle : t.dailyQuests.title}
        </h2>

        {daily && (
          <span
            className={[
              'text-[11px] font-medium whitespace-nowrap',
              daily.firstWinClaimed ? 'text-emerald-300' : 'text-[#dfc47c]',
            ].join(' ')}
          >
            {daily.firstWinClaimed ? t.dailyQuests.firstWinDone : t.dailyQuests.firstWinBonus}
          </span>
        )}
      </div>

      {!compact && (
        <div className="grid grid-cols-3 divide-x divide-white/[0.07] py-2 border-y border-white/[0.07]">
          <div className="px-2 text-center">
            <div className="text-lg font-mono font-bold text-[#f3dfb0] tabular-nums">
              {winStreak}
            </div>
            <div className="text-[11px] text-[#93a1a8]">{t.dailyQuests.currentStreak}</div>
          </div>
          <div className="px-2 text-center">
            <div className="text-lg font-mono font-bold text-emerald-300 tabular-nums">
              {bestWinStreak}
            </div>
            <div className="text-[11px] text-[#93a1a8]">{t.dailyQuests.bestStreak}</div>
          </div>
          <div className="px-2 text-center">
            <div className="text-lg font-mono font-bold text-slate-200 tabular-nums">
              {koraWins}
            </div>
            <div className="text-[11px] text-[#93a1a8]">{t.dailyQuests.koraMoves}</div>
          </div>
        </div>
      )}

      {daily && daily.quests.length > 0 ? (
        <div className="divide-y divide-white/[0.065]">
          {daily.quests.map((q) => {
            const pct = q.target > 0 ? Math.min(100, Math.round((q.progress / q.target) * 100)) : 0;
            const localized = translateQuest(q.kind, q.title, q.description, locale);
            return (
              <div key={q.kind} className="py-2.5 first:pt-1 last:pb-0 flex items-center gap-3">
                <div
                  className={[
                    'w-8 h-8 rounded-lg grid place-items-center shrink-0 border',
                    q.completed
                      ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
                      : 'bg-white/[0.035] border-white/[0.075] text-[#D4AF37]',
                  ].join(' ')}
                >
                  {q.completed ? (
                    <IconCheck className="w-4 h-4" />
                  ) : (
                    <IconGift className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={[
                        'text-[13px] font-medium truncate',
                        q.completed ? 'text-emerald-200' : 'text-slate-100',
                      ].join(' ')}
                    >
                      {localized.title}
                    </span>
                    <span className="text-[11px] font-mono text-[#9fb0ae] shrink-0 whitespace-nowrap tabular-nums">
                      +{q.rewardXp} XP
                      {q.rewardTrophies > 0 ? ` · +${q.rewardTrophies}` : ''}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center gap-2.5">
                    <div className="flex-1 h-[4px] rounded-full bg-white/[0.075] overflow-hidden">
                      <div
                        className={[
                          'h-full rounded-full transition-[width] duration-300',
                          q.completed
                            ? 'bg-emerald-400'
                            : 'bg-gradient-to-r from-emerald-400 to-[#D4AF37]',
                        ].join(' ')}
                        style={{ width: `${Math.max(pct, pct > 0 ? 10 : 0)}%` }}
                      />
                    </div>
                    <span className="text-[10.5px] font-mono text-[#93a1a8] tabular-nums shrink-0">
                      {q.completed
                        ? t.dailyQuests.done
                        : `${Math.min(q.progress, q.target)}/${q.target}`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-1 flex items-center gap-3">
          <span className="w-8 h-8 rounded-lg bg-white/[0.035] border border-white/[0.075] grid place-items-center text-[#D4AF37] shrink-0">
            <IconGift className="w-4 h-4" />
          </span>
          <p className="text-xs text-[#9fb0ae]">{t.dailyQuests.emptyPrompt}</p>
        </div>
      )}
    </section>
  );
}
