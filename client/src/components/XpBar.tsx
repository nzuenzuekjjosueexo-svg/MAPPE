import { useEffect, useMemo, useRef } from 'react';
import { useI18n } from '../i18n';
import { usePrefs } from '../prefs/PrefsContext';

export interface XpBarProps {
  /** Expérience totale AVANT la partie. */
  fromXp: number;
  /** Expérience totale APRÈS la partie. */
  toXp: number;
  /** Niveau avant. */
  fromLevel: number;
  /** Niveau après — peut valoir plusieurs paliers de plus. */
  toLevel: number;
  /** Bornes d'XP absolues d'un niveau : `{ min, max }`. Fournies par le serveur (lot H). */
  levelBounds: (level: number) => { min: number; max: number };
  /** Appelé une fois la barre stabilisée sur la valeur finale. */
  onDone?: () => void;
}

/** Un palier d'animation : une portion de barre à remplir, pour un niveau donné. */
interface Segment {
  level: number;
  /** Fractions 0..1 de la barre du niveau. */
  from: number;
  to: number;
  /** Poids dans la durée totale, et poids cumulé avant ce palier. */
  weight: number;
  before: number;
  /** Durée de remplissage, en ms. */
  dur: number;
}

/** Durée de référence du remplissage complet, à rythme « Normal ». */
const BASE_FILL_MS = 1500;
/** Temps de respiration entre deux niveaux : plein → éclair → vidange. */
const BASE_HOLD_MS = 420;
/** Un palier ne descend jamais sous ce seuil, sinon on ne voit rien passer. */
const MIN_SEG_MS = 220;
/** Garde-fou : au-delà, on ne joue plus la comédie palier par palier. */
const MAX_SEGMENTS = 10;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/**
 * Barre d'expérience de l'écran de fin de partie.
 *
 * Elle se remplit SOUS LES YEUX du joueur : c'est la récompense, elle doit se
 * regarder. Si un ou plusieurs niveaux sont franchis, la barre va au bout,
 * claque, se vide, le numéro s'incrémente, et elle repart — autant de fois que
 * nécessaire.
 *
 * ⚠️ L'animation est écrite DIRECTEMENT dans le DOM (refs + `requestAnimationFrame`),
 * pas dans l'état React : soixante rendus par seconde d'un écran de fin de
 * partie complet serait absurde pour faire bouger une largeur en pourcentage.
 *
 * L'effet ne dépend que des VALEURS NUMÉRIQUES : `levelBounds` et `onDone` sont
 * gardés en ref, donc un parent qui recrée ses closures à chaque rendu ne
 * relance pas la barre depuis zéro.
 */
export function XpBar({ fromXp, toXp, fromLevel, toLevel, levelBounds, onDone }: XpBarProps) {
  const { t, locale } = useI18n();
  const { paceMult } = usePrefs();
  const numFmt = useMemo(
    () => new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'fr-FR'),
    [locale],
  );
  const numFmtRef = useRef(numFmt);
  numFmtRef.current = numFmt;
  const maxLabelRef = useRef(t.common.max);
  maxLabelRef.current = t.common.max;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const levelRef = useRef<HTMLSpanElement | null>(null);
  const gainRef = useRef<HTMLSpanElement | null>(null);
  const numsRef = useRef<HTMLDivElement | null>(null);

  const boundsRef = useRef(levelBounds);
  boundsRef.current = levelBounds;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const bounds = boundsRef.current;
    const root = rootRef.current;
    const fill = fillRef.current;
    if (!root || !fill) return;

    const startLevel = fromLevel;
    // Un serveur qui régresse (correctif, triche détectée) ne doit pas produire
    // une barre qui remonte à l'envers : on borne, on n'anime pas.
    const endLevel = Math.max(startLevel, toLevel);
    const gain = Math.max(0, toXp - fromXp);

    /** Écrit un état complet dans le DOM. Aucun `setState` : c'est volontaire. */
    const paint = (level: number, ratio: number, xp: number) => {
      fill.style.width = `${(clamp01(ratio) * 100).toFixed(2)}%`;
      if (levelRef.current) levelRef.current.textContent = String(level);
      if (numsRef.current) {
        const b = bounds(level);
        const span = Math.max(1, Math.round(b.max - b.min));
        const isMax = bounds(level + 1).max === b.max && xp >= b.max;
        if (isMax) {
          numsRef.current.textContent = `${numFmtRef.current.format(Math.round(xp))} XP · ${maxLabelRef.current}`;
        } else {
          const intoLevel = Math.max(0, Math.min(span, Math.round(xp - b.min)));
          numsRef.current.textContent = `${numFmtRef.current.format(intoLevel)} / ${numFmtRef.current.format(span)} XP`;
        }
      }
      if (gainRef.current && gain > 0) {
        gainRef.current.textContent = `+${numFmtRef.current.format(Math.round(xp - fromXp))} XP`;
      }
    };

    // ─── Découpage en paliers ────────────────────────────────────────────────
    const segments: Segment[] = [];
    let cursorXp = fromXp;
    let level = startLevel;

    while (level < endLevel && segments.length < MAX_SEGMENTS) {
      const b = bounds(level);
      const span = Math.max(1, b.max - b.min);
      segments.push({
        level,
        from: clamp01((cursorXp - b.min) / span),
        to: 1,
        weight: 0,
        before: 0,
        dur: 0,
      });
      level += 1;
      cursorXp = bounds(level).min;
    }

    const last = bounds(endLevel);
    const lastSpan = Math.max(1, last.max - last.min);
    segments.push({
      level: endLevel,
      from: clamp01((cursorXp - last.min) / lastSpan),
      to: clamp01((toXp - last.min) / lastSpan),
      weight: 0,
      before: 0,
      dur: 0,
    });

    // Poids = longueur réellement parcourue : un demi-niveau prend deux fois
    // plus de temps qu'un quart de niveau. Le remplissage a une vitesse.
    let totalWeight = 0;
    for (const s of segments) {
      s.weight = Math.max(0, s.to - s.from);
      s.before = totalWeight;
      totalWeight += s.weight;
    }
    if (totalWeight <= 0) totalWeight = 1;

    const finalState = () => {
      const s = segments[segments.length - 1];
      paint(s.level, s.to, toXp);
    };

    const finish = () => {
      root.classList.remove('xpbar--levelup');
      root.dataset.state = 'done';
      finalState();
      doneRef.current?.();
    };

    // ─── Animations coupées : on montre le résultat, pas le vide ─────────────
    if (paceMult <= 0) {
      const t = window.setTimeout(finish, 0);
      return () => window.clearTimeout(t);
    }

    const totalFill = BASE_FILL_MS * paceMult;
    const holdMs = BASE_HOLD_MS * paceMult;
    for (const s of segments) {
      s.dur = Math.max(MIN_SEG_MS, (totalFill * s.weight) / totalWeight);
    }

    root.dataset.state = 'running';
    paint(segments[0].level, segments[0].from, fromXp);

    let raf = 0;
    let index = 0;
    let phase: 'fill' | 'hold' = 'fill';
    let phaseStart = performance.now();
    /** XP atteint à la fin du palier qui vient de se terminer (figé pendant la vidange). */
    let holdXp = fromXp;

    const frame = (now: number) => {
      if (phase === 'fill') {
        const seg = segments[index];
        const t = Math.min(1, (now - phaseStart) / seg.dur);
        const e = easeOutCubic(t);
        const ratio = seg.from + (seg.to - seg.from) * e;
        const xp = fromXp + gain * ((seg.before + seg.weight * e) / totalWeight);
        paint(seg.level, ratio, xp);

        if (t < 1) {
          raf = requestAnimationFrame(frame);
          return;
        }
        if (index === segments.length - 1) {
          finish();
          return;
        }
        // Palier franchi : le numéro monte tout de suite, la barre se vide.
        holdXp = xp;
        index += 1;
        phase = 'hold';
        phaseStart = now;
        root.classList.add('xpbar--levelup');
        raf = requestAnimationFrame(frame);
        return;
      }

      const p = Math.min(1, (now - phaseStart) / holdMs);
      paint(segments[index].level, 1 - easeOutCubic(p), holdXp);
      if (p < 1) {
        raf = requestAnimationFrame(frame);
        return;
      }
      root.classList.remove('xpbar--levelup');
      phase = 'fill';
      phaseStart = now;
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      root.classList.remove('xpbar--levelup');
    };
  }, [fromXp, toXp, fromLevel, toLevel, paceMult]);

  const startBounds = levelBounds(fromLevel);
  const startSpan = Math.max(1, Math.round(startBounds.max - startBounds.min));
  const startIsMax = levelBounds(fromLevel + 1).max === startBounds.max && fromXp >= startBounds.max;
  const startInto = Math.max(0, Math.min(startSpan, Math.round(fromXp - startBounds.min)));

  const endLevelShown = Math.max(fromLevel, toLevel);
  const finalBounds = levelBounds(endLevelShown);
  const finalSpan = Math.max(1, Math.round(finalBounds.max - finalBounds.min));
  const finalIsMax = levelBounds(endLevelShown + 1).max === finalBounds.max && toXp >= finalBounds.max;
  const finalInto = Math.max(0, Math.min(finalSpan, Math.round(toXp - finalBounds.min)));
  const gain = Math.max(0, toXp - fromXp);

  return (
    <div className="xpbar" ref={rootRef} data-state="idle">
      <div className="xpbar__head">
        <span className="xpbar__level">
          {t.gameplayExtras.xpBar.levelLabel}{' '}
          <span className="xpbar__level-num" ref={levelRef}>{fromLevel}</span>
        </span>
        {gain > 0 && (
          <span className="xpbar__gain" ref={gainRef}>
            +0 XP
          </span>
        )}
      </div>

      <div
        className="xpbar__track"
        role="progressbar"
        aria-label={t.gameplayExtras.xpBar.ariaLabel}
        aria-valuemin={0}
        aria-valuemax={finalSpan}
        aria-valuenow={finalIsMax ? finalSpan : finalInto}
        aria-valuetext={
          finalIsMax
            ? `${numFmt.format(Math.round(toXp))} ${t.gameplayExtras.xpBar.maxValuePrefix} ${endLevelShown} (${t.common.max})`
            : `${numFmt.format(finalInto)} / ${numFmt.format(finalSpan)} ${t.gameplayExtras.xpBar.valuePrefix} ${endLevelShown}`
        }
      >
        <div className="xpbar__fill" ref={fillRef}>
          <span className="xpbar__shine" aria-hidden="true" />
          <span className="xpbar__spark" aria-hidden="true" />
        </div>
      </div>

      <div className="xpbar__nums" ref={numsRef} aria-hidden="true">
        {startIsMax
          ? `${numFmt.format(Math.round(fromXp))} XP · ${t.common.max}`
          : `${numFmt.format(startInto)} / ${numFmt.format(startSpan)} XP`}
      </div>
    </div>
  );
}
