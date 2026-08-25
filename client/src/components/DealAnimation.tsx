import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { usePrefs } from '../prefs/PrefsContext';

export interface DealAnimationProps {
  playerCount: number;
  onDone: () => void;
}

/** Durée nominale de l'overlay à rythme « Normal » (cf. .deal-overlay, styles.css). */
const BASE_OVERLAY_MS = 2700;

/**
 * Directions de vol vers chaque siège, sens horaire depuis le bas — même
 * convention que `rotateSeats` / `SEAT_LAYOUTS` (utils/seat.ts).
 */
function targets(n: number): Array<{ tx: number; ty: number; rot: number }> {
  const down = { tx: 0, ty: 240, rot: 4 };
  const left = { tx: -340, ty: 40, rot: -10 };
  const up = { tx: 0, ty: -240, rot: -4 };
  const right = { tx: 340, ty: 40, rot: 10 };
  if (n <= 2) return [down, up];
  if (n === 3) return [down, left, right];
  return [down, left, up, right];
}

/**
 * Mélange puis distribution : 5 tours de table, une carte par joueur et par
 * tour — exactement l'ordre de `dealHands` côté serveur.
 *
 * Toutes les durées sont pilotées par `--card-speed`, donc par le réglage
 * Rapide / Normal / Cinéma. En mode « animations réduites », l'overlay se
 * contente d'un fondu très court.
 */
export function DealAnimation({ playerCount, onDone }: DealAnimationProps) {
  const { paceMult, reducedMotion } = usePrefs();

  const n = Math.max(2, Math.min(4, playerCount));

  // paceMult vaut 0 en mode animations réduites : on garde un minimum visible.
  const overlayMs = reducedMotion ? 260 : Math.round(BASE_OVERLAY_MS * (paceMult || 1));

  // `onDone` est lu via une ref : un appelant qui passerait une lambda inline
  // relancerait sinon le minuteur à chaque rendu et l'overlay ne se fermerait
  // jamais tant que la table se rafraîchit (chrono, cartes posées…).
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const t = setTimeout(() => onDoneRef.current(), overlayMs);
    return () => clearTimeout(t);
  }, [overlayMs]);

  const flying = useMemo(() => {
    const dirs = targets(n);
    // 5 cartes par joueur, distribuées un tour de table à la fois.
    return Array.from({ length: n * 5 }, (_, i) => ({
      dir: dirs[i % dirs.length],
      delay: 1.05 + i * 0.07,
    }));
  }, [n]);

  if (reducedMotion) {
    return (
      <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 backdrop-blur-sm animate-fade-in">
        <p className="text-sm uppercase tracking-[0.3em] text-white/70">Distribution…</p>
      </div>
    );
  }

  return (
    <div className="deal-overlay fixed inset-0 z-[60] grid place-items-center bg-black/75 backdrop-blur-md">
      <div className="flex flex-col items-center gap-8">
        <p className="text-sm uppercase tracking-[0.3em] text-white/60 animate-fade-in">
          Distribution…
        </p>

        <div
          className="relative"
          style={{ width: 'var(--cw-xl)', height: 'calc(var(--cw-xl) * var(--card-ratio))' }}
        >
          {/* Le talon que l'on riffle */}
          <div className="deal-deck absolute inset-0">
            {Array.from({ length: 6 }, (_, i) => (
              <div
                key={i}
                className="card-back absolute inset-0 rounded-xl"
                style={{ transform: `translate(${i * 1.5}px, ${-i * 1.5}px)` }}
              />
            ))}
          </div>

          {/* Les cartes qui filent vers les sièges */}
          {flying.map(({ dir, delay }, i) => (
            <div
              key={i}
              className="deal-card card-back absolute inset-0 rounded-xl"
              style={
                {
                  '--tx': `${dir.tx}px`,
                  '--ty': `${dir.ty}px`,
                  '--rot': `${dir.rot}deg`,
                  animationDelay: `calc(${delay}s * var(--card-speed))`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
