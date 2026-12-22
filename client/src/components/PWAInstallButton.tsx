import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n';
import { IconCheck, IconDownload, IconShare } from './Icons';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { t } = useI18n();
  const { canInstall, hasNativePrompt, isInstalled, isEmbedded, platform, promptInstall } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!showGuide) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      const outcome = await promptInstall();
      if (outcome !== 'unavailable') return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={t.pwa.installAppAria}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold text-[#00D4FF] bg-[#00D4FF]/10 border border-[#00D4FF]/30 transition hover:bg-[#00D4FF]/20'
            : 'inline-flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-[#00D4FF] bg-[#00D4FF]/10 border border-[#00D4FF]/30 transition hover:bg-[#00D4FF]/20'
        }
      >
        <IconDownload className="w-4 h-4 shrink-0" />
        <span>{t.pwa.installApp}</span>
      </button>

      {showGuide &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#171922] border border-white/15 p-5 shadow-2xl text-left"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="pwa-install-title" className="text-base font-bold text-slate-50">
                    {t.pwa.platformTitles[platform]}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">{t.pwa.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label={t.common.close}
                  className="w-8 h-8 grid place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white shrink-0"
                >
                  ×
                </button>
              </div>

              {isEmbedded && (
                <p className="mt-3 rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200 leading-relaxed">
                  {t.pwa.embeddedHint}
                </p>
              )}

              {platform === 'ios' && (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-200">
                  {t.pwa.iosSteps.map((step, i) => (
                    <li key={i} className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-md bg-white/10 grid place-items-center text-xs font-bold shrink-0">
                        {i + 1}
                      </span>
                      <span className="flex items-center gap-1.5 flex-wrap">
                        {step}
                        {i === 0 && <IconShare className="w-4 h-4 text-[#00D4FF] inline" />}
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {platform === 'android' && (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-200">
                  {t.pwa.androidSteps.map((step, i) => (
                    <li key={i} className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-md bg-white/10 grid place-items-center text-xs font-bold shrink-0">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              )}

              {platform === 'desktop' && (
                <ol className="mt-4 space-y-2.5 text-sm text-slate-200">
                  {t.pwa.desktopSteps.map((step, i) => (
                    <li key={i} className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-md bg-white/10 grid place-items-center text-xs font-bold shrink-0">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              )}

              <div className="mt-5 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="btn-secondary flex-1 min-h-[42px] px-3 rounded-xl text-xs font-semibold"
                >
                  {copied ? (
                    <>
                      <IconCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{t.pwa.linkCopied}</span>
                    </>
                  ) : (
                    <span>{t.pwa.copyLink}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="flex-1 min-h-[42px] px-3 rounded-xl text-sm font-bold bg-[#00D4FF] text-[#06131A] transition hover:brightness-105"
                >
                  {t.pwa.gotIt}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
