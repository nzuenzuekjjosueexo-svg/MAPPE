import type { ReactNode } from 'react';
import { SUIT_COLORS_ON_DARK } from '../utils/cards';
import { useI18n } from '../i18n';
import { SuitIcon } from './Icons';
import { SidePanel } from './SidePanel';

export interface RulesPanelProps {
  open: boolean;
  onClose: () => void;
  onStartTutorial?: () => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6 last:mb-1">
      <h3 className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-[#00D4FF] mb-2">
        {title}
      </h3>
      <div className="text-sm text-[#B4BECB] leading-relaxed space-y-2.5">{children}</div>
    </section>
  );
}

function WinCard({
  index,
  title,
  accent,
  children,
}: {
  index: number;
  title: string;
  accent: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-[#1E212C] border border-white/8 p-3.5">
      <p className="flex items-baseline gap-2 mb-1">
        <span
          className="font-mono font-bold text-sm leading-none tabular-nums"
          style={{ color: accent }}
        >
          {index}.
        </span>
        <strong className="font-display text-sm font-bold" style={{ color: accent }}>
          {title}
        </strong>
      </p>
      <p className="text-xs sm:text-sm text-[#B4BECB] leading-relaxed">{children}</p>
    </div>
  );
}

export function RulesPanel({ open, onClose, onStartTutorial }: RulesPanelProps) {
  const { t } = useI18n();

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={t.rules.title}
      subtitle={t.rules.subtitle}
    >
      <p className="mb-5 text-base font-medium leading-snug text-slate-100">{t.rules.intro}</p>

      {onStartTutorial && (
        <div className="mb-6 rounded-xl bg-[#121B28] border border-[#00D4FF]/30 p-3.5 flex flex-col gap-2.5">
          <p className="text-xs text-[#C8D1DD] leading-relaxed">{t.rules.tutorialPrompt}</p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartTutorial();
            }}
            className="btn-primary w-full min-h-[40px] rounded-xl text-xs"
          >
            {t.rules.tutorialCta}
          </button>
        </div>
      )}

      <Section title={t.rules.deckTitle}>
        <p>
          <strong className="text-slate-100">{t.rules.deckP1a}</strong>{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.heart }}>
              <SuitIcon suit="heart" />
            </span>
            {t.suits.heart}
          </span>
          ,{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.diamond }}>
              <SuitIcon suit="diamond" />
            </span>
            {t.suits.diamond}
          </span>
          ,{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.club }}>
              <SuitIcon suit="club" />
            </span>
            {t.suits.club}
          </span>
          ,{' '}
          <span className="inline-flex items-center gap-1 font-medium text-slate-100 whitespace-nowrap">
            <span style={{ color: SUIT_COLORS_ON_DARK.spade }}>
              <SuitIcon suit="spade" />
            </span>
            {t.suits.spade}
          </span>{' '}
          {t.rules.deckP1b} {t.rules.deckP1c}
        </p>
        <p>{t.rules.deckP2}</p>
      </Section>

      <Section title={t.rules.winsTitle}>
        <WinCard index={1} title={t.rules.win1Title} accent="#4ade80">
          {t.rules.win1Body}
        </WinCard>
        <WinCard index={2} title={t.rules.win2Title} accent="#f59e0b">
          {t.rules.win2Body}
        </WinCard>
        <WinCard index={3} title={t.rules.win3Title} accent="#00d4ff">
          {t.rules.win3Body}
        </WinCard>
      </Section>

      <Section title={t.rules.trickTitle}>
        <p>{t.rules.trickP1}</p>
        <p>{t.rules.trickP2}</p>
        <p>{t.rules.trickP3}</p>
        <p>{t.rules.trickP4}</p>
      </Section>

      <Section title={t.rules.specialsTitle}>
        <p>{t.rules.specialsP1}</p>
        <p>{t.rules.specialsP2}</p>
        <ul className="space-y-2">
          <li className="rounded-xl bg-white/[0.04] border border-cyan-400/25 p-2.5">
            <strong className="font-display text-cyan-200">KORA</strong>
            <span className="text-white/50"> {t.rules.koraSub}</span>
            <br />
            {t.rules.koraBody}
          </li>
          <li className="rounded-xl bg-white/[0.04] border border-amber-400/25 p-2.5">
            <strong className="font-display text-amber-200">RAFALE</strong>
            <span className="text-white/50"> {t.rules.rafaleSub}</span>
            <br />
            {t.rules.rafaleBody}
          </li>
          <li className="rounded-xl bg-white/[0.04] border border-rose-400/25 p-2.5">
            <strong className="font-display text-rose-200">CARNAGE</strong>
            <span className="text-white/50"> {t.rules.carnageSub}</span>
            <br />
            {t.rules.carnageBody}
          </li>
        </ul>
        <p className="text-white/50">{t.rules.specialsNote}</p>
      </Section>

      <Section title={t.rules.trophiesTitle}>
        <p>{t.rules.trophiesP1}</p>
        <p>{t.rules.trophiesP2}</p>
        <p className="text-white/50">{t.rules.trophiesP3}</p>
      </Section>

      <Section title={t.rules.timerTitle}>
        <p>{t.rules.timerP1}</p>
        <p>{t.rules.timerP2}</p>
        <p>{t.rules.timerP3}</p>
      </Section>

      <Section title={t.rules.reconnectTitle}>
        <p>{t.rules.reconnectP1}</p>
        <p>{t.rules.reconnectP2}</p>
        <p className="text-white/50">{t.rules.reconnectP3}</p>
      </Section>

      <Section title={t.rules.tableTitle}>
        <ul className="list-disc pl-4 space-y-1.5 text-white/60 marker:text-white/25">
          {t.rules.tableBullets.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>
    </SidePanel>
  );
}
