import { useEffect, useRef, useState } from 'react';

export interface TurnTimerView {
  /** Millisecondes restantes, lissées à 60 fps. */
  remainingMs: number;
  /** Fraction restante, 0..1 (1 = chrono plein). */
  progress: number;
  /** Secondes restantes arrondies au supérieur, pour l'affichage. */
  seconds: number;
  /** true sous les 5 dernières secondes. */
  urgent: boolean;
}

const IDLE: TurnTimerView = { remainingMs: 0, progress: 0, seconds: 0, urgent: false };

/**
 * Lissage local du chrono serveur.
 *
 * Le serveur reste l'autorité : il envoie `timerEndsAt` (déjà ramené sur
 * l'horloge client par `useGame`, dérive corrigée) et un tick par seconde.
 * Un tick par seconde produirait un anneau saccadé, on interpole donc en
 * `requestAnimationFrame` — mais **jamais au-delà** de ce que le serveur
 * autorise : on ne fait que décompter vers `endsAt`, on ne prolonge rien.
 *
 * `requestAnimationFrame` étant gelé quand l'onglet est masqué, la boucle
 * s'arrête d'elle-même en arrière-plan et repart à la valeur correcte au
 * retour — aucun rattrapage saccadé, contrairement à `setInterval`.
 */
export function useTurnTimer(
  endsAt: number | null,
  durationMs: number,
  active: boolean,
): TurnTimerView {
  const [view, setView] = useState<TurnTimerView>(IDLE);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active || endsAt == null || durationMs <= 0) {
      setView((v) => (v === IDLE ? v : IDLE));
      return undefined;
    }

    let cancelled = false;

    const frame = () => {
      if (cancelled) return;
      const remaining = Math.max(0, endsAt - Date.now());
      const progress = Math.min(1, remaining / durationMs);
      const seconds = Math.ceil(remaining / 1000);

      setView((prev) =>
        // Ne re-render que si l'affichage change réellement : l'anneau bouge en
        // continu (progress), le texte seulement une fois par seconde.
        prev.seconds === seconds && Math.abs(prev.progress - progress) < 0.002
          ? prev
          : { remainingMs: remaining, progress, seconds, urgent: seconds <= 5 && seconds > 0 },
      );

      if (remaining > 0) rafRef.current = requestAnimationFrame(frame);
    };

    rafRef.current = requestAnimationFrame(frame);

    // Le rAF est gelé onglet masqué : on resynchronise dès le retour.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [endsAt, durationMs, active]);

  return view;
}
