import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useI18n } from '../i18n';
import { sfx } from '../audio/sfx';
import { centerOf, fx } from '../fx/engine';
import { usePrefs } from '../prefs/PrefsContext';
import { haptics } from '../utils/haptics';
import { IconSmile } from './Icons';

/** Une emote proposée par la roue. `id` est ce qui part au serveur. */
export interface EmoteDef {
  id: string;
  glyph: string;
  label: string;
}

/**
 * Jeu d'emotes par défaut — 8 entrées, toutes libellées en français.
 * L'orchestrateur reste libre d'en passer un autre : la roue s'adapte au
 * nombre reçu (l'arc est recalculé, pas figé).
 */
export const DEFAULT_EMOTES: EmoteDef[] = [
  { id: 'salut', glyph: '👋', label: 'Salut !' },
  { id: 'bravo', glyph: '👏', label: 'Bravo !' },
  { id: 'bien-joue', glyph: '😏', label: 'Bien joué' },
  { id: 'beau-pli', glyph: '🔥', label: 'Beau pli !' },
  { id: 'oups', glyph: '😅', label: 'Oups…' },
  { id: 'reflechis', glyph: '🤔', label: 'Je réfléchis…' },
  { id: 'chanceux', glyph: '🍀', label: 'Petit chanceux !' },
  { id: 'merci', glyph: '🙏', label: 'Merci !' },
];

/** Verrou anti-spam par défaut, côté client. Le serveur limite aussi. */
export const EMOTE_COOLDOWN_MS = 2000;

export interface EmoteWheelProps {
  /** Emotes proposées (6 à 8 recommandées). */
  emotes: Array<{ id: string; glyph: string; label: string }>;
  /** Appelé avec l'`id` de l'emote choisie. */
  onSend: (id: string) => void;
  /** Verrouille complètement le bouton (spectateur, partie terminée…). */
  disabled?: boolean;
  /** Durée du verrou après envoi, en ms. */
  cooldownMs?: number;
  /** Classe additionnelle sur la racine — sert à repositionner le bouton. */
  className?: string;
}

/** Rayon de déploiement, en px. Calibré pour tenir sur un écran de 320 px. */
const RADIUS = 118;
/** Rayon de la zone morte centrale : en dessous, le glissement n'élit personne. */
const DEAD_ZONE = 46;
/** Au-delà de ce déplacement, le geste est un glissement, plus un simple tap. */
const DRAG_SLOP = 12;
/** Première emote plein nord, puis sens horaire. */
const START_ANGLE = -Math.PI / 2;

/** Garde le centre de la roue à l'écran, même sur un très petit téléphone. */
function clampAxis(value: number, size: number, pad: number): number {
  if (size < pad * 2) return size / 2;
  return Math.min(size - pad, Math.max(pad, value));
}

/** Position d'une emote sur le cercle, en px relatifs au centre de la roue. */
function itemOffset(index: number, count: number, radius: number): { x: number; y: number } {
  const a = START_ANGLE + (index * 2 * Math.PI) / Math.max(1, count);
  return { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
}

/** Emote visée par un angle de glissement (secteur le plus proche). */
function indexForAngle(angle: number, count: number): number {
  const step = (2 * Math.PI) / Math.max(1, count);
  const k = Math.round((angle - START_ANGLE) / step);
  return ((k % count) + count) % count;
}

/**
 * Roue d'emotes radiale.
 *
 * Deux gestes, un seul code : au clavier / à la souris on ouvre puis on clique ;
 * au doigt on maintient le bouton, on glisse vers l'emote et on relâche. Le
 * glissement passe par une capture de pointeur sur le bouton, donc le doigt ne
 * « perd » jamais la roue même en sortant du bouton.
 *
 * Après un envoi, le bouton se verrouille `cooldownMs` avec un anneau de
 * recharge : l'utilisateur VOIT pourquoi il ne peut pas renvoyer.
 */
export function EmoteWheel({
  emotes,
  onSend,
  disabled = false,
  cooldownMs = EMOTE_COOLDOWN_MS,
  className = '',
}: EmoteWheelProps) {
  const { t } = useI18n();
  const { fxMult } = usePrefs();
  const menuId = useId();
  const localizedEmotes = emotes.map((e) => ({
    ...e,
    label: t.gameplayExtras.emoteWheel.emotes[e.id] ?? e.label,
  }));

  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [wheelRadius, setWheelRadius] = useState(RADIUS);
  const [active, setActive] = useState<number | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [kbNav, setKbNav] = useState(false);
  /** Epoch ms de fin de verrou, 0 = libre. */
  const [coolUntil, setCoolUntil] = useState(0);
  /** Incrémenté à chaque envoi : réarme l'animation de l'anneau de recharge. */
  const [coolSeq, setCoolSeq] = useState(0);

  const fabRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dragRef = useRef<{ id: number; moved: boolean; wasOpen: boolean } | null>(null);
  const pointerOpenedRef = useRef(false);

  // Miroirs synchrones : les gestionnaires de pointeur lisent l'état AVANT
  // que React n'ait rendu la mise à jour correspondante.
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const activeRef = useRef<number | null>(null);
  originRef.current = origin;
  activeRef.current = active;

  const count = emotes.length;
  const cooling = coolUntil > 0;
  const locked = disabled || cooling;

  /* ── Verrou anti-spam ─────────────────────────────────────────────────── */
  useEffect(() => {
    if (coolUntil <= 0) return;
    const left = coolUntil - Date.now();
    if (left <= 0) {
      setCoolUntil(0);
      return;
    }
    const t = window.setTimeout(() => setCoolUntil(0), left);
    return () => window.clearTimeout(t);
  }, [coolUntil]);

  /* ── Ouverture / fermeture ────────────────────────────────────────────── */
  const closeWheel = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setActive(null);
    activeRef.current = null;
    setKbNav(false);
    if (restoreFocus) fabRef.current?.focus({ preventScroll: true });
  }, []);

  const openWheel = useCallback(
    (viaKeyboard: boolean) => {
      if (count === 0) return;
      const c = centerOf(fabRef.current);
      if (!c) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const radius = vw < 500 || vh < 700 ? 94 : RADIUS;
      const padX = radius + 38;
      const hudRect = document.querySelector('.game-hud')?.getBoundingClientRect();
      const handRect = document.querySelector('.hand-bar')?.getBoundingClientRect();

      let maxX = vw - padX;
      if (handRect && handRect.left > vw * 0.5 && handRect.height > vh * 0.5) {
        maxX = Math.min(maxX, handRect.left - (radius + 36));
      }
      const x = maxX >= padX ? Math.min(maxX, Math.max(padX, c.x)) : clampAxis(c.x, vw, padX);

      const minY = (hudRect ? hudRect.bottom : 0) + radius + 34;
      let maxY = vh - (radius + 72);
      if (handRect && handRect.top > vh * 0.3 && handRect.height < vh * 0.65) {
        maxY = Math.min(maxY, handRect.top - (radius + 72));
      }
      const y =
        minY <= maxY
          ? Math.min(maxY, Math.max(minY, c.y))
          : Math.max(radius + 30, Math.min(vh - (radius + 36), (minY + maxY) / 2));

      const next = { x, y };
      originRef.current = next;
      activeRef.current = null;
      setWheelRadius(radius);
      setOrigin(next);
      setActive(null);
      setFocusIndex(0);
      setKbNav(viaKeyboard);
      setOpen(true);
      sfx.play('card-flip');
    },
    [count],
  );

  // Un verrou (envoi, prop `disabled`) referme la roue restée ouverte.
  useEffect(() => {
    if (locked && open) closeWheel(false);
  }, [locked, open, closeWheel]);

  // Échap ferme, où que soit le focus.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      closeWheel(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeWheel]);

  // La roue est ancrée en coordonnées fenêtre : un redimensionnement la ferme
  // plutôt que de la laisser flotter à côté du bouton.
  useEffect(() => {
    if (!open) return;
    const onResize = () => closeWheel(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, closeWheel]);

  // Filet de sécurité : si la capture de pointeur a été refusée, le relâchement
  // ne revient jamais au bouton. Sans cela, `dragRef` resterait armé et
  // bloquerait le survol des emotes.
  useEffect(() => {
    if (!open) return;
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [open]);

  // Navigation clavier : le focus suit l'index courant.
  useEffect(() => {
    if (!open || !kbNav) return;
    itemRefs.current[focusIndex]?.focus({ preventScroll: true });
  }, [open, kbNav, focusIndex]);

  /* ── Envoi ────────────────────────────────────────────────────────────── */
  const send = useCallback(
    (index: number) => {
      const emote = emotes[index];
      if (!emote || disabled || coolUntil > 0) return;

      onSend(emote.id);
      sfx.play('card-place');
      haptics.buzz('card-place');

      const c = originRef.current ?? centerOf(fabRef.current);
      // `fxMult` est l'autorité : 0 en « Sobre » ⇒ le moteur ne fait rien.
      if (c) fx.burst('sparkle', { x: c.x, y: c.y, intensity: fxMult, count: 12 });

      closeWheel(false);
      setCoolUntil(Date.now() + Math.max(0, cooldownMs));
      setCoolSeq((s) => s + 1);
    },
    [emotes, disabled, coolUntil, onSend, fxMult, closeWheel, cooldownMs],
  );

  /* ── Geste tactile : maintenir, glisser, relâcher ─────────────────────── */
  const onFabPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (locked || count === 0) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerOpenedRef.current = true;
      dragRef.current = { id: e.pointerId, moved: false, wasOpen: open };
      if (!open) openWheel(false);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture refusée : le glissement dégénère en simple clic */
      }
    },
    [locked, count, open, openWheel],
  );

  const onFabPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      const o = originRef.current;
      if (!drag || drag.id !== e.pointerId || !o) return;

      const dx = e.clientX - o.x;
      const dy = e.clientY - o.y;
      const dist = Math.hypot(dx, dy);
      if (dist > DRAG_SLOP) drag.moved = true;

      const next = dist < DEAD_ZONE ? null : indexForAngle(Math.atan2(dy, dx), count);
      if (next !== activeRef.current) {
        activeRef.current = next;
        setActive(next);
        if (next !== null) haptics.buzz('select');
      }
    },
    [count],
  );

  const endDrag = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== e.pointerId) return;
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* déjà relâchée */
      }

      const index = activeRef.current;
      if (index !== null) {
        send(index);
        return;
      }
      // Simple tap sur un bouton déjà ouvert ⇒ on referme.
      if (drag.wasOpen && !drag.moved) closeWheel(false);
    },
    [send, closeWheel],
  );

  const onFabPointerCancel = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.id !== e.pointerId) return;
    dragRef.current = null;
    activeRef.current = null;
    setActive(null);
  }, []);

  /** Clic « pur » : uniquement le clavier (Entrée / Espace) — le pointeur a déjà agi. */
  const onFabClick = useCallback(() => {
    if (pointerOpenedRef.current) {
      pointerOpenedRef.current = false;
      return;
    }
    if (locked) return;
    if (open) closeWheel(true);
    else openWheel(true);
  }, [locked, open, closeWheel, openWheel]);

  /* ── Clavier dans la roue ─────────────────────────────────────────────── */
  const onMenuKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (count === 0) return;
      let next: number | null = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (focusIndex + 1) % count;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (focusIndex - 1 + count) % count;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = count - 1;
      if (next === null) return;
      e.preventDefault();
      setKbNav(true);
      setFocusIndex(next);
    },
    [count, focusIndex],
  );

  const coolMs = Math.max(0, cooldownMs);

  return (
    <div className={`emote-wheel ${className}`.trim()}>
      {open && origin && (
        <>
          <div
            className="emote-wheel__scrim"
            aria-hidden="true"
            onPointerDown={() => closeWheel(false)}
          />
          <div
            id={menuId}
            role="menu"
            aria-label={t.gameplayExtras.emoteWheel.menuAria}
            className="emote-wheel__radial"
            onKeyDown={onMenuKeyDown}
            style={
              {
                left: `${origin.x}px`,
                top: `${origin.y}px`,
                '--emote-radius': `${wheelRadius}px`,
              } as CSSProperties
            }
          >
            <span className="emote-wheel__ring" aria-hidden="true" />

            {localizedEmotes.map((emote, i) => {
              const off = itemOffset(i, count, wheelRadius);
              return (
                <button
                  key={emote.id}
                  ref={(node) => {
                    itemRefs.current[i] = node;
                  }}
                  type="button"
                  role="menuitem"
                  aria-label={emote.label}
                  tabIndex={i === focusIndex ? 0 : -1}
                  data-active={i === active ? 'true' : undefined}
                  className="emote-wheel__item"
                  style={
                    {
                      '--ex': `${Math.round(off.x)}px`,
                      '--ey': `${Math.round(off.y)}px`,
                      '--i': i,
                    } as CSSProperties
                  }
                  onFocus={() => setFocusIndex(i)}
                  onPointerEnter={() => {
                    if (!dragRef.current) setActive(i);
                  }}
                  onPointerLeave={() => {
                    if (!dragRef.current) setActive((cur) => (cur === i ? null : cur));
                  }}
                  onClick={() => send(i)}
                >
                  <span className="emote-wheel__glyph" aria-hidden="true">
                    {emote.glyph}
                  </span>
                </button>
              );
            })}

            <span className="emote-wheel__hint" aria-hidden="true">
              {active !== null ? localizedEmotes[active]?.label : t.gameplayExtras.emoteWheel.chooseHint}
            </span>
          </div>
        </>
      )}

      <button
        ref={fabRef}
        type="button"
        className="emote-fab"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={
          cooling
            ? t.gameplayExtras.emoteWheel.coolingAria
            : t.gameplayExtras.emoteWheel.sendAria
        }
        title={
          cooling
            ? t.gameplayExtras.emoteWheel.coolingTitle
            : t.gameplayExtras.emoteWheel.sendAria
        }
        disabled={locked}
        data-open={open ? 'true' : undefined}
        data-cooling={cooling ? 'true' : undefined}
        onPointerDown={onFabPointerDown}
        onPointerMove={onFabPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={onFabPointerCancel}
        onClick={onFabClick}
      >
        <span className="emote-fab__glyph flex items-center justify-center text-[#9aa4b2]" aria-hidden="true">
          <IconSmile className="w-5 h-5" />
        </span>
        {cooling && (
          <svg key={coolSeq} className="emote-fab__cool" viewBox="0 0 48 48" aria-hidden="true">
            <circle
              className="emote-fab__cool-arc"
              cx="24"
              cy="24"
              r="21"
              style={{ '--cool-ms': `${coolMs}ms` } as CSSProperties}
            />
          </svg>
        )}
      </button>
    </div>
  );
}
