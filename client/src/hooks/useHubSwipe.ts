import { useEffect, useRef } from 'react';
import { getNextHubTab, resolveSwipeDelta, type HubSwipeTab } from '../utils/hubSwipe';

interface UseHubSwipeOptions {
  enabled: boolean;
  activeView: string;
  connected: boolean;
  onNavigate: (target: HubSwipeTab, direction: -1 | 1) => void;
}

const INTERACTIVE_TAG_RE = /^(INPUT|TEXTAREA|SELECT|OPTION)$/;

function shouldIgnoreTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-no-tab-swipe], [role="dialog"], dialog, [aria-modal="true"]')) {
    return true;
  }
  if (INTERACTIVE_TAG_RE.test(target.tagName)) return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;

  // Ne pas détourner un geste effectué à l'intérieur d'un conteneur défilable horizontalement.
  let el: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement;
  while (el && !el.classList.contains('mobile-hub-shell')) {
    if (el.scrollWidth > el.clientWidth + 4) {
      const ox = window.getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Permet de changer d'onglet dans le hub principal en glissant horizontalement
 * sur l'écran tactile (mobile / tablette / APK Android), en boucle circulaire.
 */
export function useHubSwipe({
  enabled,
  activeView,
  connected,
  onNavigate,
}: UseHubSwipeOptions) {
  const ref = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ activeView, connected, onNavigate });
  stateRef.current = { activeView, connected, onNavigate };

  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;

    let tracking = false;
    let lockedVertical = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || shouldIgnoreTarget(e.target)) {
        tracking = false;
        return;
      }
      const touch = e.touches[0];
      tracking = true;
      lockedVertical = false;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || lockedVertical || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const absX = Math.abs(touch.clientX - startX);
      const absY = Math.abs(touch.clientY - startY);
      // Dès que l'utilisateur scrolle verticalement, on verrouille pour ne pas interrompre le scroll.
      if (absY > 14 && absY > absX) {
        lockedVertical = true;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || lockedVertical || e.changedTouches.length !== 1) {
        tracking = false;
        return;
      }
      tracking = false;

      // Évite de confondre un appui très long / glissement lent avec un swipe d'onglet.
      const elapsed = Date.now() - startTime;
      if (elapsed > 800) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const delta = resolveSwipeDelta(dx, dy);
      if (delta === 0) return;

      const { activeView: view, connected: isConnected, onNavigate: navigate } = stateRef.current;
      const target = getNextHubTab(view, delta, isConnected);
      if (target && target !== view) {
        navigate(target, delta);
      }
    };

    const onTouchCancel = () => {
      tracking = false;
      lockedVertical = false;
    };

    node.addEventListener('touchstart', onTouchStart, { passive: true });
    node.addEventListener('touchmove', onTouchMove, { passive: true });
    node.addEventListener('touchend', onTouchEnd, { passive: true });
    node.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [enabled]);

  return ref;
}
