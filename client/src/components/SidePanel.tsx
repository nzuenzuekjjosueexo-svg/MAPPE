import { useCallback, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../i18n';

export interface SidePanelProps {
  /** Panneau visible. Le composant reste monté : la fermeture est une transition. */
  open: boolean;
  onClose: () => void;
  /** Titre affiché dans l'en-tête ET exposé comme nom accessible du dialogue. */
  title: string;
  /** Côté d'ouverture sur desktop. Sur mobile, toujours une feuille par le bas. */
  side?: 'left' | 'right';
  /** Ligne d'accroche facultative, sous le titre. */
  subtitle?: string;
  children: ReactNode;
}

/** Éléments susceptibles de recevoir le focus au clavier. */
const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Verrou de défilement du fond, mutualisé : plusieurs panneaux peuvent
 * s'ouvrir/se fermer sans que le premier fermé ne rende le scroll trop tôt.
 */
let lockCount = 0;
let savedOverflow = '';

function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  lockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) document.body.style.overflow = savedOverflow;
  };
}

/**
 * Coquille commune des panneaux latéraux (journal, règles, réglages).
 *
 * Habillage entièrement porté par `.side-panel*` (styles.css, lot C) :
 * tiroir latéral ≥ 768 px, feuille glissante depuis le bas en dessous.
 * Fermeture par Échap, clic sur le voile ou bouton ×.
 */
export function SidePanel({
  open,
  onClose,
  title,
  side = 'right',
  subtitle,
  children,
}: SidePanelProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  const focusables = useCallback((): HTMLElement[] => {
    const root = panelRef.current;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.getClientRects().length > 0 && el.getAttribute('aria-hidden') !== 'true',
    );
  }, []);

  // Échap ferme, quelle que soit la cible de la touche.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Fond figé tant que le panneau est ouvert.
  useEffect(() => {
    if (!open) return;
    return lockBodyScroll();
  }, [open]);

  // Prise du focus à l'ouverture, restitution à la fermeture.
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    restoreRef.current = active instanceof HTMLElement ? active : null;

    // Une frame d'attente : le panneau vient d'entrer, ses enfants sont montés.
    const raf = requestAnimationFrame(() => {
      const first = focusables()[0];
      (first ?? panelRef.current)?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(raf);
      const target = restoreRef.current;
      restoreRef.current = null;
      // Restitution : l'élément déclencheur retrouve le focus s'il existe toujours.
      if (target && document.contains(target)) target.focus({ preventScroll: true });
    };
  }, [open, focusables]);

  /** Piège de focus : Tab et Maj+Tab bouclent à l'intérieur du panneau. */
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return;
    const items = focusables();
    if (items.length === 0) {
      e.preventDefault();
      panelRef.current?.focus({ preventScroll: true });
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;

    if (e.shiftKey && (current === first || current === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && current === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        data-open={open ? 'true' : 'false'}
        onClick={onClose}
        className="side-panel__overlay"
      />

      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        inert={open ? undefined : true}
        data-open={open ? 'true' : 'false'}
        data-side={side}
        onKeyDown={handleKeyDown}
        className="side-panel outline-none"
      >
        <div className="side-panel__handle" aria-hidden="true" />

        <header className="side-panel__header">
          <div className="min-w-0">
            <h2 className="side-panel__title truncate">{title}</h2>
            {subtitle && <p className="text-xs text-white/40 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.closePanelAria}
            className="side-panel__close shrink-0"
          >
            <span aria-hidden="true" className="text-lg leading-none">
              ×
            </span>
          </button>
        </header>

        <div className="side-panel__body">{children}</div>
      </aside>
    </>
  );
}
