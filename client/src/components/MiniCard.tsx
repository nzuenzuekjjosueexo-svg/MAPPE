import type { CSSProperties } from 'react';
import type { Card as CardType } from '../types';
import { useI18n } from '../i18n';
import { PIP_INK } from '../utils/cards';
import { SUIT_PATHS } from '../utils/pips';

/**
 * Carte miniature statique (taille `sm`) pour le journal des plis et les
 * récapitulatifs. Purement décorative côté mise en page, mais toujours
 * annoncée : chaque miniature porte son nom accessible localisé.
 *
 * À cette échelle (26 à 34 px de large) les pips sont illisibles : on n'affiche
 * que le rang et l'enseigne, exactement comme l'index de coin d'une vraie carte.
 */

export interface MiniCardProps {
  card: CardType;
  /** Dos visible (carte non révélée dans le journal). */
  faceDown?: boolean;
  /** Estompée : carte qui n'a pas suivi la couleur demandée, par exemple. */
  dim?: boolean;
  className?: string;
  /** Surcharge du nom accessible. `null` ⇒ miniature purement décorative. */
  ariaLabel?: string | null;
}

const SIZE_STYLE: CSSProperties = {
  width: 'var(--cw-sm)',
  aspectRatio: '1 / var(--card-ratio)',
};

export function MiniCard({
  card,
  faceDown = false,
  dim = false,
  className = '',
  ariaLabel,
}: MiniCardProps) {
  const { t } = useI18n();
  const label =
    ariaLabel === null
      ? null
      : (ariaLabel ??
        (faceDown
          ? t.gameplayExtras.card.faceDownAria
          : `${card.rank} ${t.gameplayExtras.card.ofWord} ${t.suits[card.suit] ?? card.suit}`));

  const a11y =
    label === null ? ({ 'aria-hidden': true } as const) : ({ role: 'img', 'aria-label': label } as const);

  if (faceDown) {
    return (
      <span
        {...a11y}
        className={['card-back inline-block shrink-0', className].filter(Boolean).join(' ')}
        style={{ ...SIZE_STYLE, '--card-w': 'var(--cw-sm)' } as CSSProperties}
      />
    );
  }

  const path = SUIT_PATHS[card.suit];

  return (
    <span
      {...a11y}
      className={[
        'inline-flex shrink-0 flex-col items-center justify-center gap-[0.05em]',
        'rounded-[0.25rem] border border-black/15 leading-none',
        'bg-gradient-to-b from-white to-slate-200',
        'shadow-[0_2px_5px_rgba(0,0,0,0.4)]',
        dim ? 'opacity-45 saturate-50' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ ...SIZE_STYLE, color: PIP_INK[card.suit] }}
    >
      <span
        className="font-display font-bold"
        style={{ fontSize: 'calc(var(--cw-sm) * 0.42)', lineHeight: 0.9 }}
      >
        {card.rank}
      </span>
      {path ? (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          focusable="false"
          style={{ width: 'calc(var(--cw-sm) * 0.34)', height: 'auto', display: 'block' }}
        >
          <path d={path} fill="currentColor" />
        </svg>
      ) : null}
    </span>
  );
}
