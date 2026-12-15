import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import type {
  AvatarFrameId,
  BattleBannerId,
  NameStyleId,
  PlayerTitleId,
  TableTheme,
} from '../types';
import { usePrefs } from '../prefs/PrefsContext';
import { sfx } from '../audio/sfx';
import { haptics } from '../utils/haptics';
import { fx } from '../fx/engine';
import {
  resolveBattleBannerClass,
  resolvePlayerTitleLabel,
} from '../utils/playerCosmetics';
import { PlayerAvatar, StyledPlayerName } from './PlayerBadgeParts';

/* ==========================================================================
   Ouverture de partie — remplace le simple fondu d'avant-distribution.

   Déroulé (durées NOMINALES au rythme « Normal », toutes multipliées par
   `paceMult`) :
     0 ms      le fond s'assombrit, le halo de feutre se dévoile
     380 ms    les joueurs entrent un par un depuis leur bord de table
     ~1,3 s    le titre (« VS » ou le nombre de joueurs) s'inscrit au centre
     ~1,8 s    décompte 3 · 2 · 1, un chiffre toutes les 420 ms
     ~3,1 s    balayage lumineux + onde de choc, puis disparition
     ≤ 3,5 s   `onDone`

   En animations réduites (`paceMult === 0`) : un titre statique et `onDone`
   au bout de 420 ms. `onDone` est appelé DANS TOUS LES CAS.
   ========================================================================== */

export interface MatchIntroPlayer {
  id: string;
  name: string;
  /** Adversaire synthétique : pastille grisée + étiquette « BOT ». */
  isBot?: boolean;
  /** Le joueur local : pastille dorée, placée en bas de scène. */
  isSelf?: boolean;
  avatarUrl?: string | null;
  nameStyle?: NameStyleId;
  playerTitle?: PlayerTitleId;
  avatarFrame?: AvatarFrameId;
  battleBanner?: BattleBannerId;
  battleStatLabel?: string | null;
}

export interface MatchIntroProps {
  /** Roster dans l'ordre de table. Le joueur local est ramené en bas. */
  players: MatchIntroPlayer[];
  /** Décor de la salle : teinte le halo derrière la scène. */
  tableTheme: TableTheme;
  /** Code de salle affiché sous le titre. */
  roomCode: string;
  seriesTarget?: 1 | 2;
  seriesRound?: number;
  /**
   * Appelé une fois l'ouverture terminée. Lu via une ref : une lambda inline
   * ne relance jamais le minuteur.
   */
  onDone: () => void;
}

/** Durées nominales, en ms, au rythme « Normal ». */
const BASE = {
  rosterStart: 380,
  rosterStep: 220,
  titleGap: 60,
  titleHold: 520,
  titleTail: 240,
  countStep: 420,
  digitTail: 120,
  sweepMs: 380,
  reducedMs: 420,
} as const;

/** Libellés des décors (miroir des thèmes serveur). */
const THEME_LABELS: Record<TableTheme, string> = {
  'felt-green': 'Feutre vert',
  'felt-burgundy': 'Feutre bordeaux',
  wood: 'Table en bois',
  midnight: 'Minuit',
  'sable-royal': 'Sable royal',
  emeraude: 'Émeraude',
  ardoise: 'Ardoise',
  'velours-nuit': 'Velours de nuit',
};

interface IntroSpot {
  /** % de la largeur de la scène. */
  left: number;
  /** % de la hauteur de la scène. */
  top: number;
  /** Décalage d'entrée en px, depuis le bord de table du joueur. */
  fromX: number;
  fromY: number;
}

/**
 * Positions de scène, même convention que `seatPositions` : l'index 0 est
 * toujours le joueur local, puis sens horaire.
 */
const SPOTS: Record<2 | 3 | 4, IntroSpot[]> = {
  2: [
    { left: 50, top: 84, fromX: 0, fromY: 220 },
    { left: 50, top: 16, fromX: 0, fromY: -220 },
  ],
  3: [
    { left: 50, top: 86, fromX: 0, fromY: 220 },
    { left: 17, top: 30, fromX: -260, fromY: 0 },
    { left: 83, top: 30, fromX: 260, fromY: 0 },
  ],
  4: [
    { left: 50, top: 86, fromX: 0, fromY: 220 },
    { left: 13, top: 52, fromX: -280, fromY: 0 },
    { left: 50, top: 14, fromX: 0, fromY: -220 },
    { left: 87, top: 52, fromX: 280, fromY: 0 },
  ],
};

function spotsFor(count: number): IntroSpot[] {
  const table = SPOTS[Math.min(4, Math.max(2, count)) as 2 | 3 | 4];
  return Array.from({ length: Math.max(0, count) }, (_, i) => table[i % table.length]);
}

interface IntroPlan {
  reduced: boolean;
  /** Instants absolus, en ms, depuis le montage. */
  roster: number[];
  titleAt: number;
  titleDurMs: number;
  countAt: number;
  digits: number[];
  digitDurMs: number;
  sweepAt: number;
  sweepMs: number;
  rosterDurMs: number;
  totalMs: number;
}

function buildPlan(count: number, mult: number): IntroPlan {
  if (mult <= 0) {
    return {
      reduced: true,
      roster: [],
      titleAt: 0,
      titleDurMs: 0,
      countAt: 0,
      digits: [],
      digitDurMs: 0,
      sweepAt: 0,
      sweepMs: 0,
      rosterDurMs: 0,
      totalMs: BASE.reducedMs,
    };
  }
  const ms = (v: number) => Math.round(v * mult);
  const roster = Array.from({ length: count }, (_, i) =>
    ms(BASE.rosterStart + i * BASE.rosterStep),
  );
  const titleAt = ms(BASE.rosterStart + count * BASE.rosterStep + BASE.titleGap);
  const countAt = titleAt + ms(BASE.titleHold);
  const digits = [0, 1, 2].map((k) => countAt + ms(k * BASE.countStep));
  const sweepAt = countAt + ms(3 * BASE.countStep);
  const sweepMs = ms(BASE.sweepMs);
  return {
    reduced: false,
    roster,
    titleAt,
    titleDurMs: countAt - titleAt + ms(BASE.titleTail),
    countAt,
    digits,
    digitDurMs: ms(BASE.countStep + BASE.digitTail),
    sweepAt,
    sweepMs,
    rosterDurMs: ms(520),
    totalMs: sweepAt + sweepMs,
  };
}

export function MatchIntro({
  players,
  tableTheme,
  roomCode,
  seriesTarget,
  seriesRound,
  onDone,
}: MatchIntroProps) {
  const { paceMult, fxMult, reducedMotion } = usePrefs();

  // `onDone` en ref : un appelant qui passe une lambda inline relancerait
  // sinon le minuteur à chaque rendu et l'overlay ne se fermerait JAMAIS.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // Idem pour l'intensité : elle ne doit pas redémarrer la mise en scène.
  const fxRef = useRef(fxMult);
  fxRef.current = fxMult;

  /** Le joueur local d'abord — même convention que `rotateSeats`. */
  const roster = useMemo(() => {
    const k = players.findIndex((p) => p.isSelf);
    return k > 0 ? [...players.slice(k), ...players.slice(0, k)] : [...players];
  }, [players]);

  const count = roster.length;
  const spots = useMemo(() => spotsFor(count), [count]);

  // Ne dépend QUE de primitives : l'identité du tableau `players` ne peut pas
  // relancer la séquence.
  const plan = useMemo(
    () => buildPlan(count, reducedMotion ? 0 : paceMult),
    [count, paceMult, reducedMotion],
  );

  useEffect(() => {
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, Math.max(0, ms)));
    };

    if (!plan.reduced) {
      at(0, () => sfx.play('shuffle'));
      plan.roster.forEach((t) => at(t, () => sfx.play('card-place')));
      at(plan.titleAt, () => sfx.play('card-flip'));
      plan.digits.forEach((t) => at(t, () => sfx.play('tick')));
      at(plan.sweepAt, () => {
        sfx.play('your-turn');
        haptics.buzz('your-turn');
        const intensity = fxRef.current;
        const x = window.innerWidth / 2;
        const y = window.innerHeight * 0.47;
        fx.shockwave(x, y, intensity, 186);
        fx.burst('sparkle', { x, y, intensity });
      });
    }

    at(plan.totalMs, () => onDoneRef.current());
    return () => timers.forEach((id) => clearTimeout(id));
  }, [plan]);

  const isBo3 = seriesTarget === 2;
  const roundNum = Math.max(1, seriesRound ?? 1);
  const titleMain = isBo3
    ? `MANCHE ${roundNum} / 3`
    : count === 2
      ? 'VS'
      : count >= 3
        ? `${count} JOUEURS`
        : 'LA MAPPE';
  const themeLabel = THEME_LABELS[tableTheme] ?? 'Table';
  const names = roster.map((p) => p.name).join(', ');

  if (plan.reduced) {
    return (
      <div className="match-intro match-intro--reduced" data-table-theme={tableTheme}>
        <div className="moment-veil" aria-hidden />
        <div className="intro-title">
          <span className="intro-title__main">{titleMain}</span>
          <span className="intro-title__sub">
            {isBo3 ? `Best-of-3 · ${themeLabel} · ${roomCode}` : `${themeLabel} · ${roomCode}`}
          </span>
        </div>
        <p className="sr-only" role="status">
          {isBo3 ? `Manche ${roundNum} sur 3. ` : 'Nouvelle partie. '}Joueurs : {names}.
        </p>
      </div>
    );
  }

  return (
    <div
      className="match-intro"
      data-table-theme={tableTheme}
      style={
        {
          '--intro-in-ms': '320ms',
          '--intro-out-ms': `${plan.sweepMs}ms`,
          '--intro-out-delay': `${plan.sweepAt}ms`,
          '--intro-roster-ms': `${plan.rosterDurMs}ms`,
          '--intro-title-ms': `${plan.titleDurMs}ms`,
          '--intro-digit-ms': `${plan.digitDurMs}ms`,
          '--intro-sweep-ms': `${plan.sweepMs}ms`,
          '--intro-sweep-delay': `${plan.sweepAt}ms`,
        } as CSSProperties
      }
    >
      <div className="moment-veil" aria-hidden />
      <div className="moment-halo" aria-hidden />

      <div className="intro-stage" aria-hidden>
        {roster.map((p, i) => {
          const spot = spots[i];
          if (!spot) return null;
          const bannerClass = resolveBattleBannerClass(p.battleBanner);
          const titleLabel = !p.isBot ? resolvePlayerTitleLabel(p.playerTitle) : null;
          return (
            <div
              key={p.id}
              className={`intro-player intro-battle-card ${bannerClass}`}
              data-self={p.isSelf ? 'true' : undefined}
              data-bot={p.isBot ? 'true' : undefined}
              style={
                {
                  left: `${spot.left}%`,
                  top: `${spot.top}%`,
                  '--from-x': `${spot.fromX}px`,
                  '--from-y': `${spot.fromY}px`,
                  '--intro-delay': `${plan.roster[i] ?? 0}ms`,
                } as CSSProperties
              }
            >
              <PlayerAvatar
                size="intro"
                name={p.name}
                avatarUrl={p.avatarUrl}
                avatarFrame={p.avatarFrame}
                isBot={p.isBot}
              />
              <StyledPlayerName
                name={p.name}
                nameStyle={p.nameStyle}
                isBot={p.isBot}
                nameClassName="intro-player__name"
              />
              {titleLabel && <span className="intro-player__title">{titleLabel}</span>}
              {p.isBot ? (
                <span className="intro-player__tag">BOT</span>
              ) : (
                p.battleStatLabel && (
                  <span className="intro-player__stat">{p.battleStatLabel}</span>
                )
              )}
            </div>
          );
        })}

        <div className="intro-title" style={{ '--intro-delay': `${plan.titleAt}ms` } as CSSProperties}>
          <span className="intro-title__main">{titleMain}</span>
          <span className="intro-title__sub">
            {isBo3 ? `Best-of-3 · ${themeLabel} · ${roomCode}` : `${themeLabel} · ${roomCode}`}
          </span>
        </div>

        <div className="intro-count">
          {[3, 2, 1].map((d, k) => (
            <span
              key={d}
              className="intro-count__digit"
              style={{ '--intro-delay': `${plan.digits[k]}ms` } as CSSProperties}
            >
              {d}
            </span>
          ))}
          {[3, 2, 1].map((d, k) => (
            <span
              key={`ring-${d}`}
              className="intro-count__ring"
              style={{ '--intro-delay': `${plan.digits[k]}ms` } as CSSProperties}
            />
          ))}
        </div>

        <div className="intro-sweep" />
      </div>

      <p className="sr-only" role="status">
        Nouvelle partie sur la table {roomCode}. Joueurs : {names}. La donne commence.
      </p>
    </div>
  );
}
