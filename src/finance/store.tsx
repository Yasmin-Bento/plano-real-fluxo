import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { todayISO, round2 } from "./format";
import { jarBalance, normalizeName, validateCardData, paidStatementsTouched, plannedMovement, reservationActual, goalPaymentFunding, accountBalance, mainCurrency, accountUnreservedAt, validJarTimeline } from "./engine";
import { fetchReferenceRates, rateIsStale, rateKey } from "./rates";
import type {
  Account,
  CachedRate,
  CardPayment,
  CardPurchase,
  CreditCard,
  Category,
  FinanceData,
  Goal,
  GoalReservation,
  JarMovement,
  MonthPlan,
  Movement,
  PlannedExpense,
  PlannedIncome,
  Person,
  Receivable,
  Subscription,
  SubscriptionPayment,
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
    if (!localStorage.getItem(`${STORAGE_KEY}.backup-pre-goal-plans`)) localStorage.setItem(`${STORAGE_KEY}.backup-pre-goal-plans`, raw);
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
    // Fase 3b: assinaturas, metas e jarros — aditivos, nunca tocam em registos antigos.
    subscriptions: Array.isArray(d.subscriptions) ? d.subscriptions : [],
    subscriptionPayments: Array.isArray(d.subscriptionPayments) ? d.subscriptionPayments : [],
    goals: Array.isArray(d.goals) ? d.goals.map((g) => ({ ...g, reservations: Array.isArray(g.reservations) ? g.reservations : [] })) : [],
    jarMovements: Array.isArray(d.jarMovements) ? d.jarMovements : [],
    settings: d.settings && typeof d.settings === "object" ? d.settings : {},
  };
}

function checkCard(c: Omit<CreditCard, "id" | "createdAt">, data: FinanceData): string | null {
  if (!c.name.trim()) return "Indique o nome do cartão.";
  if (!/^[A-Z]{3}$/.test(c.currency)) return "Escolha a moeda do cartão.";
  if (!(c.limit >= 0)) return "O limite tem de ser um valor válido.";
  const okDay = (n: number) => Number.isInteger(n) && n >= 1 && n <= 31;
  if (!okDay(c.closingDay)) return "O dia de fecho tem de estar entre 1 e 31.";
  if (!okDay(c.dueDay)) return "O dia de vencimento tem de estar entre 1 e 31.";
  if (c.accountId && !data.accounts.some((a) => a.id === c.accountId)) return "A conta de pagamento não existe.";
  return null;
}

type SubscriptionInput = Omit<Subscription, "id" | "createdAt" | "status">;

function checkSubscription(s: SubscriptionInput, data: FinanceData): string | null {
  if (!s.name.trim()) return "Indique o nome da assinatura.";
  if (!(s.amount > 0)) return "O valor tem de ser maior que zero.";
  if (!/^[A-Z]{3}$/.test(s.currency)) return "Escolha a moeda da assinatura.";
  if (!Number.isInteger(s.billingDay) || s.billingDay < 1 || s.billingDay > 31)
    return "O dia de cobrança tem de estar entre 1 e 31.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.startDate)) return "Indique a data de início.";
  if (s.endDate && s.endDate < s.startDate) return "A data de fim não pode ser anterior ao início.";
  if (s.paymentMethod === "credit_card") {
    if (!s.cardId || !data.creditCards.some((c) => c.id === s.cardId))
      return "Escolha o cartão de crédito.";
  } else if (!s.accountId || !data.accounts.some((a) => a.id === s.accountId && !a.archived)) {
    return "Escolha a conta de pagamento.";
  }
  if (s.manualRate !== undefined && !(s.manualRate > 0)) return "A taxa manual tem de ser maior que zero.";
  return null;
}

type GoalInput = Omit<Goal, "id" | "createdAt" | "status">;

function checkGoal(g: GoalInput, data: FinanceData): string | null {
  if (!g.name.trim()) return "Indique o nome da meta.";
  if (!(g.targetAmount > 0)) return "O objetivo tem de ser maior que zero.";
  if (!/^[A-Z]{3}$/.test(g.currency)) return "Escolha a moeda da meta.";
  if (![1, 2, 3].includes(g.priority)) return "Escolha a prioridade.";
  if (g.accountId && !data.accounts.some((a) => a.id === g.accountId))
    return "A conta associada não existe.";
  return null;
}

function validActualDate(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date && date <= todayISO();
}

function jarRemovalError(data: FinanceData, id: string): string | null {
  const j = data.jarMovements.find((j) => j.id === id);
  if (!j) return "Movimento do jarro não encontrado.";
  if (j.expenseMovementId) return "Anule o pagamento ligado em Planeamento ou Movimentações.";
  const remaining = { ...data, jarMovements: data.jarMovements.filter((r) => r.id !== id) };
  for (const account of new Set(remaining.jarMovements.filter((r) => r.goalId === j.goalId).map((r) => r.accountId))) {
    if (!validJarTimeline(remaining, j.goalId, account)) return "Esta reserva já foi utilizada. Anule primeiro o pagamento ou levantamento ligado.";
  }
  return null;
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

export interface PlannedActual {
  goalReservationUse?: number | undefined;
  amount: number;
  date: string;
  accountId: string;
  description?: string | undefined;
  categoryId?: string | undefined;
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
  markPlannedIncomeDone: (month: string, itemId: string, actual: PlannedActual) => string | null;
  markPlannedExpenseDone: (month: string, itemId: string, actual: PlannedActual) => string | null;
  unmarkPlannedIncome: (month: string, itemId: string) => string | null;
  unmarkPlannedExpense: (month: string, itemId: string) => string | null;
  /**
   * Substitui TODOS os dados por um backup já validado.
   * Só deve ser chamada depois de validação completa, confirmação explícita
   * do utilizador e descarga automática de um backup do estado atual.
   */
  importData: (d: FinanceData) => void;
  resetAll: () => void;
  // definições
  setMainCurrency: (code: string) => void;
  // cartões de crédito (devolvem mensagem de erro ou null)
  addCard: (c: Omit<CreditCard, "id" | "createdAt">) => string | null;
  updateCard: (id: string, c: Omit<CreditCard, "id" | "createdAt">) => string | null;
  /** Só apaga cartões sem histórico; com histórico, desativa. */
  removeCard: (id: string) => "removed" | "deactivated";
  /** confirmPaid = utilizador confirmou explicitamente alterar faturas já com pagamentos. */
  saveCardPurchase: (
    p: Omit<CardPurchase, "id" | "createdAt">,
    opts: { id?: string | undefined; confirmPaid?: boolean | undefined },
  ) => { error: string | null; needsConfirm?: boolean | undefined };
  removeCardPurchase: (id: string, confirmPaid?: boolean) => { error: string | null; needsConfirm?: boolean | undefined };
  saveCardPayment: (p: Omit<CardPayment, "id" | "createdAt">, id?: string) => string | null;
  removeCardPayment: (id: string) => void;
  // assinaturas (devolvem mensagem de erro ou null)
  addSubscription: (s: Omit<Subscription, "id" | "createdAt" | "status">) => string | null;
  updateSubscription: (id: string, s: Omit<Subscription, "id" | "createdAt" | "status">) => string | null;
  setSubscriptionStatus: (id: string, status: Subscription["status"]) => void;
  /** Só apaga assinaturas sem pagamentos confirmados; caso contrário, cancela. */
  removeSubscription: (id: string) => "removed" | "canceled";
  /**
   * Confirma uma ocorrência: cria o movimento de despesa (débito/débito direto)
   * ou a compra no cartão, e opcionalmente um A Receber (reembolso).
   * Nunca cria duplicados para a mesma ocorrência.
   */
  confirmSubscriptionPayment: (args: {
    subscriptionId: string;
    occurrenceDate: string;
    date: string;
    amount: number;
    amountMain?: number | undefined;
    responsibility: SubscriptionPayment["responsibility"];
    personId?: string | undefined;
    notes?: string | undefined;
  }) => string | null;
  /** Anula uma confirmação e remove os registos financeiros que criou. */
  removeSubscriptionPayment: (id: string) => string | null;
  // metas e jarros virtuais (devolvem mensagem de erro ou null)
  addGoal: (g: Omit<Goal, "id" | "createdAt" | "status">) => string | null;
  updateGoal: (id: string, g: Omit<Goal, "id" | "createdAt" | "status">) => string | null;
  setGoalStatus: (id: string, status: Goal["status"]) => void;
  /** Só apaga metas com jarro a zero e sem movimentos. */
  removeGoal: (id: string) => string | null;
  /** Depósito/levantamento no jarro virtual — NÃO altera saldos de contas. */
  addJarMovement: (j: Omit<JarMovement, "id" | "createdAt">) => string | null;
  removeJarMovement: (id: string) => string | null;
  saveGoalPlan: (goalId: string, entries: { month: string; amount: number }[]) => string | null;
  updateGoalReservation: (goalId: string, entryId: string, amount: number) => string | null;
  realizeGoalReservation: (goalId: string, entryId: string, actual: PlannedActual) => string | null;
  reverseGoalReservation: (goalId: string, entryId: string) => string | null;
  saveGoalWithInitial: (g: GoalInput, id?: string, initial?: { amount: number; date: string; accountId: string }) => string | null;
  /** Guarda taxas de referência em cache (settings.rates). */
  setRatesCache: (rates: Record<string, CachedRate>) => void;
}

// Keep one context instance across hot reloads, so Provider and consumers never get out of sync.
const g = globalThis as unknown as { __financeCtx?: import("react").Context<FinanceContextValue | null> };
const FinanceContext = (g.__financeCtx ??= createContext<FinanceContextValue | null>(null));

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<FinanceData>(() => emptyData());
  const [ready, setReady] = useState(false);
  const dataRef = useRef(data);

  useEffect(() => {
    const loaded = load();
    dataRef.current = loaded;
    setData(loaded);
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
    const next = fn(structuredClone(dataRef.current));
    dataRef.current = next;
    setData(next);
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

    const realizePlan = (month: string, itemId: string, kind: "income" | "expense", actual: PlannedActual): string | null => {
      const data = dataRef.current;
      const list = kind === "income" ? "incomes" : "expenses";
      const item = data.plans[month]?.[list].find((i) => i.id === itemId);
      if (!item) return "Item planeado não encontrado.";
      if (plannedMovement(data, item, kind)) return "Este item já foi realizado.";
      if (!Number.isFinite(actual.amount) || round2(actual.amount) <= 0) return "Indique um valor real maior que zero.";
      const parsed = new Date(`${actual.date}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(actual.date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== actual.date)
        return "Indique uma data real válida.";
      if (actual.date > todayISO()) return "A data real não pode ser futura.";
      if (!data.accounts.some((a) => a.id === actual.accountId && !a.archived)) return "Escolha uma conta ativa.";
      if (actual.categoryId && !data.categories.some((c) => c.id === actual.categoryId && !c.archived)) return "Escolha uma categoria válida.";
      const description = actual.description?.trim() ?? item.description;
      if (!description) return "Indique a descrição.";
      const expense = kind === "expense" ? item as PlannedExpense : undefined;
      const goalUse = actual.goalReservationUse ?? 0;
      if (!Number.isFinite(goalUse) || goalUse < 0 || goalUse > actual.amount) return "O valor da reserva a usar tem de estar entre zero e o valor pago.";
      if (goalUse > 0) {
        const goal = data.goals.find((g) => g.id === expense?.goalId);
        if (!goal) return "Escolha uma meta válida.";
        if (goal.currency !== mainCurrency(data)) return "A meta tem outra moeda. Não é feita conversão automática.";
        if (goalUse > goalPaymentFunding(data, goal.id, actual.accountId, actual.amount, goalUse, actual.date).available + 0.005) return "Reserva insuficiente nesta conta e data. Reduza o valor da reserva a usar.";
        const candidate = { ...data, jarMovements: [...data.jarMovements, { id: "validation", goalId: goal.id, direction: "withdraw" as const, amount: round2(goalUse), date: actual.date, accountId: actual.accountId, createdAt: "" }] };
        if (!validJarTimeline(candidate, goal.id, actual.accountId)) return "Esta reserva já foi utilizada por outro pagamento. Reveja o valor a usar.";
      }
      mutate((d) => {
        const current = d.plans[month]?.[list].find((i) => i.id === itemId);
        // Guard against multiple confirmations in the same render using the latest state.
        if (!current || plannedMovement(d, current, kind)) return d;
        const mov = addMovementInternal(d, {
          type: kind, description, amount: round2(actual.amount), date: actual.date,
          accountId: actual.accountId, categoryId: actual.categoryId,
          notes: actual.notes?.trim() || undefined, plannedItemId: current.id,
        });
        current.movementId = mov.id;
        if (expense?.goalId && goalUse > 0) d.jarMovements.push({ id: uid(), goalId: expense.goalId, direction: "withdraw", amount: round2(goalUse), date: actual.date, accountId: actual.accountId, expenseMovementId: mov.id, createdAt: new Date().toISOString() });
        return d;
      });
      return null;
    };

    const reversePlan = (month: string, itemId: string, kind: "income" | "expense"): string | null => {
      const data = dataRef.current;
      const list = kind === "income" ? "incomes" : "expenses";
      const item = data.plans[month]?.[list].find((i) => i.id === itemId);
      if (!item) return "Item planeado não encontrado.";
      const mov = plannedMovement(data, item, kind);
      if (mov && (mov.receivableId || data.subscriptionPayments.some((p) => p.movementId === mov.id) ||
        Object.values(data.plans).some((p) => [...p.incomes, ...p.expenses].some((i) => i.id !== itemId && i.movementId === mov.id))))
        return "Este movimento tem outras ligações. Utilize o pagamento no módulo correspondente.";
      mutate((d) => {
        const current = d.plans[month]?.[list].find((i) => i.id === itemId);
        if (!current) return d;
        const linked = plannedMovement(d, current, kind);
        if (linked && linked.id === mov?.id) {
          d.movements = d.movements.filter((m) => m.id !== linked.id);
          d.jarMovements = d.jarMovements.filter((j) => j.expenseMovementId !== linked.id);
        }
        current.movementId = undefined;
        return d;
      });
      return null;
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
          if (d.jarMovements.some((j) => j.expenseMovementId === id)) return d;
          d.movements = d.movements.map((m) => (m.id === id ? { ...m, ...patch } : m));
          return d;
        }),
      removeMovement: (id) =>
        mutate((d) => {
          const mov = d.movements.find((m) => m.id === id);
          d.movements = d.movements.filter((m) => m.id !== id);
          d.jarMovements = d.jarMovements.filter((j) => j.expenseMovementId !== id);
          // Apagar um empréstimo concedido remove também o registo A Receber.
          if (mov?.type === "loan" && mov.receivableId) {
            d.receivables = d.receivables.filter((r) => r.id !== mov.receivableId);
            d.movements = d.movements.filter((m) => m.receivableId !== mov.receivableId);
          }
          // Desligar de um item planeado.
          for (const plan of Object.values(d.plans)) {
            for (const item of [...plan.incomes, ...plan.expenses]) {
              if (item.movementId === id || item.id === mov?.plannedItemId) item.movementId = undefined;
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
        const funding = data.jarMovements.find((j) => j.expenseMovementId === id);
        if (funding) {
          if (next.amount < funding.amount) return "O pagamento não pode ser inferior à reserva utilizada. Anule a realização e confirme novamente.";
          const restored = structuredClone(data);
          restored.jarMovements = restored.jarMovements.filter((j) => j.id !== funding.id);
          if (!next.accountId || funding.amount > jarBalance(restored, funding.goalId, next.date + "~", next.accountId) + 0.005) return "A reserva utilizada não está disponível na nova conta ou data.";
        }
        mutate((d) => {
          d.movements = d.movements.map((m) => (m.id === id ? next : m));
          if (funding) d.jarMovements = d.jarMovements.map((j) => j.id === funding.id ? { ...j, date: next.date, accountId: next.accountId ?? j.accountId } : j);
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
          const item = plan.expenses.find((e) => e.id === id);
          const mov = item && plannedMovement(d, item, "expense");
          if (mov && d.jarMovements.some((j) => j.expenseMovementId === mov.id) && "goalId" in patch && patch.goalId !== item?.goalId) return d;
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
          const item = plan.incomes.find((i) => i.id === id);
          if (item && plannedMovement(d, item, "income")) return d;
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
          if (item && plannedMovement(d, item, "expense")) return d;
          plan.expenses = plan.expenses.filter((e) => e.id !== id);
          return d;
        }),
      markPlannedIncomeDone: (month, id, actual) => realizePlan(month, id, "income", actual),
      markPlannedExpenseDone: (month, id, actual) => realizePlan(month, id, "expense", actual),
      unmarkPlannedIncome: (month, id) => reversePlan(month, id, "income"),
      unmarkPlannedExpense: (month, id) => reversePlan(month, id, "expense"),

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

      setMainCurrency: (code) =>
        mutate((d) => {
          d.settings = { ...(d.settings ?? {}), mainCurrency: code };
          return d;
        }),

      addCard: (c) => {
        const err = checkCard(c, data);
        if (err) return err;
        mutate((d) => {
          d.creditCards.push({ ...c, id: uid(), createdAt: new Date().toISOString() });
          return d;
        });
        return null;
      },
      updateCard: (id, c) => {
        const err = checkCard(c, data);
        if (err) return err;
        const next = structuredClone(data);
        const idx = next.creditCards.findIndex((x) => x.id === id);
        if (idx < 0) return "Cartão não encontrado.";
        next.creditCards[idx] = { ...next.creditCards[idx]!, ...c };
        // Mudar o dia de fecho reatribui compras: nunca pode deixar faturas pagas acima do total.
        const v = validateCardData(next);
        if (v) return `${v} Reveja os dias de fecho antes de guardar.`;
        mutate((d) => {
          const i = d.creditCards.findIndex((x) => x.id === id);
          if (i >= 0) d.creditCards[i] = { ...d.creditCards[i]!, ...c };
          return d;
        });
        return null;
      },
      removeCard: (id) => {
        const used =
          data.cardPurchases.some((p) => p.cardId === id) ||
          data.cardPayments.some((p) => p.cardId === id);
        mutate((d) => {
          if (used) {
            const c = d.creditCards.find((x) => x.id === id);
            if (c) c.active = false;
          } else d.creditCards = d.creditCards.filter((x) => x.id !== id);
          return d;
        });
        return used ? "deactivated" : "removed";
      },

      saveCardPurchase: (p, { id, confirmPaid }) => {
        const card = data.creditCards.find((c) => c.id === p.cardId);
        if (!card) return { error: "Escolha um cartão." };
        if (!p.description.trim()) return { error: "Indique a descrição." };
        if (!(p.amount > 0)) return { error: "O valor tem de ser maior que zero." };
        if (!p.date) return { error: "Indique a data da compra." };
        const n = Math.floor(p.installments);
        if (!(n >= 1 && n <= 60)) return { error: "O número de prestações tem de estar entre 1 e 60." };
        const old = id ? data.cardPurchases.find((x) => x.id === id) : undefined;
        if (id && !old) return { error: "Compra não encontrada." };
        const candidate = { ...p, installments: n, amount: round2(p.amount), id: id ?? "novo" };
        const touched = new Set(paidStatementsTouched(data, card, candidate));
        if (old) {
          const oldCard = data.creditCards.find((c) => c.id === old.cardId);
          if (oldCard) for (const s of paidStatementsTouched(data, oldCard, old)) touched.add(s);
        }
        if (touched.size > 0 && !confirmPaid) return { error: null, needsConfirm: true };
        const next = structuredClone(data);
        if (old) next.cardPurchases = next.cardPurchases.map((x) => (x.id === id ? { ...x, ...candidate, id: x.id } : x));
        else next.cardPurchases.push({ ...candidate, id: "novo", createdAt: "" });
        const v = validateCardData(next);
        if (v) return { error: v };
        mutate((d) => {
          if (old) d.cardPurchases = d.cardPurchases.map((x) => (x.id === id ? { ...x, ...candidate, id: x.id } : x));
          else d.cardPurchases.push({ ...candidate, id: uid(), createdAt: new Date().toISOString() });
          return d;
        });
        return { error: null };
      },
      removeCardPurchase: (id, confirmPaid) => {
        const old = data.cardPurchases.find((x) => x.id === id);
        if (!old) return { error: "Compra não encontrada." };
        const card = data.creditCards.find((c) => c.id === old.cardId);
        if (card && paidStatementsTouched(data, card, old).length > 0 && !confirmPaid)
          return { error: null, needsConfirm: true };
        const next = structuredClone(data);
        next.cardPurchases = next.cardPurchases.filter((x) => x.id !== id);
        const v = validateCardData(next);
        if (v) return { error: `${v} Elimine ou ajuste primeiro o pagamento dessa fatura.` };
        mutate((d) => {
          d.cardPurchases = d.cardPurchases.filter((x) => x.id !== id);
          return d;
        });
        return { error: null };
      },
      saveCardPayment: (p, id) => {
        if (!data.creditCards.some((c) => c.id === p.cardId)) return "Cartão não encontrado.";
        if (!data.accounts.some((a) => a.id === p.accountId && !a.archived)) return "Escolha a conta de pagamento.";
        if (!(p.amount > 0)) return "O valor pago tem de ser maior que zero.";
        if (!p.date) return "Indique a data do pagamento.";
        const amount = round2(p.amount);
        const next = structuredClone(data);
        if (id) next.cardPayments = next.cardPayments.map((x) => (x.id === id ? { ...x, ...p, amount } : x));
        else next.cardPayments.push({ ...p, amount, id: "novo", createdAt: "" });
        const v = validateCardData(next);
        if (v) return "O valor pago excede o que falta pagar nesta fatura.";
        mutate((d) => {
          if (id) d.cardPayments = d.cardPayments.map((x) => (x.id === id ? { ...x, ...p, amount } : x));
          else d.cardPayments.push({ ...p, amount, id: uid(), createdAt: new Date().toISOString() });
          return d;
        });
        return null;
      },
      removeCardPayment: (id) =>
        mutate((d) => {
          d.cardPayments = d.cardPayments.filter((x) => x.id !== id);
          return d;
        }),

      // ------------------------------------------------ assinaturas ---------
      addSubscription: (s) => {
        const err = checkSubscription(s, data);
        if (err) return err;
        mutate((d) => {
          d.subscriptions.push({ ...s, status: "active", id: uid(), createdAt: new Date().toISOString() });
          return d;
        });
        return null;
      },
      updateSubscription: (id, s) => {
        const err = checkSubscription(s, data);
        if (err) return err;
        if (!data.subscriptions.some((x) => x.id === id)) return "Assinatura não encontrada.";
        mutate((d) => {
          d.subscriptions = d.subscriptions.map((x) => (x.id === id ? { ...x, ...s } : x));
          return d;
        });
        return null;
      },
      setSubscriptionStatus: (id, status) =>
        mutate((d) => {
          d.subscriptions = d.subscriptions.map((x) => (x.id === id ? { ...x, status } : x));
          return d;
        }),
      removeSubscription: (id) => {
        const used = data.subscriptionPayments.some((p) => p.subscriptionId === id);
        mutate((d) => {
          if (used) {
            d.subscriptions = d.subscriptions.map((x) =>
              x.id === id ? { ...x, status: "canceled" as const } : x,
            );
          } else {
            d.subscriptions = d.subscriptions.filter((x) => x.id !== id);
          }
          return d;
        });
        return used ? "canceled" : "removed";
      },
      confirmSubscriptionPayment: (args) => {
        const sub = data.subscriptions.find((s) => s.id === args.subscriptionId);
        if (!sub) return "Assinatura não encontrada.";
        if (!(args.amount > 0)) return "O valor pago tem de ser maior que zero.";
        if (!args.date) return "Indique a data do pagamento.";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(args.occurrenceDate)) return "Ocorrência inválida.";
        // Nunca confirmar duas vezes a mesma ocorrência.
        if (
          data.subscriptionPayments.some(
            (p) => p.subscriptionId === sub.id && p.occurrenceDate === args.occurrenceDate,
          )
        )
          return "Esta ocorrência já foi confirmada.";
        const isCard = sub.paymentMethod === "credit_card";
        if (!isCard && (!sub.accountId || !data.accounts.some((a) => a.id === sub.accountId)))
          return "A assinatura não tem uma conta de pagamento válida.";
        if (isCard && (!sub.cardId || !data.creditCards.some((c) => c.id === sub.cardId)))
          return "A assinatura não tem um cartão de crédito válido.";
        if (
          args.responsibility === "reimbursable" &&
          (!args.personId || !data.people.some((p) => p.id === args.personId))
        )
          return "Escolha a pessoa que lhe vai reembolsar.";
        const amount = round2(args.amount);
        const amountMain = args.amountMain && args.amountMain > 0 ? round2(args.amountMain) : undefined;
        const main = data.settings?.mainCurrency ?? "EUR";
        mutate((d) => {
          const label = `Assinatura — ${sub.name}`;
          let movementId: string | undefined;
          let cardPurchaseId: string | undefined;
          let receivableId: string | undefined;
          if (args.responsibility !== "other") {
            if (isCard) {
              const cp: CardPurchase = {
                id: uid(),
                cardId: sub.cardId as string,
                description: label,
                amount,
                currency: sub.currency,
                date: args.date,
                categoryId: sub.categoryId,
                installments: 1,
                notes: args.notes,
                createdAt: new Date().toISOString(),
              };
              d.cardPurchases.push(cp);
              cardPurchaseId = cp.id;
            } else {
              const mov = addMovementInternal(d, {
                type: "expense",
                description: label,
                // O movimento é sempre na moeda principal; o valor original fica no pagamento.
                amount: amountMain ?? (sub.currency === main ? amount : 0),
                date: args.date,
                categoryId: sub.categoryId,
                accountId: sub.accountId,
                notes: args.notes,
              });
              movementId = mov.id;
            }
          }
          if (args.responsibility === "reimbursable") {
            const person = d.people.find((p) => p.id === args.personId);
            const rec: Receivable = {
              id: uid(),
              person: person?.name ?? "",
              personId: args.personId,
              description: `Reembolso — ${sub.name}`,
              amount: amountMain ?? amount,
              date: args.date,
              accountId: sub.accountId ?? d.accounts[0]?.id ?? "",
              notes: args.notes,
              createdAt: new Date().toISOString(),
            };
            d.receivables.push(rec);
            receivableId = rec.id;
          }
          const payment: SubscriptionPayment = {
            id: uid(),
            subscriptionId: sub.id,
            occurrenceDate: args.occurrenceDate,
            date: args.date,
            amount,
            currency: sub.currency,
            amountMain,
            responsibility: args.responsibility,
            movementId,
            cardPurchaseId,
            receivableId,
            notes: args.notes,
            createdAt: new Date().toISOString(),
          };
          d.subscriptionPayments.push(payment);
          return d;
        });
        return null;
      },
      removeSubscriptionPayment: (id) => {
        const p = data.subscriptionPayments.find((x) => x.id === id);
        if (!p) return "Pagamento não encontrado.";
        mutate((d) => {
          if (p.movementId) d.movements = d.movements.filter((m) => m.id !== p.movementId);
          if (p.cardPurchaseId)
            d.cardPurchases = d.cardPurchases.filter((c) => c.id !== p.cardPurchaseId);
          if (p.receivableId) {
            // Só remove o A Receber se ainda não tiver devoluções registadas.
            const hasRepayments = d.movements.some(
              (m) => m.type === "repayment" && m.receivableId === p.receivableId,
            );
            if (!hasRepayments) d.receivables = d.receivables.filter((r) => r.id !== p.receivableId);
          }
          d.subscriptionPayments = d.subscriptionPayments.filter((x) => x.id !== id);
          return d;
        });
        return null;
      },

      // ------------------------------------------------------ metas ---------
      addGoal: (g) => {
        const err = checkGoal(g, data);
        if (err) return err;
        mutate((d) => {
          d.goals.push({ ...g, status: "active", id: uid(), createdAt: new Date().toISOString() });
          return d;
        });
        return null;
      },
      updateGoal: (id, g) => {
        const err = checkGoal(g, data);
        if (err) return err;
        if (!data.goals.some((x) => x.id === id)) return "Meta não encontrada.";
        // Editar o objetivo nunca altera o que já está guardado no jarro.
        mutate((d) => {
          d.goals = d.goals.map((x) => (x.id === id ? { ...x, ...g } : x));
          return d;
        });
        return null;
      },
      setGoalStatus: (id, status) =>
        mutate((d) => {
          d.goals = d.goals.map((x) => (x.id === id ? { ...x, status } : x));
          return d;
        }),
      removeGoal: (id) => {
        const goal = data.goals.find((g) => g.id === id);
        if (!goal) return "Meta não encontrada.";
        if ((goal.reservations ?? []).length || Object.values(data.plans).some((p) => p.expenses.some((e) => e.goalId === id))) return "Esta meta tem planos ligados. Mantenha o histórico.";
        if (data.jarMovements.some((j) => j.goalId === id))
          return "Esta meta já tem movimentos no jarro. Levante o saldo e mantenha o histórico.";
        if (Math.abs(jarBalance(data, id)) > 0.005) return "O jarro ainda tem dinheiro reservado.";
        mutate((d) => {
          d.goals = d.goals.filter((x) => x.id !== id);
          return d;
        });
        return null;
      },
      addJarMovement: (j) => {
        const goal = data.goals.find((g) => g.id === j.goalId);
        if (!goal) return "Meta não encontrada.";
        if (!(j.amount > 0)) return "O valor tem de ser maior que zero.";
        if (!j.date) return "Indique a data.";
        if (!data.accounts.some((a) => a.id === j.accountId && !a.archived))
          return "Escolha a conta onde o dinheiro está.";
        const amount = round2(j.amount);
        if (j.direction === "withdraw" && amount > jarBalance(data, j.goalId) + 0.005)
          return "Não pode levantar mais do que o que está reservado neste jarro.";
        mutate((d) => {
          d.jarMovements.push({ ...j, amount, id: uid(), createdAt: new Date().toISOString() });
          return d;
        });
        return null;
      },
      saveGoalWithInitial: (g, id, initial) => {
        const current = dataRef.current;
        const error = checkGoal(g, current);
        if (error) return error;
        if (id && !current.goals.some((x) => x.id === id)) return "Meta não encontrada.";
        if (id && current.goals.find((x) => x.id === id)?.currency !== g.currency && (current.jarMovements.some((j) => j.goalId === id) || (current.goals.find((x) => x.id === id)?.reservations?.length ?? 0) > 0)) return "Uma meta com reservas mantém a moeda original.";
        if (initial && (!Number.isFinite(initial.amount) || initial.amount < 0)) return "Indique um valor reservado válido.";
        if (initial && initial.amount > 0) {
          if (id) return "O saldo existente edita-se pelos movimentos do jarro.";
          const account = current.accounts.find((a) => a.id === initial.accountId && !a.archived && a.type !== "restricted");
          if (!account || !validActualDate(initial.date)) return "Escolha a conta e uma data real válida para a reserva existente.";
          if (g.currency !== mainCurrency(current)) return "A reserva existente exige a moeda principal; não é feita conversão automática.";
          const free = accountUnreservedAt(current, account.id, initial.date);
          if (initial.amount > free + 0.005) return "O valor reservado excede o dinheiro livre nesta conta.";
        }
        mutate((d) => {
          if (id) d.goals = d.goals.map((x) => x.id === id ? { ...x, ...g } : x);
          else {
            const goalId = uid();
            d.goals.push({ ...g, id: goalId, status: "active", reservations: [], createdAt: new Date().toISOString() });
            if (initial && initial.amount > 0) d.jarMovements.push({ id: uid(), goalId, direction: "deposit", amount: round2(initial.amount), date: initial.date, accountId: initial.accountId, createdAt: new Date().toISOString() });
          }
          return d;
        });
        return null;
      },
      saveGoalPlan: (goalId, entries) => {
        const goal = dataRef.current.goals.find((g) => g.id === goalId);
        if (!goal) return "Meta não encontrada.";
        if (goal.currency !== mainCurrency(dataRef.current)) return "O plano de reservas exige a moeda principal; não é feita conversão automática.";
        const seen = new Set<string>();
        for (const e of entries) {
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(e.month) || !Number.isFinite(e.amount) || e.amount < 0 || seen.has(e.month)) return "Reveja os meses e valores do plano.";
          seen.add(e.month);
          const old = goal.reservations?.find((r) => r.month === e.month);
          if (old && reservationActual(dataRef.current, old) && round2(e.amount) !== old.amount) return "Uma reserva efetivada mantém o valor planeado original.";
        }
        mutate((d) => {
          const g = d.goals.find((g) => g.id === goalId);
          if (!g) return d;
          const old = g.reservations ?? [];
          g.reservations = [...old.filter((r) => !seen.has(r.month)), ...entries.filter((e) => e.amount > 0 || old.some((r) => r.month === e.month)).map((e) => ({ ...old.find((r) => r.month === e.month), id: old.find((r) => r.month === e.month)?.id ?? uid(), month: e.month, amount: round2(e.amount) }))];
          return d;
        });
        return null;
      },
      updateGoalReservation: (goalId, entryId, amount) => {
        const goal = dataRef.current.goals.find((g) => g.id === goalId);
        const entry = goal?.reservations?.find((r) => r.id === entryId);
        if (!entry) return "Reserva planeada não encontrada.";
        if (reservationActual(dataRef.current, entry)) return "O valor planeado de uma reserva efetivada permanece no histórico.";
        if (!Number.isFinite(amount) || amount < 0) return "Indique um valor válido.";
        mutate((d) => {
          const r = d.goals.find((g) => g.id === goalId)?.reservations?.find((r) => r.id === entryId);
          if (r) r.amount = round2(amount);
          return d;
        });
        return null;
      },
      realizeGoalReservation: (goalId, entryId, actual) => {
        const current = dataRef.current;
        const goal = current.goals.find((g) => g.id === goalId);
        const entry = goal?.reservations?.find((r) => r.id === entryId);
        if (!goal || !entry) return "Reserva planeada não encontrada.";
        if (reservationActual(current, entry)) return "Esta reserva já foi efetivada.";
        if (goal.currency !== mainCurrency(current)) return "A meta tem outra moeda; não é feita conversão automática.";
        if (!validActualDate(actual.date) || !Number.isFinite(actual.amount) || actual.amount <= 0) return "Indique um valor positivo e uma data real válida.";
        const account = current.accounts.find((a) => a.id === actual.accountId && !a.archived && a.type !== "restricted");
        if (!account) return "Escolha uma conta acessível ativa.";
        if (round2(actual.amount) <= 0) return "Indique um valor de pelo menos 0,01 €.";
        if (actual.amount > accountUnreservedAt(current, account.id, actual.date) + 0.005) return "O valor excede o dinheiro não reservado nesta conta.";
        mutate((d) => {
          const r = d.goals.find((g) => g.id === goalId)?.reservations?.find((r) => r.id === entryId);
          if (!r || reservationActual(d, r)) return d;
          const id = uid();
          d.jarMovements.push({ id, goalId, direction: "deposit", amount: round2(actual.amount), date: actual.date, accountId: actual.accountId, reservationId: entryId, createdAt: new Date().toISOString() });
          r.jarMovementId = id;
          return d;
        });
        return null;
      },
      reverseGoalReservation: (goalId, entryId) => {
        const current = dataRef.current;
        const entry = current.goals.find((g) => g.id === goalId)?.reservations?.find((r) => r.id === entryId);
        if (!entry) return "Reserva planeada não encontrada.";
        const actual = reservationActual(current, entry);
        if (!actual) return "Esta reserva não está efetivada.";
        const error = jarRemovalError(current, actual.id);
        if (error) return error;
        mutate((d) => {
          d.jarMovements = d.jarMovements.filter((j) => j.id !== actual.id);
          const r = d.goals.find((g) => g.id === goalId)?.reservations?.find((r) => r.id === entryId);
          if (r) r.jarMovementId = undefined;
          return d;
        });
        return null;
      },
      removeJarMovement: (id) => {
        const current = dataRef.current;
        const error = jarRemovalError(current, id);
        if (error) return error;
        mutate((d) => {
          d.jarMovements = d.jarMovements.filter((j) => j.id !== id);
          for (const g of d.goals) for (const r of g.reservations ?? []) if (r.jarMovementId === id) r.jarMovementId = undefined;
          return d;
        });
        return null;
      },

      setRatesCache: (rates) =>
        mutate((d) => {
          d.settings = { ...(d.settings ?? {}), rates: { ...(d.settings?.rates ?? {}), ...rates } };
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

  // Atualiza taxas de referência quando em cache há mais de 12h (silencioso).
  useEffect(() => {
    if (!ready) return;
    const main = data.settings?.mainCurrency ?? "EUR";
    const rates = data.settings?.rates ?? {};
    const targets = [
      ...new Set(
        (data.subscriptions ?? [])
          .filter((s) => s.status === "active" && s.currency !== main && !s.manualRate)
          .map((s) => s.currency),
      ),
    ];
    const stale = targets.filter((t) => rateIsStale(rates[rateKey(main, t)]));
    if (stale.length === 0) return;
    let cancelled = false;
    void fetchReferenceRates(main, stale).then((result) => {
      if (!cancelled && result && Object.keys(result).length > 0) {
        mutate((prev) => ({
          ...prev,
          settings: {
            ...(prev.settings ?? {}),
            rates: { ...(prev.settings?.rates ?? {}), ...result },
          },
        }));
      }
    });
    return () => {
      cancelled = true;
    };
    // Só corre quando o conjunto de moedas necessárias muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data.settings?.mainCurrency, (data.subscriptions ?? []).map((s) => s.currency).join(",")]);

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error("useFinance precisa de estar dentro de FinanceProvider");
  return ctx;
}
