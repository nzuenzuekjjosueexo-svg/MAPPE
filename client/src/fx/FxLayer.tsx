import { useEffect, useRef } from 'react';
import { fx } from './engine';

/**
 * Calque de particules plein écran.
 *
 * À monter UNE SEULE FOIS, au-dessus de tout le reste. Transparent aux clics :
 * il ne doit jamais intercepter un geste destiné aux cartes.
 */
export function FxLayer() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    return fx.attach(canvas);
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="fixed inset-0 z-[80] pointer-events-none"
    />
  );
}
