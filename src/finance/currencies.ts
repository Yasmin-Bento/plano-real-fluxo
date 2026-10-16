/** Lista ISO 4217 a partir do próprio navegador (sem dependências nem API paga). */
const FALLBACK = ["EUR", "USD", "GBP", "BRL", "CHF", "JPY", "CAD", "AUD", "CNY", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "MXN", "INR", "ZAR", "AOA", "MZN", "CVE"];

export interface CurrencyOption {
  code: string;
  name: string;
}

let cache: CurrencyOption[] | null = null;

export function currencyOptions(): CurrencyOption[] {
  if (cache) return cache;
  let codes: string[] = FALLBACK;
  try {
    const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (fn) codes = fn("currency");
  } catch {
    /* usa lista de reserva */
  }
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames(["pt-PT"], { type: "currency" });
  } catch {
    names = null;
  }
  cache = codes.map((code) => ({ code, name: names?.of(code) ?? code }));
  return cache;
}

export const DEFAULT_CURRENCY = "EUR";
