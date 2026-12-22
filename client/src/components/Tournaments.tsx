import { FormEvent, useEffect, useState } from 'react';
import type { TournamentFormat, TournamentSummary } from '../types';
import { useI18n } from '../i18n';
import { IconArrowLeft, IconRefresh, IconTrophy } from './Icons';

interface TournamentsProps {
  tournaments: TournamentSummary[];
  displayName?: string;
  onSaveDisplayName?: (name: string) => Promise<boolean>;
  error: string | null;
  onRefresh: () => void;
  onCreate: (
    name: string,
    format: TournamentFormat,
    maxPlayers: number,
    playersPerMatch: number,
  ) => Promise<boolean>;
  onJoin: (tournamentId: string) => Promise<boolean>;
  onView: (tournamentId: string) => void;
  onBack: () => void;
  onClearError: () => void;
}

export function Tournaments({
  tournaments,
  displayName = '',
  onSaveDisplayName,
  error,
  onRefresh,
  onCreate,
  onJoin,
  onView,
  onBack,
  onClearError,
}: TournamentsProps) {
  const { t } = useI18n();
  const formatLabels: Record<TournamentFormat, string> = {
    single_elim: t.tournaments.singleElim,
    round_robin: t.tournaments.roundRobin,
  };
  const [showCreate, setShowCreate] = useState(false);
  const [listTab, setListTab] = useState<'active' | 'completed'>('active');
  const [pseudoDraft, setPseudoDraft] = useState(displayName);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('single_elim');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [playersPerMatch, setPlayersPerMatch] = useState(4);
  const [busy, setBusy] = useState(false);

  const activeTournaments = tournaments.filter(
    (t) => t.status === 'registration' || t.status === 'in_progress',
  );
  const completedTournaments = tournaments.filter((t) => t.status === 'completed');
  const shownTournaments = listTab === 'active' ? activeTournaments : completedTournaments;

  useEffect(() => {
    if (displayName) setPseudoDraft(displayName);
  }, [displayName]);

  // [MODIF] Anti-rebond 300 ms pour enregistrer le pseudo sans multiplier les appels réseau.
  useEffect(() => {
    if (!onSaveDisplayName) return;
    const trimmed = pseudoDraft.trim();
    if (!trimmed || trimmed === displayName) return;
    const timer = window.setTimeout(() => {
      void onSaveDisplayName(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [pseudoDraft, displayName, onSaveDisplayName]);

  useEffect(() => {
    onRefresh();
    const id = setInterval(onRefresh, 5000);
    return () => clearInterval(id);
  }, [onRefresh]);

  const ensurePseudo = async () => {
    const trimmed = pseudoDraft.trim();
    if (onSaveDisplayName && trimmed && trimmed !== displayName) {
      await onSaveDisplayName(trimmed);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    await ensurePseudo();
    const ok = await onCreate(name.trim(), format, maxPlayers, playersPerMatch);
    setBusy(false);
    if (ok) {
      setShowCreate(false);
      setName('');
    }
  };

  const handleJoin = async (id: string) => {
    if (busy) return;
    setBusy(true);
    await ensurePseudo();
    await onJoin(id);
    setBusy(false);
  };

  return (
    <div className="app-shell">
      <div className="w-full max-w-4xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="hidden lg:inline-flex btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm shrink-0"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>{t.common.home}</span>
          </button>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-50 truncate">
            {t.tournaments.title}
          </h1>
          <button
            type="button"
            onClick={onRefresh}
            aria-label={t.tournaments.refreshAria}
            className="btn-secondary min-h-[42px] min-w-[42px] px-3 rounded-xl text-sm shrink-0"
          >
            <IconRefresh className="w-4 h-4" />
          </button>
        </header>

        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr] items-stretch">
          {/* Colonne gauche : Pseudo & création */}
          <section className="studio-card p-5 flex flex-col">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-xl bg-[#1E212C] border border-white/10 grid place-items-center text-amber-400 shrink-0">
                <IconTrophy className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-display font-bold text-slate-50">
                  {t.tournaments.organizeTitle}
                </h2>
                <p className="text-xs text-[#8D98A8]">{t.tournaments.organizeSub}</p>
              </div>
            </div>

            {onSaveDisplayName && (
              <label className="flex flex-col gap-1.5 mb-4">
                <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
                  {t.tournaments.pseudoLabel}
                </span>
                <input
                  value={pseudoDraft}
                  onChange={(e) => setPseudoDraft(e.target.value)}
                  onBlur={() => void ensurePseudo()}
                  placeholder={t.tournaments.pseudoPlaceholder}
                  maxLength={20}
                  className="px-4 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
                />
              </label>
            )}

            <button
              type="button"
              onClick={() => {
                onClearError();
                setShowCreate((v) => !v);
              }}
              className="btn-primary w-full min-h-[46px] rounded-xl text-sm"
            >
              {showCreate ? t.tournaments.closeForm : t.tournaments.createBtn}
            </button>

            {showCreate && (
              <form onSubmit={handleCreate} className="mt-4 pt-4 border-t border-white/8 flex flex-col gap-3.5 animate-fade-in">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
                    {t.tournaments.nameLabel}
                  </span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t.tournaments.namePlaceholder}
                    maxLength={40}
                    className="px-4 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 placeholder:text-slate-500 outline-none focus:border-[#00D4FF]"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
                    {t.tournaments.formatLabel}
                  </span>
                  <div className="grid grid-cols-2 gap-1 seg-track">
                    {(['single_elim', 'round_robin'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        data-active={format === f}
                        onClick={() => setFormat(f)}
                        className="seg-btn py-2 text-xs font-semibold"
                      >
                        {formatLabels[f]}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-[#8D98A8] leading-relaxed">
                    {format === 'single_elim'
                      ? t.tournaments.singleElimHint
                      : t.tournaments.roundRobinHint}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
                      {t.tournaments.maxPlayersLabel}
                    </span>
                    <select
                      value={maxPlayers}
                      onChange={(e) => setMaxPlayers(Number(e.target.value))}
                      className="px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 outline-none focus:border-[#00D4FF]"
                    >
                      {[4, 6, 8, 12, 16, 24, 32].map((n) => (
                        <option key={n} value={n} className="bg-[#171922]">
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8D98A8]">
                      {t.tournaments.playersPerTableLabel}
                    </span>
                    <select
                      value={playersPerMatch}
                      onChange={(e) => setPlayersPerMatch(Number(e.target.value))}
                      className="px-3.5 py-2.5 rounded-xl bg-[#11131B] border border-white/10 text-slate-50 outline-none focus:border-[#00D4FF]"
                    >
                      {[2, 3, 4].map((n) => (
                        <option key={n} value={n} className="bg-[#171922]">
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!name.trim() || busy}
                  className="btn-primary min-h-[44px] rounded-xl text-sm"
                >
                  {busy ? t.tournaments.creating : t.tournaments.openRegBtn}
                </button>
              </form>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-xs bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={onClearError}
                  className="shrink-0 underline hover:text-white"
                >
                  {t.common.close}
                </button>
              </div>
            )}
          </section>

          {/* Colonne droite : Liste */}
          <section className="studio-card p-5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="grid grid-cols-2 gap-1 seg-track flex-1">
                <button
                  type="button"
                  data-active={listTab === 'active'}
                  onClick={() => setListTab('active')}
                  className="seg-btn py-1.5 px-3 text-xs font-semibold"
                >
                  {t.tournaments.tabActive} ({activeTournaments.length})
                </button>
                <button
                  type="button"
                  data-active={listTab === 'completed'}
                  onClick={() => setListTab('completed')}
                  className="seg-btn py-1.5 px-3 text-xs font-semibold"
                >
                  {t.tournaments.tabCompleted} ({completedTournaments.length})
                </button>
              </div>
            </div>

            {shownTournaments.length === 0 ? (
              <div className="flex-1 grid place-items-center text-sm text-[#8D98A8] py-10 text-center">
                <p>
                  {listTab === 'active'
                    ? t.tournaments.emptyActive
                    : t.tournaments.emptyCompleted}
                </p>
              </div>
            ) : (
              <ul className="grid gap-2.5">
                {shownTournaments.map((tourney) => {
                  const full = tourney.playerCount >= tourney.maxPlayers;
                  const open = tourney.status === 'registration';
                  const finished = tourney.status === 'completed';
                  return (
                    <li
                      key={tourney.id}
                      className="studio-subcard flex items-center gap-3 p-3.5 animate-pop-in"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-50 truncate">{tourney.name}</p>
                        <p className="text-xs text-[#8D98A8] mt-0.5">
                          {formatLabels[tourney.format]} · {tourney.playerCount}/{tourney.maxPlayers}{' '}
                          {t.tournaments.playersWord} · {tourney.playersPerMatch}/{t.tournaments.perTable}
                          {!open && !finished && ` · ${t.tournaments.inProgress}`}
                          {finished && tourney.championName && (
                            <span className="text-amber-300 font-semibold">
                              {' '}
                              · {t.tournaments.champion}: {tourney.championName}
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => (open ? handleJoin(tourney.id) : onView(tourney.id))}
                        disabled={busy || (open && full)}
                        className="btn-primary shrink-0 px-4 min-h-[40px] rounded-xl text-xs"
                      >
                        {open ? (full ? t.tournaments.full : t.tournaments.join) : t.tournaments.view}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
