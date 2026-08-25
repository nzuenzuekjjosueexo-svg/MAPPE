import { useCallback, useEffect, useRef } from 'react';

export type ShakeStrength = 'light' | 'medium' | 'heavy';

const AMPLITUDE: Record<ShakeStrength, number> = {
  light: 3,
  medium: 7,
  heavy: 13,
};

const DURATION_MS: Record<ShakeStrength, number> = {
  light: 180,
  medium: 300,
  heavy: 460,
};

/**
 * Secousse d'écran appliquée à un élément.
 *
 * Écrit directement dans `element.style.transform` en `requestAnimationFrame`
 * plutôt que via l'état React : une secousse dure ~20 frames, la passer par
 * `setState` provoquerait 20 rendus de toute la table.
 *
 * ⚠️ L'élément visé ne doit pas porter d'autre transform : la secousse écrase
 * la propriété. Viser un conteneur dédié, pas `.table-frame`.
 */
export function useScreenShake(intensity: number) {
  const targetRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  const stop = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    const el = targetRef.current;
    if (el) el.style.transform = '';
  }, []);

  const shake = useCallback(
    (strength: ShakeStrength = 'medium') => {
      const el = targetRef.current;
      const mult = intensityRef.current;
      if (!el || mult <= 0) return;

      const amp = AMPLITUDE[strength] * Math.min(1.6, mult);
      const dur = DURATION_MS[strength];
      const start = performance.now();

      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);

      const frame = (now: number) => {
        const t = (now - start) / dur;
        if (t >= 1) {
          el.style.transform = '';
          rafRef.current = null;
          return;
        }
        // Décroissance exponentielle : franc au départ, s'éteint proprement.
        const decay = (1 - t) ** 2;
        const dx = (Math.random() * 2 - 1) * amp * decay;
        const dy = (Math.random() * 2 - 1) * amp * decay;
        const rot = (Math.random() * 2 - 1) * amp * 0.08 * decay;
        el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${rot.toFixed(3)}deg)`;
        rafRef.current = requestAnimationFrame(frame);
      };

      rafRef.current = requestAnimationFrame(frame);
    },
    [],
  );

  useEffect(() => stop, [stop]);

  return { targetRef, shake };
}
