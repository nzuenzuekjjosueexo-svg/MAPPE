import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Card as CardType } from '../types';
import { useI18n } from '../i18n';
import { usePrefs } from '../prefs/PrefsContext';
import { sfx } from '../audio/sfx';
import { haptics } from '../utils/haptics';
import { centerOf, fx } from '../fx/engine';
import { Card, CardBack } from './Card';

/* ==========================================================================
   Les trois moments rares de La Mappe, mis en scène plein écran.

     • `triple7`     — trois 7 en main initiale : victoire immédiate.
     • `dumpSuccess` — « Tout déposer » réussi (somme ≤ 21).
     • `dumpFail`    — « Tout déposer » raté (somme > 21) : joueur éliminé.

   Un composant unique piloté par une prop discriminée. `moment === null` ⇒
   rien n'est rendu et aucun minuteur ne tourne.

   Deux précautions structurantes :
     1. `onDone` vit dans une ref — une lambda inline ne doit JAMAIS relancer
        la séquence (bug déjà rencontré sur ce projet) ;
     2. la séquence est relancée sur la SIGNATURE du moment (kind + nom +
        somme + identifiants de cartes), pas sur l'identité de l'objet : un
        appelant qui reconstruit `{ kind: … }` à chaque rendu ne boucle pas.
   ========================================================================== */

export type SpecialMomentData =
  | { kind: 'triple7'; winnerName: string; cards: CardType[]; skin?: string; cardBack?: string }
  | {
      kind: 'dumpSuccess' | 'dumpFail';
      playerName: string;
      sum: number;
      cards: CardType[];
      skin?: string;
      cardBack?: string;
    };

export interface SpecialMomentProps {
  /** `null` ⇒ aucun rendu. Changer d'objet rejoue la mise en scène. */
  moment: SpecialMomentData | null;
  /** Appelé une fois la mise en scène terminée. */
  onDone: () => void;
}

/** Durées nominales, en ms, au rythme « Normal ». */
const T7 = {
  riseStart: 200,
  riseStep: 150,
  riseMs: 520,
  spinGap: 100,
  spinMs: 560,
  titleGap: 320,
  titleMs: 620,
  flashGap: 620,
  flashMs: 520,
  confettiGap: 260,
  total: 3000,
} as const;

const DUMP = {
  riseStart: 180,
  riseStep: 95,
  riseMs: 480,
  countGap: 150,
  countStep: 220,
  titleMs: 520,
  collapseMs: 620,
  tail: 780,
} as const;

const OUT_MS = 420;
const REDUCED_MS = 700;

/** Nombre de dos affichés quand le client ne connaît pas les cartes. */
const FALLBACK_SLOTS = { triple7: 3, dump: 5 } as const;

/**
 * Paliers du compteur de somme.
 *
 * Avec les cartes : les sommes cumulées réelles (0 → 8 → 14 → 19 → 21).
 * Sans les cartes : cinq paliers interpolés jusqu'à `sum`. Dans les deux cas
 * le dernier palier vaut EXACTEMENT `sum`, qui fait foi côté serveur.
 */
function buildSteps(cards: CardType[], sum: number): number[] {
  const out: number[] = [];
  if (cards.length > 0) {
    let acc = 0;
    for (const c of cards) {
      acc += c.rank;
      out.push(acc);
    }
  } else {
    for (let i = 1; i <= 5; i += 1) out.push(Math.round((sum * i) / 5));
  }
  if (out.length === 0 || out[out.length - 1] !== sum) out.push(sum);
  return out;
}

interface MomentPlan {
  reduced: boolean;
  /** Retard d'entrée de chaque carte, en ms. */
  rise: number[];
  riseMs: number;
  spinAt: number;
  spinMs: number;
  titleAt: number;
  titleMs: number;
  subAt: number;
  flashAt: number;
  flashMs: number;
  confettiAt: number;
  countAt: number;
  countStep: number;
  verdictAt: number;
  collapseMs: number;
  outAt: number;
  outMs: number;
  totalMs: number;
}

function buildPlan(
  kind: SpecialMomentData['kind'],
  slots: number,
  steps: number,
  mult: number,
): MomentPlan {
  const base: MomentPlan = {
    reduced: false,
    rise: [],
    riseMs: 0,
    spinAt: 0,
    spinMs: 0,
    titleAt: 0,
    titleMs: 0,
    subAt: 0,
    flashAt: 0,
    flashMs: 0,
    confettiAt: 0,
    countAt: 0,
    countStep: 0,
    verdictAt: 0,
    collapseMs: 0,
    outAt: 0,
    outMs: 0,
    totalMs: 0,
  };

  if (mult <= 0) {
    return { ...base, reduced: true, totalMs: REDUCED_MS, outAt: REDUCED_MS, outMs: 0 };
  }

  const ms = (v: number) => Math.round(v * mult);

  if (kind === 'triple7') {
    const rise = Array.from({ length: slots }, (_, i) => ms(T7.riseStart + i * T7.riseStep));
    const spinAt = ms(T7.riseStart + slots * T7.riseStep + T7.spinGap);
    const titleAt = spinAt + ms(T7.titleGap);
    const flashAt = spinAt + ms(T7.flashGap);
    const totalMs = ms(T7.total);
    return {
      ...base,
      rise,
      riseMs: ms(T7.riseMs),
      spinAt,
      spinMs: ms(T7.spinMs),
      titleAt,
      titleMs: ms(T7.titleMs),
      subAt: titleAt + ms(180),
      flashAt,
      flashMs: ms(T7.flashMs),
      confettiAt: flashAt + ms(T7.confettiGap),
      outAt: totalMs - ms(OUT_MS),
      outMs: ms(OUT_MS),
      totalMs,
    };
  }

  const rise = Array.from({ length: slots }, (_, i) => ms(DUMP.riseStart + i * DUMP.riseStep));
  const countAt = ms(DUMP.riseStart + slots * DUMP.riseStep + DUMP.countGap);
  const countStep = ms(DUMP.countStep);
  const verdictAt = countAt + steps * countStep;
  const totalMs = verdictAt + ms(DUMP.tail);
  return {
    ...base,
    rise,
    riseMs: ms(DUMP.riseMs),
    titleMs: ms(DUMP.titleMs),
    subAt: ms(100),
    countAt,
    countStep,
    verdictAt,
    collapseMs: ms(DUMP.collapseMs),
    outAt: totalMs - ms(OUT_MS),
    outMs: ms(OUT_MS),
    totalMs,
  };
}

export function SpecialMoment({ moment, onDone }: SpecialMomentProps) {
  const { t } = useI18n();
  const { paceMult, fxMult, reducedMotion } = usePrefs();

  const [shown, setShown] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // `onDone` et `fxMult` en refs : ils ne doivent jamais relancer la séquence.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const fxRef = useRef(fxMult);
  fxRef.current = fxMult;
  const momentRef = useRef(moment);
  momentRef.current = moment;

  const isDump = moment !== null && moment.kind !== 'triple7';
  const cards = moment?.cards ?? [];
  const slots = cards.length || (moment?.kind === 'triple7' ? FALLBACK_SLOTS.triple7 : FALLBACK_SLOTS.dump);

  const steps = useMemo(
    () => (moment && moment.kind !== 'triple7' ? buildSteps(moment.cards, moment.sum) : []),
    [moment],
  );
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  /** Signature stable : immunise contre un objet `moment` reconstruit à chaque rendu. */
  const sig = useMemo(() => {
    if (!moment) return '';
    const who = moment.kind === 'triple7' ? moment.winnerName : moment.playerName;
    const sum = moment.kind === 'triple7' ? '' : moment.sum;
    return `${moment.kind}|${who}|${sum}|${moment.cards.map((c) => c.id).join(',')}`;
  }, [moment]);

  const kind = moment?.kind ?? null;
  const stepCount = steps.length;

  const plan = useMemo(
    () => (kind ? buildPlan(kind, slots, stepCount, reducedMotion ? 0 : paceMult) : null),
    [kind, slots, stepCount, paceMult, reducedMotion],
  );

  useEffect(() => {
    const m = momentRef.current;
    if (!m || !plan || !sig) return undefined;

    const seq = stepsRef.current;
    const last = seq.length > 0 ? seq[seq.length - 1] : 0;
    setShown(plan.reduced ? last : 0);
    setRevealed(plan.reduced);

    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, Math.max(0, ms)));
    };

    /** Centre du panneau — cible des gerbes de particules. */
    const aim = (): { x: number; y: number } =>
      centerOf(panelRef.current) ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };

    if (plan.reduced) {
      sfx.play(
        m.kind === 'triple7'
          ? 'triple7'
          : m.kind === 'dumpSuccess'
            ? 'dump-ok'
            : 'dump-fail',
      );
    } else if (m.kind === 'triple7') {
      at(0, () => sfx.play('card-flip'));
      at(plan.spinAt, () => sfx.play('triple7'));
      at(plan.flashAt, () => {
        setRevealed(true);
        haptics.buzz('game-over-win');
        const { x, y } = aim();
        const intensity = fxRef.current;
        fx.shockwave(x, y, intensity, 42);
        fx.burst('sparkle', { x, y, intensity, count: 46 });
      });
      at(plan.confettiAt, () => {
        const { x, y } = aim();
        fx.burst('confetti', { x, y, intensity: fxRef.current });
      });
    } else {
      at(0, () => sfx.play('deal'));
      seq.forEach((value, k) => {
        at(plan.countAt + k * plan.countStep, () => {
          setShown(value);
          sfx.play('card-place');
        });
      });
      at(plan.verdictAt, () => {
        setRevealed(true);
        const { x, y } = aim();
        const intensity = fxRef.current;
        if (m.kind === 'dumpSuccess') {
          sfx.play('dump-ok');
          haptics.buzz('game-over-win');
          fx.shockwave(x, y, intensity, 96);
          fx.burst('sparkle', { x, y, intensity });
        } else {
          sfx.play('dump-fail');
          haptics.buzz('game-over-lose');
          fx.shockwave(x, y, intensity, 4);
          fx.burst('ash', { x, y, intensity });
        }
      });
    }

    at(plan.totalMs, () => onDoneRef.current());
    return () => timers.forEach((id) => clearTimeout(id));
  }, [sig, plan]);

  if (!moment || !plan) return null;

  const spread = slots <= 3 ? 9 : 8;
  const isFail = moment.kind === 'dumpFail';
  const who = moment.kind === 'triple7' ? moment.winnerName : moment.playerName;
  const sm = t.gameplayExtras.specialMoment;

  const srText =
    moment.kind === 'triple7'
      ? `Triple 7 : ${who} ${sm.triple7Sr}`
      : isFail
        ? `${who} ${sm.dumpFailSr.replace('{n}', String(shown))}`
        : `${who} ${sm.dumpOkSr.replace('{n}', String(shown))}`;

  return (
    <div
      className="special-moment"
      data-kind={moment.kind}
      style={
        {
          '--moment-in-ms': plan.reduced ? '0ms' : '300ms',
          '--moment-out-ms': `${plan.outMs}ms`,
          '--moment-out-delay': `${plan.outAt}ms`,
          '--moment-rise-ms': `${plan.riseMs}ms`,
          '--moment-spin-ms': `${plan.spinMs}ms`,
          '--moment-spin-delay': `${plan.spinAt}ms`,
          '--moment-title-ms': `${plan.titleMs}ms`,
          '--moment-title-delay': `${plan.titleAt}ms`,
          '--moment-sub-delay': `${plan.subAt}ms`,
          '--moment-flash-ms': `${plan.flashMs}ms`,
          '--moment-flash-delay': `${plan.flashAt}ms`,
          '--moment-collapse-ms': `${plan.collapseMs}ms`,
        } as CSSProperties
      }
    >
      <div className="moment-veil" aria-hidden />
      <div className="moment-halo" aria-hidden />

      <div className="moment-panel" ref={panelRef}>
        {moment.kind === 'triple7' && !plan.reduced && <div className="moment-flash" aria-hidden />}

        {isDump && (
          <p className="moment-subtitle">
            <strong>{who}</strong> {sm.dumpsHandSuffix}
          </p>
        )}

        <div
          className="moment-fan"
          data-kind={moment.kind}
          data-collapsed={revealed && isFail ? 'true' : undefined}
          aria-hidden
        >
          {Array.from({ length: slots }, (_, i) => {
            const card = cards[i];
            const fanI = i - (slots - 1) / 2;
            const slotStyle = {
              '--fan-i': String(fanI),
              '--fan-rot': `${(fanI * spread).toFixed(2)}deg`,
              '--fan-lift': `${Math.abs(fanI) * 6}px`,
            } as CSSProperties;
            const riseStyle = { '--moment-delay': `${plan.rise[i] ?? 0}ms` } as CSSProperties;
            return (
              <div key={card?.id ?? `slot-${i}`} className="moment-fan__slot" style={slotStyle}>
                <div className="moment-fan__act">
                  <div className="moment-fan__rise" style={riseStyle}>
                    {card ? (
                      <Card
                        card={card}
                        size="lg"
                        skin={moment.skin}
                        cardBack={moment.cardBack}
                        winner={moment.kind === 'triple7'}
                      />
                    ) : (
                      <CardBack
                        size="lg"
                        skin={moment.skin}
                        cardBack={moment.cardBack}
                        ariaLabel={null}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {moment.kind === 'triple7' ? (
          <>
            <h2 className="moment-title">TRIPLE 7</h2>
            <p className="moment-subtitle">
              {sm.instantWinOf} <strong>{who}</strong>
            </p>
          </>
        ) : (
          <>
            <div className="moment-count" data-state={revealed ? (isFail ? 'ko' : 'ok') : 'run'}>
              <span key={shown} className="moment-count__value">
                {shown}
              </span>
              <span className="moment-count__limit">/ 21</span>
            </div>
            {revealed && (
              <span className="moment-verdict" data-tone={isFail ? 'ko' : 'ok'}>
                {isFail ? sm.verdictFail : sm.verdictOk}
              </span>
            )}
          </>
        )}
      </div>

      <p className="sr-only" role="status">
        {srText}
      </p>
    </div>
  );
}
