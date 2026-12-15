import { CARD_RATIO } from './fan';

export interface MobileHandLayout {
  mode: 'row' | 'grid';
  cardWidth: number;
  cardHeight: number;
  gap: number;
  rowGap: number;
  columns: number;
  topLiftPad: number;
}

/**
 * Calcule une disposition plate et sans chevauchement pour la main mobile.
 *
 * - En portrait (ou largeur suffisante) : une seule rangée centrée, 0° d'inclinaison,
 *   écartement horizontal constant (`gap`) et largeur plafonnée pour garantir
 *   `>= 44 px` par carte sans qu'une carte sélectionnée ne masque ses voisines.
 * - En rail étroit (paysage mobile) : grille multi-lignes compacte sans recouvrement.
 */
export function computeMobileHandLayout(
  count: number,
  containerWidth: number | null | undefined,
  cardRatio: number = CARD_RATIO,
): MobileHandLayout {
  const n = Math.max(0, Math.floor(count));
  const width =
    typeof containerWidth === 'number' && Number.isFinite(containerWidth) && containerWidth > 0
      ? containerWidth
      : 360;
  const effectiveRatio =
    typeof cardRatio === 'number' && Number.isFinite(cardRatio) && cardRatio > 1
      ? cardRatio
      : CARD_RATIO;

  const gap = width < 350 ? 5 : 6;
  const maxSingleRowCardW =
    n > 0 ? Math.floor((width - Math.max(0, n - 1) * gap) / n) : 72;

  if (n <= 1 || maxSingleRowCardW >= 44) {
    const cardWidth = Math.max(44, Math.min(78, maxSingleRowCardW));
    const cardHeight = Math.round(cardWidth * effectiveRatio * 10) / 10;
    const topLiftPad = Math.max(12, Math.round(cardWidth * 0.22));
    return {
      mode: 'row',
      cardWidth,
      cardHeight,
      gap,
      rowGap: gap,
      columns: Math.max(1, n),
      topLiftPad,
    };
  }

  // Rail latéral étroit (paysage mobile) : grille multi-lignes sans superposition.
  const railGap = 6;
  const columns = Math.max(2, Math.min(n, Math.floor((width + railGap) / (44 + railGap))));
  const rawColW = Math.floor((width - (columns - 1) * railGap) / columns);
  const cardWidth = Math.max(44, Math.min(58, rawColW));
  const cardHeight = Math.round(cardWidth * effectiveRatio * 10) / 10;
  const topLiftPad = Math.max(10, Math.round(cardWidth * 0.18));
  const rowGap = topLiftPad + 6;

  return {
    mode: 'grid',
    cardWidth,
    cardHeight,
    gap: railGap,
    rowGap,
    columns,
    topLiftPad,
  };
}
