import { translate } from "@/i18n/language";

export function formatEUR(value: number, opts?: { signed?: boolean | undefined }): string {
  const n = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n) < 0.005 ? 0 : n);
  if (opts?.signed && n > 0.005) return `+${formatted}`;
  return formatted;
}

/** "2026-10-06" -> "06/10/2026" */
export function formatDate(iso?: string): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

/** "2026-10" -> "Outubro 2026" */
export function formatMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const idx = Number(m) - 1;
  return `${translate(MONTHS[idx] ?? m ?? "")} ${y}`;
}

export function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function currentMonthKey(): string {
  return todayISO().slice(0, 7);
}

export function parseAmount(input: string): number {
  const cleaned = input.replace(/\s/g, "").replace(",", ".");
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Formata um valor numa moeda ISO 4217 (registos mantêm a sua moeda original). */
export function formatMoney(value: number, currency: string): string {
  const n = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat("pt-PT", { style: "currency", currency }).format(
      Math.abs(n) < 0.005 ? 0 : n,
    );
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}
