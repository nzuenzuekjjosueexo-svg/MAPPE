import { useEffect, useState } from 'react';
import type { PublicRoomSummary, TableTheme } from '../types';

export interface TableBrowserProps {
  rooms: PublicRoomSummary[];
  loading: boolean;
  lastUpdated: number | null;
  playerName: string;
  connected: boolean;
  error: string | null;
  onRefresh: () => void;
  onJoin: (code: string) => void;
  onRandom: () => void;
  onBack: () => void;
  onClearError: () => void;
}

/** Nom lisible + pastille de couleur pour chaque décor de table. */
const THEME_META: Record<TableTheme, { label: string; swatch: string }> = {
  'felt-green': { label: 'Feutre vert', swatch: '#175c3c' },
  'felt-burgundy': { label: 'Bordeaux', swatch: '#5e1726' },
  wood: { label: 'Bois', swatch: '#6b4529' },
  midnight: { label: 'Bleu nuit', swatch: '#16233f' },
};

function themeMeta(theme: TableTheme) {
  return THEME_META[theme] ?? THEME_META['felt-green'];
}

/** « il y a 4 s », rafraîchi localement pour ne pas paraître figé. */
function useAgo(timestamp: number | null): string {
  const [, tick] = useState(0);
  useEffect(() => {
    if (timestamp == null) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [timestamp]);

  if (timestamp == null) return '';
  const s = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (s < 2) return 'à l’instant';
  if (s < 60) return `il y a ${s} s`;
  return `il y a ${Math.floor(s / 60)} min`;
}

function Seats({ filled, total }: { filled: number; total: number }) {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={[
            'w-2 h-2 rounded-full border',
            i < filled
              ? 'bg-cyan-400 border-cyan-300 shadow-[0_0_6px] shadow-cyan-400/60'
              : 'bg-transparent border-white/25',
          ].join(' ')}
        />
      ))}
    </span>
  );
}

function RoomCard({
  room,
  disabled,
  onJoin,
}: {
  room: PublicRoomSummary;
  disabled: boolean;
  onJoin: (code: string) => void;
}) {
  const meta = themeMeta(room.tableTheme);
  const names = room.players.map((p) => (p.isBot ? `🤖 ${p.name}` : p.name)).join(' · ');

  return (
    <li className="glass rounded-2xl p-4 flex flex-col gap-3 transition hover:border-cyan-400/30">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-display text-2xl font-bold tracking-[0.28em] text-white/90">
              {room.code}
            </span>
            <span
              className="w-3 h-3 rounded-full border border-white/25 shrink-0"
              style={{ backgroundColor: meta.swatch }}
              title={`Décor : ${meta.label}`}
              aria-hidden
            />
          </div>
          <p className="mt-0.5 text-[0.68rem] uppercase tracking-wider text-white/40">
            {meta.label}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-semibold text-white/85">
            {room.playerCount}/{room.maxPlayers}
          </div>
          <Seats filled={room.playerCount} total={room.maxPlayers} />
        </div>
      </div>

      <p className="text-xs text-white/55 truncate" title={names}>
        {names || 'Table vide'}
      </p>

      {room.countdownSecondsLeft != null && (
        <p className="text-xs text-cyan-200 flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" aria-hidden />
          Démarrage dans {room.countdownSecondsLeft} s
        </p>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => onJoin(room.code)}
        className="mt-auto min-h-[44px] py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/20 transition hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
      >
        Rejoindre · {room.seatsLeft} place{room.seatsLeft > 1 ? 's' : ''} libre
        {room.seatsLeft > 1 ? 's' : ''}
      </button>
    </li>
  );
}

/**
 * Navigateur de tables publiques : liste les salons ouverts et permet d'en
 * rejoindre un, ou d'en tirer un au hasard.
 */
export function TableBrowser({
  rooms,
  loading,
  lastUpdated,
  playerName,
  connected,
  error,
  onRefresh,
  onJoin,
  onRandom,
  onBack,
  onClearError,
}: TableBrowserProps) {
  const ago = useAgo(lastUpdated);
  const ready = connected && playerName.trim().length > 0;

  // Rafraîchissement périodique tant que l'écran est monté (polling, cf. spec C.5).
  useEffect(() => {
    onRefresh();
    const id = setInterval(onRefresh, 4000);
    return () => clearInterval(id);
  }, [onRefresh]);

  return (
    <div className="app-shell flex justify-center">
      <div className="w-full max-w-3xl animate-fade-in">
        <div className="flex items-center justify-between gap-3 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10"
          >
            ← Retour
          </button>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-glow">Tables ouvertes</h1>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-white/70 bg-white/5 border border-white/10 transition hover:bg-white/10 disabled:opacity-50"
          >
            {loading ? '…' : '↻'}
          </button>
        </div>

        <button
          type="button"
          onClick={onRandom}
          disabled={!ready}
          className="w-full min-h-[56px] py-4 rounded-2xl font-semibold text-white bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-cyan-500/25 transition-all hover:shadow-cyan-500/45 hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
        >
          🎲 Table au hasard
        </button>
        <p className="mt-2 mb-5 text-center text-xs text-white/40">
          {ready
            ? 'Vous êtes placé aléatoirement sur une table libre — ou une nouvelle s’ouvre.'
            : 'Choisissez d’abord un pseudo sur l’accueil.'}
        </p>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/15 border border-rose-500/40 text-rose-100 animate-pop-in"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onClearError}
              className="shrink-0 text-rose-200/70 hover:text-rose-100 underline text-xs"
            >
              Fermer
            </button>
          </div>
        )}

        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-white/70">
            {rooms.length} table{rooms.length > 1 ? 's' : ''} joignable
            {rooms.length > 1 ? 's' : ''}
          </h2>
          {ago && <span className="text-xs text-white/35">Actualisé {ago}</span>}
        </div>

        {rooms.length === 0 ? (
          <div className="glass rounded-2xl p-10 text-center">
            <div className="text-4xl mb-3 opacity-50" aria-hidden>
              🪑
            </div>
            <p className="text-white/70 font-semibold">Aucune table ouverte</p>
            <p className="mt-1.5 text-sm text-white/45">
              Lancez « Table au hasard » : une table publique s’ouvrira et les autres joueurs
              pourront vous y rejoindre.
            </p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {rooms.map((room) => (
              <RoomCard key={room.code} room={room} disabled={!ready} onJoin={onJoin} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
