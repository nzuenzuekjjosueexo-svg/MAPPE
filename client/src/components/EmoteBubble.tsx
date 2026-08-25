import { useEffect, useState, type CSSProperties } from 'react';
import { usePrefs } from '../prefs/PrefsContext';

export interface EmoteBubbleProps {
  /** Émoji affiché. */
  glyph: string;
  /** Nom accessible français, lu par les lecteurs d'écran. */
  label: string;
  /**
   * Numéro de séquence de l'emote : il DOIT changer à chaque nouvelle emote.
   * C'est lui qui réarme l'animation, sans quoi deux « bravo » d'affilée ne
   * rebondiraient qu'une seule fois (même glyphe ⇒ même DOM ⇒ pas de rejeu).
   */
  seq: number;
  /** Côté d'apparition. Par défaut au-dessus de l'élément parent. */
  placement?: 'top' | 'bottom';
  className?: string;
}

/** Durée d'affichage de référence, avant application du rythme. */
const BASE_HOLD_MS = 2000;
/** Doit rester égal à la durée de `emote-bubble-out` dans emotes.css. */
const OUT_MS = 260;

/**
 * Bulle d'emote au-dessus d'un joueur : elle surgit, rebondit, tient ~2 s puis
 * s'efface. Le parent doit être `position: relative`.
 *
 * Rendue même en mode « Sobre » : une emote reçue est une INFORMATION, pas de
 * la décoration. Seule son animation est neutralisée (voir emotes.css).
 */
export function EmoteBubble({
  glyph,
  label,
  seq,
  placement = 'top',
  className = '',
}: EmoteBubbleProps) {
  const { paceMult } = usePrefs();
  const [shown, setShown] = useState(true);

  // `paceMult` vaut 0 en animations réduites : la bulle garde alors sa durée
  // nominale, elle ne disparaît pas instantanément.
  const hold = Math.round(BASE_HOLD_MS * (paceMult > 0 ? Math.min(1.6, paceMult) : 1));

  useEffect(() => {
    setShown(true);
    const t = window.setTimeout(() => setShown(false), hold);
    return () => window.clearTimeout(t);
  }, [seq, hold]);

  if (!shown) return null;

  return (
    // La `key` force le remontage à chaque `seq` : c'est ce qui rejoue le rebond.
    <span
      key={seq}
      className={`emote-bubble ${className}`.trim()}
      data-place={placement}
      role="status"
      style={
        {
          '--hold-ms': `${hold}ms`,
          '--out-ms': `${OUT_MS}ms`,
          '--out-delay': `${Math.max(0, hold - OUT_MS)}ms`,
        } as CSSProperties
      }
    >
      <span className="emote-bubble__glyph" aria-hidden="true">
        {glyph}
      </span>
      <span className="sr-only">{label}</span>
      <span className="emote-bubble__tail" aria-hidden="true" />
    </span>
  );
}
