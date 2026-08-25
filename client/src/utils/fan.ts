/**
 * Géométrie de la main en éventail.
 *
 * Modèle circulaire strict : toutes les cartes sont superposées au même point
 * et subissent une simple `rotate(θᵢ)` autour d'un pivot situé R pixels SOUS
 * le centre de la carte. La position sur l'arc et l'inclinaison tangentielle
 * en découlent automatiquement — aucune translation X à calculer.
 *
 *   c   = (N − 1) / 2            … index central (demi-entier si N est pair)
 *   θᵢ  = (i − c) · step         … angle de la carte i, en degrés
 *   xᵢ  = R · sin(θᵢ)            … abscisse du centre (implicite)
 *   yᵢ  = R · (1 − cos(θᵢ))      … chute vers le bas aux extrémités
 *   pas = R · sin(step)          … écart horizontal entre deux cartes voisines
 *
 * Le SOULÈVEMENT (survol / sélection) n'est PAS calculé ici : il est produit
 * par `.card__lift` (styles.css), à l'intérieur du repère déjà tourné de la
 * carte — donc radialement, ce qui est le geste naturel d'une main en éventail.
 *
 * Contrainte d'accessibilité : sur mobile, le pas horizontal ne descend JAMAIS
 * sous 44 px (cible tactile). Quand la géométrie nominale l'y forcerait, on
 * augmente le rayon (l'arc s'aplatit) plutôt que de resserrer le pas ; quand il
 * faut au contraire tenir dans une largeur donnée, on réduit L'ANGLE, jamais le
 * pas en dessous du plancher.
 */

/** Rapport hauteur / largeur d'une carte — miroir de `--card-ratio`. */
export const CARD_RATIO = 1.39683;

export interface FanGeometry {
  /** Rayon nominal de l'arc, en px. */
  radius: number;
  /** Pas angulaire nominal entre deux cartes, en degrés. */
  step: number;
  /** Largeur de carte supposée, en px (surchargée par la mesure réelle). */
  cardW: number;
  /** Hauteur de carte supposée, en px. */
  cardH: number;
  /** Pas horizontal minimal toléré, en px (44 = cible tactile WCAG). */
  minPitch: number;
  /** Ouverture angulaire totale maximale de l'éventail, en degrés. */
  maxSpread: number;
  /** Supplément angulaire donné à la voisine immédiate de la carte survolée. */
  neighborPush: number;
  /** Soulèvement au survol, en px — informatif (appliqué par le CSS). */
  hoverLift: number;
  /** Soulèvement à la sélection, en px — informatif (appliqué par le CSS). */
  selectLift: number;
}

/** Souris : cartes `lg`, arc large, écartement des voisines au survol. */
export const FAN_DESKTOP: FanGeometry = {
  radius: 300,
  step: 12,
  cardW: 96,
  cardH: 134.1,
  minPitch: 26,
  maxSpread: 84,
  neighborPush: 5,
  hoverLift: 26,
  selectLift: 18,
};

/** Tactile : cartes `xl`, arc resserré, pas plancher à 44 px, pas de survol. */
export const FAN_COMPACT: FanGeometry = {
  radius: 210,
  step: 10,
  cardW: 96,
  cardH: 134.1,
  minPitch: 44,
  maxSpread: 64,
  neighborPush: 0,
  hoverLift: 0,
  selectLift: 22,
};

/** Alias historique de `FAN_COMPACT`. */
export const FAN_MOBILE = FAN_COMPACT;

export interface FanOptions {
  /** Profil tactile (cartes plus grandes, pas plancher 44 px). */
  compact?: boolean;
  /** Index survolé (souris) — écarte ses voisines. */
  hoveredIndex?: number | null;
  /** Index sélectionné — remonte dans l'ordre de recouvrement. */
  selectedIndex?: number | null;
  /** Index en cours de glissement — son transform est neutralisé. */
  draggingIndex?: number | null;
  /** Coupe la transition de recomposition. */
  reducedMotion?: boolean;
  /** Largeur réelle d'une carte, mesurée dans le DOM (px). */
  cardW?: number | null;
  /** Largeur disponible du conteneur (px) : resserre l'angle si besoin. */
  maxWidth?: number | null;
  /** Surcharges ponctuelles de la géométrie. */
  geometry?: Partial<FanGeometry>;
}

/** Géométrie effective, après application des contraintes. */
export interface ResolvedFan extends FanGeometry {
  /** Nombre de cartes pris en compte. */
  count: number;
  /** Pas angulaire réellement appliqué, en degrés. */
  effectiveStep: number;
  /** Rayon réellement appliqué, en px. */
  effectiveRadius: number;
  /** Écart horizontal réel entre deux cartes voisines, en px. */
  pitch: number;
  /** Ordonnée du pivot dans le repère de la carte : cardH / 2 + rayon. */
  pivotY: number;
  /** Largeur totale occupée par l'éventail, en px. */
  width: number;
}

export interface FanSlot {
  index: number;
  /** Angle final de la carte, en degrés (écartement des voisines inclus). */
  angle: number;
  /** Abscisse du centre de la carte par rapport au centre de l'éventail (px). */
  x: number;
  /** Chute verticale du centre de la carte le long de l'arc (px, ≥ 0). */
  y: number;
  /** Ordre de recouvrement. */
  zIndex: number;
  /** `transform` CSS prêt à poser (rotation seule — le lift est en CSS). */
  transform: string;
  /** Pivot CSS : `50% <cardH / 2 + R>px`. */
  transformOrigin: string;
  /** Transition de recomposition de l'éventail. */
  transition: string;
  isHovered: boolean;
  isSelected: boolean;
  isDragging: boolean;
}

const DEG = Math.PI / 180;

function clampUnit(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

/**
 * Calcule la géométrie effective de l'éventail pour `count` cartes.
 * Aucune allocation par carte : utile pour dimensionner le conteneur.
 */
export function resolveFan(count: number, opts: FanOptions = {}): ResolvedFan {
  const base: FanGeometry = {
    ...(opts.compact ? FAN_COMPACT : FAN_DESKTOP),
    ...opts.geometry,
  };

  // La largeur mesurée dans le DOM prime : les tokens --cw-* changent au breakpoint.
  const cardW =
    typeof opts.cardW === 'number' && Number.isFinite(opts.cardW) && opts.cardW > 0
      ? opts.cardW
      : base.cardW;
  const cardH = Math.round(cardW * CARD_RATIO * 10) / 10;
  const g: FanGeometry = { ...base, cardW, cardH };

  const n = Math.max(0, Math.floor(count));
  if (n <= 1) {
    return {
      ...g,
      count: n,
      effectiveStep: 0,
      effectiveRadius: g.radius,
      pitch: 0,
      pivotY: Math.round((cardH / 2 + g.radius) * 10) / 10,
      width: n === 0 ? 0 : cardW,
    };
  }

  // 1. Ouverture totale plafonnée : au-delà, l'éventail se resserre angulairement.
  let step = g.step;
  if ((n - 1) * step > g.maxSpread) step = g.maxSpread / (n - 1);

  let radius = g.radius;
  const nominalPitch = radius * Math.sin(step * DEG);

  // 2. Plancher tactile : le pas ne descend pas sous `minPitch` (44 px en tactile).
  let pitch = Math.max(nominalPitch, g.minPitch);

  // 3. Contrainte de largeur. Le plancher tactile prime… tant que l'éventail
  //    tient à l'écran : des cartes hors cadre seraient bien pires qu'un pas
  //    resserré. En dernier recours on descend sous le plancher, jamais sous
  //    18 % de la largeur de carte (la carte reste toujours saisissable).
  if (typeof opts.maxWidth === 'number' && Number.isFinite(opts.maxWidth) && opts.maxWidth > 0) {
    const allowed = (opts.maxWidth - cardW) / (n - 1);
    if (allowed < pitch) pitch = Math.max(allowed, cardW * 0.18);
  }

  // 4. Réconciliation pas / angle / rayon.
  if (pitch > nominalPitch + 0.01) {
    // Pas élargi : on garde l'angle et on gonfle le rayon → l'arc s'aplatit.
    const s = Math.sin(step * DEG);
    if (s > 1e-6) radius = pitch / s;
  } else if (pitch < nominalPitch - 0.01) {
    // Pas rétréci : on garde le rayon et on RÉDUIT L'ANGLE (jamais l'inverse).
    step = Math.asin(clampUnit(pitch / radius)) / DEG;
  }

  return {
    ...g,
    count: n,
    effectiveStep: step,
    effectiveRadius: radius,
    pitch,
    pivotY: Math.round((cardH / 2 + radius) * 10) / 10,
    width: (n - 1) * pitch + cardW,
  };
}

/** Largeur occupée par l'éventail, pour centrer / dimensionner le conteneur. */
export function fanWidth(count: number, opts: FanOptions = {}): number {
  return resolveFan(count, opts).width;
}

/**
 * Renvoie la position de chaque carte de la main.
 * L'index 0 est la carte la plus à gauche.
 */
export function computeFan(count: number, opts: FanOptions = {}): FanSlot[] {
  const g = resolveFan(count, opts);
  if (g.count === 0) return [];

  const hovered = opts.hoveredIndex ?? null;
  const selected = opts.selectedIndex ?? null;
  const dragging = opts.draggingIndex ?? null;
  const transition = opts.reducedMotion
    ? 'none'
    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms linear';
  const transformOrigin = `50% ${g.pivotY}px`;
  const center = (g.count - 1) / 2;

  const slots: FanSlot[] = [];
  for (let i = 0; i < g.count; i += 1) {
    let angle = (i - center) * g.effectiveStep;

    // Écartement des voisines de la carte survolée : 5°, 2.5°, 1.67°…
    if (hovered !== null && hovered !== i && g.neighborPush > 0) {
      const d = i - hovered;
      angle += Math.sign(d) * (g.neighborPush / Math.abs(d));
    }

    const isHovered = hovered === i;
    const isSelected = selected === i;
    const isDragging = dragging === i;

    let zIndex = i;
    if (isHovered) zIndex += 60;
    if (isSelected) zIndex += 80;
    if (isDragging) zIndex += 120;

    const rad = angle * DEG;
    slots.push({
      index: i,
      angle,
      x: Math.round(g.effectiveRadius * Math.sin(rad) * 100) / 100,
      y: Math.round(g.effectiveRadius * (1 - Math.cos(rad)) * 100) / 100,
      zIndex,
      // La carte glissée est pilotée par `useCardDrag` : on neutralise son
      // transform d'éventail, le hook réapplique translate/rotate/scale.
      transform: isDragging ? 'none' : `rotate(${angle.toFixed(3)}deg)`,
      transformOrigin,
      transition,
      isHovered,
      isSelected,
      isDragging,
    });
  }
  return slots;
}

/** Position d'une seule carte — enveloppe pratique autour de `computeFan`. */
export function fanSlot(index: number, count: number, opts: FanOptions = {}): FanSlot | null {
  const slots = computeFan(count, opts);
  return slots[index] ?? null;
}
