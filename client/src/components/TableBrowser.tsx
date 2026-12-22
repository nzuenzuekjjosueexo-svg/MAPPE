import { useEffect, useState } from 'react';
import type { PublicRoomSummary, TableTheme } from '../types';
import { useI18n, type Messages } from '../i18n';
import { IconArrowLeft, IconCards, IconRefresh, IconShuffle } from './Icons';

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

const THEME_SWATCHES: Record<TableTheme, string> = {
  'felt-green': '#175c3c',
  'felt-burgundy': '#5e1726',
  wood: '#6b4529',
  midnight: '#16233f',
  'sable-royal': '#b78b4b',
  emeraude: '#0e6b54',
  ardoise: '#3d4756',
  'velours-nuit': '#3f2259',
};

function useAgo(timestamp: number | null, dict: Messages['tableBrowser']): string {
  const [, tick] = useState(0);
  useEffect(() => {
    if (timestamp == null) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [timestamp]);

  if (timestamp == null) return '';
  const s = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (s < 2) return dict.justNow;
  if (s < 60) {
    return dict.secAgoPrefix ? `${dict.secAgoPrefix} ${s} ${dict.secAgoSuffix}` : `${s}${dict.secAgoSuffix}`;
  }
  const m = Math.floor(s / 60);
  return dict.minAgoPrefix ? `${dict.minAgoPrefix} ${m} ${dict.minAgoSuffix}` : `${m}${dict.minAgoSuffix}`;
}

function Seats({ filled, total }: { filled: number; total: number }) {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={[
            'w-2 h-2 rounded-full border',
            i < filled ? 'bg-[#00D4FF] border-[#00D4FF]' : 'bg-transparent border-white/25',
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
  const { t } = useI18n();
  const swatch = THEME_SWATCHES[room.tableTheme] ?? THEME_SWATCHES['felt-green'];
  const themeLabel =
    t.tableBrowser.themes[room.tableTheme] ?? t.tableBrowser.themes['felt-green'];
  const names = room.players
    .map((p) => (p.isBot ? `${p.name} (${t.waitingRoom.botTag.toLowerCase()})` : p.name))
    .join(' · ');

  return (
    <li className="studio-card p-4 flex flex-col gap-3 transition hover:border-white/20 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xl font-bold tracking-[0.22em] text-slate-50">
              {room.code}
            </span>
            <span
              className="w-2.5 h-2.5 rounded-sm border border-white/25 shrink-0"
              style={{ backgroundColor: swatch }}
              title={`${t.tableBrowser.themePrefix} ${themeLabel}`}
              aria-hidden
            />
          </div>
          <p className="mt-0.5 text-xs text-[#8D98A8]">{themeLabel}</p>
        </div>
        <div className="text-right shrink-0 flex flex-col items-end gap-1">
          <div className="text-xs font-mono font-bold text-slate-200">
            {room.playerCount}/{room.maxPlayers}
          </div>
          <Seats filled={room.playerCount} total={room.maxPlayers} />
        </div>
      </div>

      <p className="text-xs text-[#B4BECB] truncate" title={names}>
        {names || t.tableBrowser.emptyTable}
      </p>

      {room.countdownSecondsLeft != null && (
        <p className="text-xs font-medium text-[#00D4FF]">
          {t.tableBrowser.startsInPrefix} {room.countdownSecondsLeft} s
        </p>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => onJoin(room.code)}
        className="btn-primary mt-auto min-h-[42px] py-2 rounded-xl text-sm"
      >
        {room.seatsLeft <= 1
          ? t.tableBrowser.joinSeatSingular
          : `${t.app.join} · ${room.seatsLeft} ${t.tableBrowser.joinSeatPlural}`}
      </button>
    </li>
  );
}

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
  const { t } = useI18n();
  const ago = useAgo(lastUpdated, t.tableBrowser);
  const ready = connected && playerName.trim().length > 0;

  useEffect(() => {
    onRefresh();
    const id = setInterval(onRefresh, 4000);
    return () => clearInterval(id);
  }, [onRefresh]);

  return (
    <div className="app-shell">
      <div className="w-full max-w-4xl mx-auto px-1 sm:px-4 py-3 sm:py-6 animate-fade-in min-w-0">
        <header className="hidden lg:flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary min-h-[42px] px-3.5 rounded-xl text-sm shrink-0"
          >
            <IconArrowLeft className="w-4 h-4" />
            <span>{t.common.home}</span>
          </button>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-50 text-center truncate min-w-0">
            {t.tableBrowser.title}
          </h1>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label={t.tableBrowser.refreshAria}
            className="btn-secondary min-h-[42px] min-w-[42px] px-3 rounded-xl text-sm shrink-0"
          >
            <IconRefresh className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </header>

        <div className="studio-hero p-4 sm:p-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-slate-50">
              {t.tableBrowser.joinFreeTitle}
            </h2>
            <p className="text-xs text-[#B4BECB] mt-0.5">
              {ready
                ? t.tableBrowser.readyDesc
                : t.tableBrowser.needNameDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onRandom}
            disabled={!ready}
            className="btn-primary min-h-[44px] px-5 py-2.5 rounded-xl text-sm shrink-0"
          >
            <IconShuffle className="w-4 h-4" />
            <span>{t.tableBrowser.randomTableBtn}</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm bg-rose-500/12 border border-rose-500/35 text-rose-200 animate-pop-in"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onClearError}
              className="shrink-0 underline text-xs hover:text-white"
            >
              {t.common.close}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8D98A8]">
            {rooms.length}{' '}
            {rooms.length > 1 ? t.tableBrowser.availablePlural : t.tableBrowser.availableSingular}
          </h2>
          <div className="flex items-center gap-2">
            {ago && (
              <span className="text-xs text-[#8D98A8]">
                {t.tableBrowser.updatedLabel} {ago}
              </span>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label={t.tableBrowser.refreshAria}
              className="lg:hidden btn-secondary min-h-[32px] min-w-[32px] px-2 rounded-lg text-xs"
            >
              <IconRefresh className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {rooms.length === 0 ? (
          <div className="studio-card p-10 text-center">
            <IconCards className="w-8 h-8 mx-auto mb-3 text-[#8D98A8]" />
            <p className="text-slate-100 font-semibold">{t.tableBrowser.noOpenTables}</p>
            <p className="mt-1 text-xs text-[#8D98A8] max-w-sm mx-auto">
              {t.tableBrowser.noOpenTablesHint}
            </p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => (
              <RoomCard key={room.code} room={room} disabled={!ready} onJoin={onJoin} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
