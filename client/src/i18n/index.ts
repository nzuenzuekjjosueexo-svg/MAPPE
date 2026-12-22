import { usePrefs } from '../prefs/PrefsContext';
import type { Locale } from '../prefs/prefs';
import { I18N_MESSAGES, type Messages, type ServerErrorCode } from './translations';

export { I18N_MESSAGES, type Messages, type ServerErrorCode };
export type { Locale };
export { localizeCosmeticEntry, localizeCosmeticLabel } from './cosmetics';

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

export function translateRankLabel(label: string | null | undefined, locale: Locale = 'fr'): string {
  if (!label) return '';
  const r = getMessages(locale).ranks;
  const lower = label.toLowerCase();
  if (lower.startsWith('bois') || lower.startsWith('wood')) return label.replace(/^bois|^wood/i, r.bois);
  if (lower.startsWith('bronze')) return label.replace(/^bronze/i, r.bronze);
  if (lower.startsWith('argent') || lower.startsWith('silver')) return label.replace(/^argent|^silver/i, r.argent);
  if (lower.startsWith('or') || lower.startsWith('gold')) return label.replace(/^or|^gold/i, r.or);
  if (lower.startsWith('prestige')) return label.replace(/^prestige/i, r.prestige);
  return label;
}

const FR_MONTH_TO_EN: Record<string, string> = {
  janvier: 'January',
  février: 'February',
  mars: 'March',
  avril: 'April',
  mai: 'May',
  juin: 'June',
  juillet: 'July',
  août: 'August',
  septembre: 'September',
  octobre: 'October',
  novembre: 'November',
  décembre: 'December',
};

export function translateSeasonLabel(label: string | null | undefined, locale: Locale = 'fr'): string {
  if (!label) return '';
  if (locale === 'fr') return label;
  const trimmed = label.trim();
  const match = trimmed.match(/^Saison\s+([A-Za-zÀ-ÿ]+)\s+(\d{4})$/i);
  if (match) {
    const monthEn = FR_MONTH_TO_EN[match[1].toLowerCase()] ?? match[1];
    return `${monthEn} ${match[2]} Season`;
  }
  const badgeMatch = trimmed.match(/^Saison\s*·\s*(.+)$/i);
  if (badgeMatch) {
    return `Season · ${translateRankLabel(badgeMatch[1], locale)}`;
  }
  if (/^Saison\s+/i.test(trimmed)) {
    return `${trimmed.replace(/^Saison\s+/i, '')} Season`;
  }
  return trimmed;
}

export function translateQuest(
  kind: string,
  fallbackTitle: string,
  fallbackDescription: string,
  locale: Locale = 'fr',
): { title: string; description: string } {
  const dict = getMessages(locale).quests;
  const found = dict[kind];
  if (found) return found;
  return { title: fallbackTitle, description: fallbackDescription };
}

export function useI18n(): { locale: Locale; t: Messages } {
  const { prefs } = usePrefs();
  const locale = prefs.locale ?? 'fr';
  return {
    locale,
    t: getMessages(locale),
  };
}
