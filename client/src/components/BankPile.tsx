import type { CSSProperties, Ref } from 'react';
import { useI18n } from '../i18n';

export interface BankPileProps {
  /** Nombre de cartes dans la Banque (valeur AFFICHÉE, pas la valeur serveur). */
  size: number;
  /** Cible de mesure pour le glissement de fin de pli. */
  ref?: Ref<HTMLDivElement>;
}

/** Au-delà, on n'empile plus de couches : l'épaisseur devient illisible. */
const MAX_LAYERS = 12;

/**
 * Pile de la Banque : les cartes ramassées s'y empilent, l'épaisseur croît
 * avec le nombre de plis remportés. Sert aussi de cible d'atterrissage pour
 * l'animation de ramassage (d'où la `ref`).
 */
export function BankPile({ size, ref }: BankPileProps) {
  const { t } = useI18n();
  const layers = Math.min(size, MAX_LAYERS);

  return (
    <div
      className="banque-pile"
      ref={ref}
      role="img"
      aria-label={`${t.game.bankAria}: ${size} ${size > 1 ? t.game.cardsPlural : t.game.cardsSingular}`}
    >
      <span className="pile-label" aria-hidden>
        {t.game.bank}
      </span>

      {layers === 0 ? (
        <span className="pile-slot" aria-hidden />
      ) : (
        Array.from({ length: layers }, (_, i) => (
          <span
            key={i}
            className={i === layers - 1 ? 'pile-layer pile-layer--top' : 'pile-layer'}
            style={{ '--i': i, '--lr': `${((i % 3) - 1) * 1.2}deg` } as CSSProperties}
            aria-hidden
          />
        ))
      )}

      <span className="pile-count" aria-hidden>
        {size}
      </span>
    </div>
  );
}

/** Talon de pioche, purement décoratif : le deck restant n'est jamais distribué. */
export function DeckStub() {
  return (
    <div className="deck-stub" aria-hidden>
      {Array.from({ length: 5 }, (_, i) => (
        <span
          key={i}
          className={i === 4 ? 'pile-layer pile-layer--top' : 'pile-layer'}
          style={{ '--i': i } as CSSProperties}
        />
      ))}
      <span className="deck-stamp">✦</span>
    </div>
  );
}
