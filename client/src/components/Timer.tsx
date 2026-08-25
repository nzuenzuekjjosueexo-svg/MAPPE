import type { CSSProperties } from 'react';
import { useTurnTimer } from '../hooks/useTurnTimer';

export interface TimerProps {
  /** Fin du chrono sur l'horloge CLIENT (dérive déjà corrigée par useGame). */
  endsAt: number | null;
  /** Durée totale annoncée par le serveur (40 s par défaut). */
  durationMs: number;
  /** Le chrono tourne (phase « les autres répondent »). */
  active: boolean;
}

const R = 26;
const C = 2 * Math.PI * R;

/**
 * Compteur central discret, gravé dans le feutre au-dessus du pli.
 *
 * Remplace l'ancienne barre `position: fixed` en haut d'écran, qui entrait en
 * conflit avec l'encoche des téléphones. Reste strictement serveur-autoritaire :
 * la seule source est `endsAt`, `useTurnTimer` ne fait que lisser l'affichage.
 */
export function Timer({ endsAt, durationMs, active }: TimerProps) {
  const { progress, seconds, urgent } = useTurnTimer(endsAt, durationMs, active);

  if (!active || seconds <= 0) return null;

  const color = urgent ? '#fb7185' : progress > 0.45 ? '#22d3ee' : '#fbbf24';

  return (
    <div
      className="absolute left-1/2 -translate-x-1/2 z-[6] pointer-events-none"
      style={{ top: 'calc(50% + 92px)' }}
    >
      <div className="relative grid place-items-center w-[3.6rem] h-[3.6rem]">
        <svg viewBox="0 0 60 60" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle
            cx="30"
            cy="30"
            r={R}
            fill="rgba(6,9,14,0.55)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="2"
          />
          <circle
            cx="30"
            cy="30"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
            style={{ filter: `drop-shadow(0 0 6px ${color})` } as CSSProperties}
          />
        </svg>
        <span
          className={[
            'relative font-display font-bold tabular-nums leading-none',
            urgent ? 'text-2xl' : 'text-xl',
          ].join(' ')}
          style={{ color }}
        >
          {seconds}
        </span>
      </div>
      <p role="status" className="sr-only">
        {seconds} seconde{seconds > 1 ? 's' : ''} restantes
      </p>
    </div>
  );
}
