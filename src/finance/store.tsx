import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { todayISO, round2 } from "./format";
import { normalizeName } from "./engine";
import type {
  Account,
  Category,
  FinanceData,
  MonthPlan,
  Movement,
  PlannedExpense,
  PlannedIncome,
  Person,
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
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = emptyData();
      fresh.categories = seedCategories();
      return fresh;
    }
    const parsed = JSON.parse(raw) as FinanceData;
    // Cópia de segurança antes da primeira migração (nunca é apagada pela app).
    if (!Array.isArray(parsed.people) && !localStorage.getItem(`${STORAGE_KEY}.backup-pre-pessoas`)) {
      localStorage.setItem(`${STORAGE_KEY}.backup-pre-pessoas`, raw);
    }
    return migrate({ ...emptyData(), ...parsed });
  } catch {
    // Nunca perder dados ilegíveis: guardar uma cópia antes de continuar.
    if (raw) {
      try {
        localStorage.setItem(`${STORAGE_KEY}.backup-${Date.now()}`, raw);
      } catch {
        /* ignora */
      }
    }
    return emptyData();
  }
}

/**
 * Migração NÃO destrutiva: cria perfis de pessoas a partir dos nomes já
 * guardados nos empréstimos e liga cada empréstimo ao seu perfil.
 * Nenhum registo é apagado ou alterado para além de acrescentar `personId`.
 * Idempotente: pode correr em cada arranque.
 */
function migrate(d: FinanceData): FinanceData {
  const people: Person[] = Array.isArray(d.people) ? [...d.people] : [];
  const byName = new Map(people.map((p) => [normalizeName(p.name), p]));
  const receivables = d.receivables.map((r) => {
    if (r.personId && people.some((p) => p.id === r.personId)) return r;
    const key = normalizeName(r.person || "Sem nome");
    let p = byName.get(key);
    if (!p) {
      p = {
        id: uid(),
        name: (r.person || "Sem nome").trim().replace(/\s+/g, " "),
        createdAt: r.createdAt ?? new Date().toISOString(),
      };
      people.push(p);
      byName.set(key, p);
    }
    return { ...r, personId: p.id };
  });
  // Fase 3: listas novas acrescentadas sem tocar nos registos existentes.
  return {
    ...d,
    people,
    receivables,
    creditCards: Array.isArray(d.creditCards) ? d.creditCards : [],
    cardPurchases: Array.isArray(d.cardPurchases) ? d.cardPurchases : [],
    cardPayments: Array.isArray(d.cardPayments) ? d.cardPayments : [],
    settings: d.settings && typeof d.settings === "object" ? d.settings : {},
  };
}

export interface LoanInput {
  personId: string;
  description: string;
  amount: number;
  date: string;
  accountId: string;
  dueDate?: string | undefined;
  notes?: string | undefined;
}

export interface MovementEdit {
  description?: string | undefined;
  amount?: number | undefined;
  date?: string | undefined;
  categoryId?: string | undefined;
  accountId?: string | undefined;
  fromAccountId?: string | undefined;
  toAccountId?: string | undefined;
  notes?: string | undefined;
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
  /** Devolve mensagem de erro ou null. */
  editMovement: (id: string, patch: MovementEdit) => string | null;
  addPerson: (p: { name: string; relationship?: string | undefined; notes?: string | undefined }) =>
    | { id: string; error?: undefined }
    | { id?: undefined; error: string };
  updatePerson: (id: string, patch: { name: string; relationship?: string | undefined; notes?: string | undefined }) => string | null;
  removePerson: (id: string) => string | null;
  addLoan: (r: LoanInput) => string | null;
  updateLoan: (id: string, r: LoanInput) => string | null;
  addRepayment: (args: {
    receivableId: string;
    amount: number;
    date: string;
    accountId: string;
    notes?: string | undefined;
  }) => string | null;
  removeReceivable: (id: string) => void;
  updatePlannedIncome: (month: string, id: string, patch: Partial<Omit<PlannedIncome, "id">>) => void;
  updatePlannedExpense: (month: string, id: string, patch: Partial<Omit<PlannedExpense, "movementId" | "id">>) => void;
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
  /**
   * Substitui TODOS os dados por um backup já validado.
   * Só deve ser chamada depois de validação completa, confirmação explícita
   * do utilizador e descarga automática de um backup do estado atual.
   */
  importData: (d: FinanceData) => void;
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

      editMovement: (id, patch) => {
        const mov = data.movements.find((m) => m.id === id);
        if (!mov) return "Movimento não encontrado.";
        const next: Movement = {
          ...mov,
          ...patch,
          description: patch.description ?? mov.description,
          amount: patch.amount ?? mov.amount,
          date: patch.date ?? mov.date,
        };
        if (!(next.amount > 0)) return "O valor tem de ser maior que zero.";
        if (!next.date) return "Indique a data.";
        const exists = (a?: string) => !!a && data.accounts.some((x) => x.id === a);
        if (next.type === "transfer") {
          if (!exists(next.fromAccountId) || !exists(next.toAccountId))
            return "Escolha as contas de origem e destino.";
          if (next.fromAccountId === next.toAccountId)
            return "A conta de origem e destino têm de ser diferentes.";
        } else if (!exists(next.accountId)) return "Escolha a conta.";
        if (next.type === "repayment" && next.receivableId) {
          const rec = data.receivables.find((r) => r.id === next.receivableId);
          if (rec) {
            const others = data.movements
              .filter((m) => m.type === "repayment" && m.receivableId === rec.id && m.id !== id)
              .reduce((s2, m) => s2 + m.amount, 0);
            if (round2(others + next.amount) > rec.amount + 0.005)
              return `As devoluções (${round2(others + next.amount).toFixed(2)} €) ultrapassariam o valor emprestado (${rec.amount.toFixed(2)} €).`;
          }
        }
        if (next.type === "loan" && next.receivableId) {
          const rec = data.receivables.find((r) => r.id === next.receivableId);
          if (rec) {
            const repaid = data.movements
              .filter((m) => m.type === "repayment" && m.receivableId === rec.id)
              .reduce((s2, m) => s2 + m.amount, 0);
            if (next.amount + 0.005 < repaid)
              return `O valor não pode ser inferior ao já devolvido (${round2(repaid).toFixed(2)} €).`;
          }
        }
        mutate((d) => {
          d.movements = d.movements.map((m) => (m.id === id ? next : m));
          // Manter o registo A Receber sincronizado com o movimento do empréstimo.
          if (next.type === "loan" && next.receivableId) {
            d.receivables = d.receivables.map((r) =>
              r.id === next.receivableId
                ? { ...r, amount: next.amount, date: next.date, accountId: next.accountId ?? r.accountId, notes: next.notes }
                : r,
            );
          }
          return d;
        });
        return null;
      },

      addPerson: (p) => {
        const name = p.name.trim().replace(/\s+/g, " ");
        if (!name) return { error: "Indique o nome." };
        const key = normalizeName(name);
        if (data.people.some((x) => normalizeName(x.name) === key))
          return { error: "Já existe uma pessoa com este nome." };
        const id = uid();
        mutate((d) => {
          d.people.push({ id, name, relationship: p.relationship?.trim() || undefined, notes: p.notes?.trim() || undefined, createdAt: new Date().toISOString() });
          return d;
        });
        return { id };
      },
      updatePerson: (id, p) => {
        const name = p.name.trim().replace(/\s+/g, " ");
        if (!name) return "Indique o nome.";
        const key = normalizeName(name);
        if (data.people.some((x) => x.id !== id && normalizeName(x.name) === key))
          return "Já existe outra pessoa com este nome.";
        mutate((d) => {
          d.people = d.people.map((x) =>
            x.id === id ? { ...x, name, relationship: p.relationship?.trim() || undefined, notes: p.notes?.trim() || undefined } : x,
          );
          d.receivables = d.receivables.map((r) => (r.personId === id ? { ...r, person: name } : r));
          return d;
        });
        return null;
      },
      removePerson: (id) => {
        if (data.receivables.some((r) => r.personId === id))
          return "Esta pessoa tem empréstimos registados. Elimine-os primeiro.";
        mutate((d) => {
          d.people = d.people.filter((x) => x.id !== id);
          return d;
        });
        return null;
      },

      addLoan: (r) => {
        if (!(r.amount > 0)) return "Indique um valor maior que zero.";
        if (!r.accountId) return "Escolha a conta de origem.";
        mutate((d) => {
          const person = d.people.find((p) => p.id === r.personId);
          if (!person) return d;
          const rec: Receivable = { ...r, person: person.name, id: uid(), createdAt: new Date().toISOString() };
          d.receivables.push(rec);
          addMovementInternal(d, {
            type: "loan",
            description: r.description || `Empréstimo a ${person.name}`,
            amount: r.amount,
            date: r.date,
            accountId: r.accountId,
            receivableId: rec.id,
            notes: r.notes,
          });
          return d;
        });
        return null;
      },
      updateLoan: (id, r) => {
        const rec = data.receivables.find((x) => x.id === id);
        if (!rec) return "Empréstimo não encontrado.";
        if (!(r.amount > 0)) return "Indique um valor maior que zero.";
        if (!r.accountId) return "Escolha a conta de origem.";
        const person = data.people.find((p) => p.id === r.personId);
        if (!person) return "Escolha a pessoa.";
        const repaid = round2(
          data.movements.filter((m) => m.type === "repayment" && m.receivableId === id).reduce((s2, m) => s2 + m.amount, 0),
        );
        if (r.amount + 0.005 < repaid)
          return `O valor não pode ser inferior ao já devolvido (${repaid.toFixed(2)} €).`;
        mutate((d) => {
          d.receivables = d.receivables.map((x) =>
            x.id === id ? { ...x, ...r, person: person.name } : x,
          );
          const hasLoanMov = d.movements.some((m) => m.type === "loan" && m.receivableId === id);
          if (hasLoanMov) {
            d.movements = d.movements.map((m) =>
              m.type === "loan" && m.receivableId === id
                ? { ...m, amount: r.amount, date: r.date, accountId: r.accountId, notes: r.notes, description: r.description || `Empréstimo a ${person.name}` }
                : m,
            );
          } else {
            addMovementInternal(d, { type: "loan", description: r.description || `Empréstimo a ${person.name}`, amount: r.amount, date: r.date, accountId: r.accountId, receivableId: id, notes: r.notes });
          }
          return d;
        });
        return null;
      },
      addRepayment: ({ receivableId, amount, date, accountId, notes }) => {
        const rec = data.receivables.find((r) => r.id === receivableId);
        if (!rec) return "Empréstimo não encontrado.";
        if (!(amount > 0)) return "Indique um valor maior que zero.";
        if (!accountId) return "Escolha a conta que recebeu o dinheiro.";
        const repaid = data.movements
          .filter((m) => m.type === "repayment" && m.receivableId === receivableId)
          .reduce((s2, m) => s2 + m.amount, 0);
        if (round2(repaid + amount) > rec.amount + 0.005)
          return `Valor superior ao que falta receber (${round2(rec.amount - repaid).toFixed(2)} €).`;
        mutate((d) => {
          addMovementInternal(d, {
            type: "repayment",
            description: `Devolução de ${rec.person}`,
            amount,
            date,
            accountId,
            receivableId,
            notes,
          });
          return d;
        });
        return null;
      },
      updatePlannedIncome: (month, id, patch) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          plan.incomes = plan.incomes.map((i) => (i.id === id ? { ...i, ...patch } : i));
          return d;
        }),
      updatePlannedExpense: (month, id, patch) =>
        mutate((d) => {
          const plan = getPlanDraft(d, month);
          plan.expenses = plan.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e));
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

      importData: (incoming) =>
        mutate(() => {
          // Cópia de segurança do estado atual antes de substituir (nunca apagada pela app).
          try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) localStorage.setItem(`${STORAGE_KEY}.backup-pre-import`, raw);
          } catch {
            /* ignora */
          }
          return migrate({ ...emptyData(), ...structuredClone(incoming) });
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
