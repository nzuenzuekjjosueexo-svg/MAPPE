import { useState } from 'react';
import { useI18n } from '../i18n';
import { usePrefs } from '../prefs/PrefsContext';
import {
  INTENSITIES,
  LOCALES,
  PACES,
} from '../prefs/prefs';
import { haptics } from '../utils/haptics';
import { ambientMusic } from '../audio/ambient';
import { sfx } from '../audio/sfx';
import { SidePanel } from './SidePanel';
import { PWAInstallButton } from './PWAInstallButton';
import { LegalModal, type LegalTab } from './LegalModal';

export interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
}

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
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="font-semibold text-slate-100 text-sm min-w-0">{label}</span>
        {children}
      </div>
      {hint && <p className="mt-1.5 text-xs text-[#8D98A8] leading-relaxed">{hint}</p>}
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
        checked ? 'bg-[#00D4FF]/25 border-[#00D4FF]/60' : 'bg-[#1E212C] border-white/15',
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      <span
        className={[
          'absolute left-[3px] top-[3px] w-6 h-6 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-6' : 'translate-x-0',
        ].join(' ')}
      />
    </button>
  );
}

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const { prefs, setPrefs, resetPrefs, reducedMotion } = usePrefs();
  const { t } = useI18n();
  const canVibrate = haptics.supported;
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);

  return (
    <>
      <SidePanel
        open={open}
        onClose={onClose}
        title={t.settings.title}
        subtitle={t.settings.subtitle}
      >
        <Row label={t.settings.languageLabel} hint={t.settings.languageHint}>
          <div className="grid grid-cols-2 gap-1 seg-track">
            {LOCALES.map((loc) => (
              <button
                key={loc}
                type="button"
                data-active={prefs.locale === loc}
                onClick={() => setPrefs({ locale: loc })}
                aria-pressed={prefs.locale === loc}
                className="seg-btn min-h-[38px] px-3 py-1.5 text-xs"
              >
                {t.settings.languageNames[loc]}
              </button>
            ))}
          </div>
        </Row>

        <Row
          label={t.settings.paceLabel}
          hint={
            reducedMotion
              ? t.settings.reducedMotionHint
              : t.settings.paceHints[prefs.pace]
          }
        >
          <div className="grid grid-cols-3 gap-1 seg-track">
            {PACES.map((p) => (
              <button
                key={p}
                type="button"
                data-active={prefs.pace === p}
                onClick={() => setPrefs({ pace: p })}
                aria-pressed={prefs.pace === p}
                className="seg-btn min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs"
              >
                {t.settings.paceLabels[p]}
              </button>
            ))}
          </div>
        </Row>

        <Row label={t.settings.intensityLabel} hint={t.settings.intensityHints[prefs.intensity]}>
          <div className="grid grid-cols-3 gap-1 seg-track">
            {INTENSITIES.map((lvl) => (
              <button
                key={lvl}
                type="button"
                data-active={prefs.intensity === lvl}
                onClick={() => setPrefs({ intensity: lvl })}
                aria-pressed={prefs.intensity === lvl}
                className="seg-btn min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs"
              >
                {t.settings.intensityLabels[lvl]}
              </button>
            ))}
          </div>
        </Row>

        <Row label={t.settings.soundLabel} hint={t.settings.soundHint}>
          <Toggle
            label={t.settings.soundLabel}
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
          <Row label={t.settings.soundVolumeLabel}>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(prefs.volume * 100)}
              onChange={(e) => setPrefs({ volume: Number(e.target.value) / 100 })}
              onPointerUp={() => sfx.play('card-flip')}
              aria-label={t.settings.soundVolumeLabel}
              className="w-40 accent-[#00D4FF]"
            />
          </Row>
        )}

        <Row label={t.settings.musicLabel} hint={t.settings.musicHint}>
          <Toggle
            label={t.settings.musicLabel}
            checked={prefs.music}
            onChange={(v) => {
              setPrefs({ music: v });
              if (v) ambientMusic.unlock();
            }}
          />
        </Row>

        {prefs.music && (
          <Row label={t.settings.musicVolumeLabel}>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={Math.round(prefs.musicVolume * 100)}
              onChange={(e) => setPrefs({ musicVolume: Number(e.target.value) / 100 })}
              aria-label={t.settings.musicVolumeLabel}
              className="w-40 accent-[#00D4FF]"
            />
          </Row>
        )}

        <Row label={t.settings.colorblindLabel} hint={t.settings.colorblindHint}>
          <Toggle
            label={t.settings.colorblindLabel}
            checked={prefs.fourColorSuits}
            onChange={(v) => setPrefs({ fourColorSuits: v })}
          />
        </Row>

        <Row
          label={t.settings.hapticsLabel}
          hint={
            canVibrate
              ? t.settings.hapticsHint
              : t.settings.hapticsUnsupported
          }
        >
          <Toggle
            label={t.settings.hapticsLabel}
            checked={prefs.haptics && canVibrate}
            disabled={!canVibrate}
            onChange={(v) => {
              setPrefs({ haptics: v });
              if (v) haptics.buzz('select');
            }}
          />
        </Row>

        <div className="mt-5 flex flex-col gap-2.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setLegalTab('mentions')}
            className="btn-secondary w-full min-h-[44px] py-2.5 rounded-xl text-xs"
          >
            {t.settings.legalBtn}
          </button>
          <button
            type="button"
            onClick={resetPrefs}
            className="btn-secondary w-full min-h-[44px] py-2.5 rounded-xl text-xs"
          >
            {t.settings.resetBtn}
          </button>
        </div>
      </SidePanel>
      <LegalModal
        open={legalTab !== null}
        initialTab={legalTab ?? 'mentions'}
        onChangeTab={(tab) => setLegalTab(tab)}
        onClose={() => setLegalTab(null)}
      />
    </>
  );
}
