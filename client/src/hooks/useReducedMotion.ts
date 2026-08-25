import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../utils/cards';

const QUERY = '(prefers-reduced-motion: reduce)';

/** Ré-export : lecture immédiate, utilisable hors React (file d'animation, sons). */
export { prefersReducedMotion };

/**
 * Suit le réglage système « réduire les animations » et se met à jour à chaud
 * (l'utilisateur peut le basculer sans recharger la page).
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(prefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(QUERY);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mq.matches);
    // Safari < 14 n'expose que addListener ; on privilégie l'API moderne.
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return reduced;
}
