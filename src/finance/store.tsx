import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { todayISO } from "./format";
import type {
  Account,
  Category,
  FinanceData,
  MonthPlan,
  Movement,
  PlannedExpense,
  PlannedIncome,
  Receivable,
} from "./types";
import { emptyData, emptyPlan } from "./types";

const STORAGE_KEY = "financas.v1";

/**
 * Categorias são CONFIGURAÇÃO (não são registos financeiros).
 * Nenhum valor monetário é criado com elas.
 */
const DEFAULT_CATEGORY_NAMES = [
  "Alimentação",
  "Supermercado",
  "Habitação",
  "Transportes",
  "Saúde",
  "Educação",
  "Lazer",
  "Assinaturas",
  "Rendimento do trabalho",
  "Outros",
];

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function seedCategories(): Category[] {
  return DEFAULT_CATEGORY_NAMES.map((name) => ({ id: uid(), name }));
}

function load(): FinanceData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = emptyData();
      fresh.categories = seedCategories();
      return fresh;
    }
    const parsed = JSON.parse(raw) as FinanceData;
    return { ...emptyData(), ...parsed };
  } catch {
    return emptyData();
  }
}

interface FinanceContextValue {
  data: FinanceData;
  ready: boolean;
  today: string;
  // contas
  addAccount: (a: Omit<Account, "id" | "createdAt">) => void;
  updateAccount: (id: string, patch: Partial<Account>) => void;
  removeAccount: (id: string) => void;
  // categorias
  addCategory: (name: string) => void;
  updateCategory: (id: string, patch: Partial<Category>) => void;
  removeCategory: (id: string) => void;
  // movimentos
  addMovement: (m: Omit<Movement, "id" | "createdAt">) => Movement;
  updateMovement: (id: string, patch: Partial<Movement>) => void;
  removeMovement: (id: string) => void;
  // empréstimos
  addLoan: (r: Omit<Receivable, "id" | "createdAt">) => void;
  addRepayment: (args: {
    receivableId: string;
    amount: number;
    date: string;
    accountId: string;
    notes?: string | undefined;
  }) => void;
  removeReceivable: (id: string) => void;
  // planeamento
  updatePlan: (month: string, patch: Partial<MonthPlan>) => void;
  addPlannedIncome: (month: string, item: Omit<PlannedIncome, "id">) => void;
  removePlannedIncome: (month: string, id: string) => void;
  addPlannedExpense: (month: string, item: Omit<PlannedExpense, "id">) => void;
  removePlannedExpense: (month: string, id: string) => void;
  markPlannedExpenseDone: (
    month: string,
    itemId: string,
    actual: { amount: number; date: string; accountId: string; categoryId?: string | undefined },
  ) => void;
  unmarkPlannedExpense: (month: string, itemId: string) => void;
  resetAll: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<FinanceData>(() => emptyData());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setData(load());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* ignora quota */
    }
  }, [data, ready]);

  const mutate = useCallback((fn: (d: FinanceData) => FinanceData) => {
    setData((prev) => fn(structuredClone(prev)));
  }, []);

  const getPlanDraft = (d: FinanceData, month: string): MonthPlan => {
    if (!d.plans[month]) d.plans[month] = emptyPlan(month);
    return d.plans[month];
  };

  const value = useMemo<FinanceContextValue>(() => {
    const addMovementInternal = (d: FinanceData, m: Omit<Movement, "id" | "createdAt">) => {
      const mov: Movement = { ...m, id: uid(), createdAt: new Date().toISOString() };
      d.movements.push(mov);
      return mov;
    };

    return {
      data,
      ready,
      today: todayISO(),

      addAccount: (a) =>
        mutate((d) => {
          d.accounts.push({ ...a, id: uid(), createdAt: new Date().toISOString() });
          return d;
        }),
      updateAccount: (id, patch) =>
        mutate((d) => {
          d.accounts = d.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a));
          return d;
        }),
      removeAccount: (id) =>
        mutate((d) => {
          const used =
            d.movements.some(
              (m) => m.accountId === id || m.fromAccountId === id || m.toAccountId === id,
            ) || d.receivables.some((r) => r.accountId === id);
          const hasChildren = d.accounts.some((a) => a.parentId === id);
          if (used || hasChildren) {
            d.accounts = d.accounts.map((a) => (a.id === id ? { ...a, archived: true } : a));
          } else {
            d.accounts = d.accounts.filter((a) => a.id !== id);
          }
          return d;
        }),

      addCategory: (name) =>
        mutate((d) => {
          d.categories.push({ id: uid(), name });
          return d;
        }),
      updateCategory: (id, patch) =>
        mutate((d) => {
          d.categories = d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c));
          return d;
        }),
      removeCategory: (id) =>
        mutate((d) => {
          const used = d.movements.some((m) => m.categoryId === id);
          if (used) {
            d.categories = d.categories.map((c) =>
              c.id === id ? { ...c, archived: true } : c,
            );
          } else {
            d.categories = d.categories.filter((c) => c.id !== id);
          }
          return d;
        }),

      addMovement: (m) => {
        const mov: Movement = { ...m, id: uid(), createdAt: new Date().toISOString() };
        mutate((d) => {
          d.movements.push(mov);
          return d;
        });
        return mov;
      },
      updateMovement: (id, patch) =>
        mutate((d) => {
          d.movements = d.movements.map((m) => (m.id === id ? { ...m, ...patch } : m));
          return d;
        }),
      removeMovement: (id) =>
        mutate((d) => {
          const mov = d.movements.find((m) => m.id === id);
          d.movements = d.movements.filter((m) => m.id !== id);
          // Apagar um empréstimo concedido remove também o registo A Receber.
          if (mov?.type === "loan" && mov.receivableId) {
            d.receivables = d.receivables.filter((r) => r.id !== mov.receivableId);
            d.movements = d.movements.filter((m) => m.receivableId !== mov.receivableId);
          }
          // Desligar de um item planeado.
          if (mov?.plannedItemId) {
            for (const plan of Object.values(d.plans)) {
              plan.expenses = plan.expenses.map((e) =>
                e.id === mov.plannedItemId ? { ...e, movementId: undefined } : e,
              );
            }
          }
          return d;
        }),

      addLoan: (r) =>
        mutate((d) => {
          const rec: Receivable = { ...r, id: uid(), createdAt: new Date().toISOString() };
          d.receivables.push(rec);
          addMovementInternal(d, {
            type: "loan",
            description: r.description || `Empréstimo a ${r.person}`,
            amount: r.amount,
            date: r.date,
            accountId: r.accountId,
            receivableId: rec.id,
            notes: r.notes,
          });
          return d;
        }),
      addRepayment: ({ receivableId, amount, date, accountId, notes }) =>
        mutate((d) => {
          const rec = d.receivables.find((r) => r.id === receivableId);
          addMovementInternal(d, {
            type: "repayment",
            description: rec ? `Devolução de ${rec.person}` : "Devolução de empréstimo",
            amount,
            date,
            accountId,
            receivableId,
            notes,
          });
          return d;
        }),
      removeReceivable: (id) =>
        mutate((d) => {
          d.receivables = d.receivables.filter((r) => r.id !== id);
          d.movements = d.movements.filter((m) => m.receivableId !== id);
          return d;
        }),

      updatePlan: (month, patch) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          Object.assign(plan, patch);
          return d;
        }),
      addPlannedIncome: (month, item) =>
        mutate((d) => {
          getPlanDraft(d, month).incomes.push({ ...item, id: uid() });
          return d;
        }),
      removePlannedIncome: (month, id) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          plan.incomes = plan.incomes.filter((i) => i.id !== id);
          return d;
        }),
      addPlannedExpense: (month, item) =>
        mutate((d) => {
          getPlanDraft(d, month).expenses.push({ ...item, id: uid() });
          return d;
        }),
      removePlannedExpense: (month, id) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          const item = plan.expenses.find((e) => e.id === id);
          if (item?.movementId) {
            d.movements = d.movements.filter((m) => m.id !== item.movementId);
          }
          plan.expenses = plan.expenses.filter((e) => e.id !== id);
          return d;
        }),
      markPlannedExpenseDone: (month, itemId, actual) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          const item = plan.expenses.find((e) => e.id === itemId);
          if (!item || item.movementId) return d;
          const mov = addMovementInternal(d, {
            type: "expense",
            description: item.description,
            amount: actual.amount,
            date: actual.date,
            accountId: actual.accountId,
            categoryId: actual.categoryId ?? item.categoryId,
            plannedItemId: item.id,
          });
          item.movementId = mov.id;
          return d;
        }),
      unmarkPlannedExpense: (month, itemId) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          const item = plan.expenses.find((e) => e.id === itemId);
          if (!item?.movementId) return d;
          d.movements = d.movements.filter((m) => m.id !== item.movementId);
          item.movementId = undefined;
          return d;
        }),

      resetAll: () =>
        mutate(() => {
          const fresh = emptyData();
          fresh.categories = seedCategories();
          return fresh;
        }),
    };
  }, [data, ready, mutate]);

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error("useFinance precisa de estar dentro de FinanceProvider");
  return ctx;
}
