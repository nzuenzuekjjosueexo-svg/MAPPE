import { usePrefs } from '../prefs/PrefsContext';
import { PACES, PACE_LABELS, type Pace } from '../prefs/prefs';
import { haptics } from '../utils/haptics';
import { sfx } from '../audio/sfx';
import { SidePanel } from './SidePanel';

export interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

const PACE_HINT: Record<Pace, string> = {
  fast: 'Résolution nerveuse, environ 1,5 s par pli.',
  normal: 'Rythme d’une vraie table, environ 3 s par pli.',
  cinema: 'Chaque retournement respire, environ 5 s par pli.',
};

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="py-4 border-b border-white/8 last:border-b-0">
      <div className="flex items-center justify-between gap-4">
        <span className="font-semibold text-white/90">{label}</span>
        {children}
      </div>
      {hint && <p className="mt-1.5 text-xs text-white/45 leading-relaxed">{hint}</p>}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative w-14 h-8 shrink-0 rounded-full border transition-colors',
        checked
          ? 'bg-cyan-500/35 border-cyan-400/60'
          : 'bg-white/5 border-white/15',
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      <span
        className={[
          'absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-7' : 'translate-x-1',
        ].join(' ')}
      />
    </button>
  );
}

/**
 * Réglages du joueur : rythme de la chorégraphie, sons, vibration.
 * Chaque changement s'applique immédiatement — pas de bouton « Enregistrer ».
 */
export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const { prefs, setPrefs, resetPrefs, reducedMotion } = usePrefs();
  const canVibrate = haptics.supported;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Réglages"
      subtitle="Appliqués immédiatement"
    >
      <Row
        label="Rythme du pli"
        hint={
          reducedMotion
            ? 'Votre système demande de réduire les animations : la chorégraphie est raccourcie au maximum, quel que soit ce réglage.'
            : PACE_HINT[prefs.pace]
        }
      >
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/5 border border-white/10">
          {PACES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPrefs({ pace: p })}
              aria-pressed={prefs.pace === p}
              className={[
                'px-3 py-2 rounded-xl text-xs font-semibold transition-all min-w-[4.5rem]',
                prefs.pace === p
                  ? 'bg-gradient-to-br from-violet-500/90 to-cyan-500/80 text-white shadow-lg shadow-violet-500/25'
                  : 'text-white/55 hover:text-white/85',
              ].join(' ')}
            >
              {PACE_LABELS[p]}
            </button>
          ))}
        </div>
      </Row>

      <Row label="Sons" hint="Cartes posées, retournements, plis remportés.">
        <Toggle
          label="Effets sonores"
          checked={prefs.sound}
          onChange={(v) => {
            setPrefs({ sound: v });
            if (v) {
              sfx.unlock();
              sfx.play('card-place');
            }
          }}
        />
      </Row>

      {prefs.sound && (
        <Row label="Volume">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(prefs.volume * 100)}
            onChange={(e) => setPrefs({ volume: Number(e.target.value) / 100 })}
            onPointerUp={() => sfx.play('card-flip')}
            aria-label="Volume des effets sonores"
            className="w-40 accent-cyan-400"
          />
        </Row>
      )}

      <Row
        label="Vibration"
        hint={
          canVibrate
            ? 'Votre tour, chrono urgent, pli remporté.'
            : 'Non supporté par votre navigateur (iOS notamment).'
        }
      >
        <Toggle
          label="Retour haptique"
          checked={prefs.haptics && canVibrate}
          disabled={!canVibrate}
          onChange={(v) => {
            setPrefs({ haptics: v });
            if (v) haptics.buzz('select');
          }}
        />
      </Row>

      <button
        type="button"
        onClick={resetPrefs}
        className="mt-6 w-full py-3 rounded-xl text-sm font-medium text-white/60 bg-white/5 border border-white/10 transition hover:bg-white/10 hover:text-white/85"
      >
        Rétablir les réglages par défaut
      </button>
    </SidePanel>
  );
}
