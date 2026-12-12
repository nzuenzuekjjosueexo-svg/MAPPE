import { useEffect } from 'react';
import { useI18n } from '../i18n';

export type LegalTab = 'mentions' | 'privacy' | 'cgu' | 'cookies';

export interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
  onChangeTab?: (tab: LegalTab) => void;
}

const CONTACT_EMAIL =
  import.meta.env.VITE_LEGAL_CONTACT?.trim() ||
  import.meta.env.VITE_LEGAL_EMAIL?.trim() ||
  'nzuenzuekjjosueexo@gmail.com';
const PUBLISHER_NAME =
  import.meta.env.VITE_LEGAL_PUBLISHER?.trim() ||
  'La Mappe Team';
const DB_PROVIDER =
  import.meta.env.VITE_LEGAL_HOST?.trim() ||
  import.meta.env.VITE_LEGAL_DB_HOST?.trim() ||
  'Managed PostgreSQL (Supabase / Neon) & SQLite';

export function LegalModal({
  open,
  initialTab = 'mentions',
  onClose,
  onChangeTab,
}: LegalModalProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const tabs: Array<{ id: LegalTab; label: string }> = [
    { id: 'mentions', label: t.legal.tabs.mentions },
    { id: 'privacy', label: t.legal.tabs.privacy },
    { id: 'cgu', label: t.legal.tabs.cgu },
    { id: 'cookies', label: t.legal.tabs.cookies },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl bg-[#151822] border border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="min-w-0">
            <h2 id="legal-modal-title" className="text-base sm:text-lg font-display font-bold text-slate-50 truncate">
              {t.legal.title}
            </h2>
            <p className="text-[0.7rem] text-[#8D98A8] mt-0.5">
              {t.legal.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.legal.closeAria}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-[#1E212C] border border-white/10 text-slate-300 hover:text-white grid place-items-center"
          >
            ✕
          </button>
        </header>

        <div className="px-5 pt-3 pb-2 border-b border-white/8 flex flex-wrap gap-1.5" role="tablist">
          {tabs.map((tab) => {
            const active = initialTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab?.(tab.id)}
                className={[
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition',
                  active
                    ? 'bg-[#00D4FF]/15 border border-[#00D4FF]/50 text-[#00D4FF]'
                    : 'bg-[#1E212C] border border-white/8 text-[#B4BECB] hover:text-white',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 text-xs sm:text-[0.82rem] text-[#C8D1DD] leading-relaxed space-y-4">
          {initialTab === 'mentions' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                {t.legal.mentions.heading}
              </h3>
              <p>
                <strong>{t.legal.mentions.publisherLabel}</strong> {PUBLISHER_NAME}.{' '}
                {t.legal.mentions.contactLabel}{' '}
                <a href={`mailto:${CONTACT_EMAIL}`} className="font-mono text-[#00D4FF] hover:underline">
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
              <p>
                <strong>{t.legal.mentions.hostingLabel}</strong> {t.legal.mentions.hostingValue}
              </p>
              <p>
                <strong>{t.legal.mentions.storageLabel}</strong> {DB_PROVIDER}.
              </p>
              <p>
                <strong>{t.legal.mentions.ipHeading}</strong> {t.legal.mentions.ipBody}
              </p>
            </section>
          )}

          {initialTab === 'privacy' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                {t.legal.privacy.heading}
              </h3>
              <p>{t.legal.privacy.intro}</p>
              <ul className="list-disc pl-5 space-y-1.5">
                {t.legal.privacy.items.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong> {item.body}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {initialTab === 'cgu' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                {t.legal.cgu.heading}
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                {t.legal.cgu.items.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong> {item.body}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {initialTab === 'cookies' && (
            <section className="space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-50">
                {t.legal.cookies.heading}
              </h3>
              <p>
                <strong>{t.legal.cookies.noAdsTitle}</strong> {t.legal.cookies.noAdsBody}
              </p>
              <p>
                <strong>{t.legal.cookies.necessaryTitle}</strong>
              </p>
              <ul className="list-disc pl-5 space-y-1">
                {t.legal.cookies.items.map((item) => (
                  <li key={item.key}>
                    <code className="font-mono text-slate-100">{item.key}</code>: {item.body}
                  </li>
                ))}
              </ul>
              <p>{t.legal.cookies.outro}</p>
            </section>
          )}
        </div>

        <footer className="px-5 py-3.5 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-primary min-h-[40px] px-5 rounded-xl text-xs"
          >
            {t.legal.closeBtn}
          </button>
        </footer>
      </div>
    </div>
  );
}
