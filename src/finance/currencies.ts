/** Lista ISO 4217 a partir do próprio navegador (sem dependências nem API paga). */
import { getLanguage } from "@/i18n/language";
const FALLBACK = ["EUR", "USD", "GBP", "BRL", "CHF", "JPY", "CAD", "AUD", "CNY", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "MXN", "INR", "ZAR", "AOA", "MZN", "CVE"];

export interface CurrencyOption {
  code: string;
  name: string;
}

const cache = new Map<string, CurrencyOption[]>();

export function currencyOptions(): CurrencyOption[] {
  const language = getLanguage();
  const cached = cache.get(language);
  if (cached) return cached;
  let codes: string[] = FALLBACK;
  try {
    const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (fn) codes = fn("currency");
  } catch {
    /* usa lista de reserva */
  }
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([language === "en" ? "en-GB" : "pt-PT"], { type: "currency" });
  } catch {
    names = null;
  }
  const options = codes.map((code) => ({ code, name: names?.of(code) ?? code }));
  cache.set(language, options);
  return options;
}

export const DEFAULT_CURRENCY = "EUR";
