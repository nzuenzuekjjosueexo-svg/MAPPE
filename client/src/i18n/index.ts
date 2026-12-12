import { usePrefs } from '../prefs/PrefsContext';
import type { Locale } from '../prefs/prefs';
import { I18N_MESSAGES, type Messages, type ServerErrorCode } from './translations';

export { I18N_MESSAGES, type Messages, type ServerErrorCode };

export function getMessages(locale: Locale = 'fr'): Messages {
  return I18N_MESSAGES[locale] ?? I18N_MESSAGES.fr;
}

export function translateServerError(
  res: { code?: string; error?: string } | null | undefined,
  locale: Locale = 'fr',
  fallback?: string,
): string {
  const dict = getMessages(locale).serverErrors;
  const code = res?.code as ServerErrorCode | undefined;
  if (code && Object.prototype.hasOwnProperty.call(dict, code)) {
    return dict[code];
  }
  return res?.error || fallback || dict.INTERNAL_ERROR;
}

export function useI18n(): { locale: Locale; t: Messages } {
  const { prefs } = usePrefs();
  const locale = prefs.locale ?? 'fr';
  return {
    locale,
    t: getMessages(locale),
  };
}
