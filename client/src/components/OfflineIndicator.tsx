import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../i18n';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { t } = useI18n();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.5rem+var(--sab))] lg:bottom-[calc(1rem+var(--sab))] left-[calc(1rem+var(--sal))] z-[85] max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-xl bg-amber-500/95 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-lg"
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-slate-950 animate-pulse" />
      <span>{t.common.offlineBanner}</span>
    </div>
  );
}
