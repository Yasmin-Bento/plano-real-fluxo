import { english } from './messages';

export type Language = 'pt' | 'en';
export const LANGUAGE_KEY = 'financas.interface-language';
let activeLanguage: Language = 'pt';

export function getLanguage(): Language { return activeLanguage; }
export function setActiveLanguage(language: Language): void { activeLanguage = language; }
export function validLanguage(value: unknown): Language { return value === 'en' ? 'en' : 'pt'; }

/** Only application-owned literal text is passed here, never user records. */
export function translate(text: string, language: Language = activeLanguage): string {
  if (language === 'pt') return text;
  const key = text.replace(/\s+/g, ' ').trim();
  const translated = english[key];
  if (translated === undefined) return text;
  const leading = text.match(/^\s*/)?.[0] ?? '';
  const trailing = text.match(/\s*$/)?.[0] ?? '';
  return leading + translated + trailing;
}

export function localizedLabels<T extends Record<string, string>>(labels: T): T {
  return Object.fromEntries(Object.entries(labels).map(([key, value]) => [key, translate(value)])) as T;
}
