import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { IconDownload, IconShare } from './Icons';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    await promptInstall();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold text-[#00D4FF] bg-[#00D4FF]/10 border border-[#00D4FF]/30 transition hover:bg-[#00D4FF]/20'
            : 'inline-flex items-center justify-center gap-2 w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-[#00D4FF] bg-[#00D4FF]/10 border border-[#00D4FF]/30 transition hover:bg-[#00D4FF]/20'
        }
      >
        <IconDownload className="w-4 h-4 shrink-0" />
        <span>Installer l’app</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/75 p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#171922] border border-white/15 p-5 shadow-2xl text-left animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="ios-install-title" className="text-base font-bold text-slate-50">
                  Installer sur iPhone / iPad
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Ouvre La Mappe en plein écran, sans barre Safari.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Fermer"
                className="w-8 h-8 grid place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-sm text-slate-200">
              <li className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-md bg-white/10 grid place-items-center text-xs font-bold shrink-0">
                  1
                </span>
                <span className="flex items-center gap-1.5">
                  Touchez le bouton Partager <IconShare className="w-4 h-4 text-[#00D4FF] inline" /> en bas de Safari.
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-md bg-white/10 grid place-items-center text-xs font-bold shrink-0">
                  2
                </span>
                <span>Choisissez « Sur l’écran d’accueil ».</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-md bg-white/10 grid place-items-center text-xs font-bold shrink-0">
                  3
                </span>
                <span>Validez avec « Ajouter » en haut à droite.</span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl text-sm font-bold bg-[#00D4FF] text-[#06131A] transition hover:brightness-105"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
