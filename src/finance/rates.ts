/**
 * Taxas de câmbio de REFERÊNCIA (fonte pública gratuita, sem chaves).
 *
 * Regras:
 * - As taxas são apenas indicativas ("taxa de referência"); a app nunca
 *   apresenta estes valores como taxas bancárias garantidas.
 * - Nenhum registo financeiro é reescrito com estas taxas; servem só para
 *   estimativas e previsões na moeda principal.
 * - O resultado é guardado em cache em settings.rates e reutilizado por até
 *   12 horas; a app nunca afirma atualização em segundo plano.
 * - Falhas de rede são silenciosas: a app continua a funcionar sem taxas.
 */
import type { CachedRate } from "./types";

const API_BASE = "https://open.er-api.com/v6/latest/";
export const RATE_SOURCE_LABEL = "taxa de referência (open.er-api.com)";
/** 12 horas em milissegundos. */
export const RATE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export const rateKey = (from: string, to: string) => `${from}_${to}`;

export function rateIsStale(rate: CachedRate | undefined): boolean {
  if (!rate) return true;
  const t = Date.parse(rate.updatedAt);
  return !Number.isFinite(t) || Date.now() - t > RATE_MAX_AGE_MS;
}

/**
 * Vai buscar taxas de referência para `targets` a partir de `base`.
 * Devolve null em caso de falha (rede, resposta inválida, etc.).
 */
export async function fetchReferenceRates(
  base: string,
  targets: string[],
): Promise<Record<string, CachedRate> | null> {
  const wanted = targets.filter((t) => t && t !== base);
  if (wanted.length === 0) return {};
  try {
    const res = await fetch(`${API_BASE}${encodeURIComponent(base)}`);
    if (!res.ok) return null;
    const json: unknown = await res.json();
    if (
      typeof json !== "object" ||
      json === null ||
      (json as { result?: unknown }).result !== "success" ||
      typeof (json as { rates?: unknown }).rates !== "object"
    ) {
      return null;
    }
    const rates = (json as { rates: Record<string, unknown> }).rates;
    const updatedAt = new Date().toISOString();
    const out: Record<string, CachedRate> = {};
    for (const t of wanted) {
      const r = rates[t];
      if (typeof r === "number" && Number.isFinite(r) && r > 0) {
        out[rateKey(base, t)] = { rate: r, source: RATE_SOURCE_LABEL, updatedAt };
      }
    }
    return out;
  } catch {
    return null;
  }
}
