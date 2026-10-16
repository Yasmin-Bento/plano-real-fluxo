import { useMemo, useState } from "react";
import { periodRange, type MovementFilter, type PeriodPreset } from "@/finance/engine";
import { parseAmount } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { MOVEMENT_TYPE_LABELS, type MovementType } from "@/finance/types";
import { Field, fieldClass } from "./ui";

export interface FilterState {
  preset: PeriodPreset;
  from: string;
  to: string;
  categoryId: string;
  accountId: string;
  type: string;
  min: string;
  max: string;
  text: string;
}

export const emptyFilterState = (): FilterState => ({
  preset: "this",
  from: "",
  to: "",
  categoryId: "",
  accountId: "",
  type: "",
  min: "",
  max: "",
  text: "",
});

export const PRESET_LABELS: Record<PeriodPreset, string> = {
  this: "Este mês",
  prev: "Mês anterior",
  last3: "Últimos 3 meses",
  all: "Todo o período",
  custom: "Período personalizado",
};

export function useMovementFilter(initial?: Partial<FilterState>) {
  const { today } = useFinance();
  const [state, setState] = useState<FilterState>(() => ({ ...emptyFilterState(), ...initial }));
  const filter = useMemo<MovementFilter>(() => {
    const range =
      state.preset === "custom"
        ? { from: state.from || undefined, to: state.to || undefined }
        : periodRange(state.preset, today);
    return {
      ...range,
      categoryId: state.categoryId || undefined,
      accountId: state.accountId || undefined,
      type: (state.type || undefined) as MovementType | undefined,
      min: state.min.trim() ? parseAmount(state.min) : undefined,
      max: state.max.trim() ? parseAmount(state.max) : undefined,
      text: state.text || undefined,
    };
  }, [state, today]);
  return { state, setState, filter, reset: () => setState(emptyFilterState()) };
}

export function MovementFilterBar({
  state,
  setState,
  reset,
}: {
  state: FilterState;
  setState: (s: FilterState) => void;
  reset: () => void;
}) {
  const { data } = useFinance();
  const set = (patch: Partial<FilterState>) => setState({ ...state, ...patch });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(PRESET_LABELS) as PeriodPreset[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => set({ preset: p })}
            className={
              state.preset === p
                ? "rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                : "rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
            }
          >
            {PRESET_LABELS[p]}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {state.preset === "custom" ? (
          <>
            <Field label="De">
              <input type="date" className={fieldClass} value={state.from} onChange={(e) => set({ from: e.target.value })} />
            </Field>
            <Field label="Até">
              <input type="date" className={fieldClass} value={state.to} onChange={(e) => set({ to: e.target.value })} />
            </Field>
          </>
        ) : null}
        <Field label="Tipo">
          <select className={fieldClass} value={state.type} onChange={(e) => set({ type: e.target.value })}>
            <option value="">Todos</option>
            {(Object.keys(MOVEMENT_TYPE_LABELS) as MovementType[]).map((t) => (
              <option key={t} value={t}>
                {MOVEMENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Categoria">
          <select className={fieldClass} value={state.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            <option value="">Todas</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? " (arquivada)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Conta">
          <select className={fieldClass} value={state.accountId} onChange={(e) => set({ accountId: e.target.value })}>
            <option value="">Todas</option>
            {data.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.archived ? " (arquivada)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Pesquisar descrição">
          <input className={fieldClass} value={state.text} placeholder="Ex.: supermercado" onChange={(e) => set({ text: e.target.value })} />
        </Field>
        <Field label="Valor mínimo (€)">
          <input className={fieldClass} value={state.min} inputMode="decimal" onChange={(e) => set({ min: e.target.value })} />
        </Field>
        <Field label="Valor máximo (€)">
          <input className={fieldClass} value={state.max} inputMode="decimal" onChange={(e) => set({ max: e.target.value })} />
        </Field>
      </div>
      <button type="button" onClick={reset} className="text-xs font-medium text-primary underline">
        Limpar filtros
      </button>
    </div>
  );
}

/** Descrição legível dos filtros ativos (para relatórios/exportação). */
export function describeFilter(state: FilterState, names: { category?: string | undefined; account?: string | undefined }): string[] {
  const out: string[] = [];
  out.push(
    state.preset === "custom"
      ? `Período: ${state.from ? state.from.split("-").reverse().join("/") : "início"} a ${state.to ? state.to.split("-").reverse().join("/") : "hoje"}`
      : `Período: ${PRESET_LABELS[state.preset]}`,
  );
  if (state.type) out.push(`Tipo: ${MOVEMENT_TYPE_LABELS[state.type as MovementType]}`);
  if (names.category) out.push(`Categoria: ${names.category}`);
  if (names.account) out.push(`Conta: ${names.account}`);
  if (state.text) out.push(`Descrição contém: "${state.text}"`);
  if (state.min) out.push(`Valor mínimo: ${state.min} €`);
  if (state.max) out.push(`Valor máximo: ${state.max} €`);
  return out;
}
