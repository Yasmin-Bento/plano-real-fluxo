/**
 * MOTOR FINANCEIRO — única fonte de verdade para todos os cálculos.
 * Nenhum componente de UI deve recriar estas fórmulas.
 */
import { round2 } from "./format";
import type {
  Account,
  FinanceData,
  MonthPlan,
  Movement,
  MovementType,
  Person,
  Receivable,
} from "./types";
import { emptyPlan } from "./types";

/* ---------------------------------------------------------------- meses --- */

export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function addMonths(monthKey: string, delta: number): string {
  const parts = monthKey.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));

  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthFirstDay(monthKey: string): string {
  return `${monthKey}-01`;
}

export function compareMonths(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/* -------------------------------------------------------------- contas ---- */

/** Contas cujo saldo é dinheiro acessível (não restrito). */
export function isLiquid(account: Account): boolean {
  return account.type !== "restricted";
}

/** Efeito de um movimento no saldo de uma conta concreta. */
export function movementDelta(m: Movement, accountId: string): number {
  switch (m.type) {
    case "income":
      return m.accountId === accountId ? m.amount : 0;
    case "expense":
      return m.accountId === accountId ? -m.amount : 0;
    // Empréstimo concedido: o dinheiro sai da conta (não é despesa).
    case "loan":
      return m.accountId === accountId ? -m.amount : 0;
    // Devolução: o dinheiro volta à conta (não é receita).
    case "repayment":
      return m.accountId === accountId ? m.amount : 0;
    // Transferência interna: soma zero entre contas do próprio utilizador.
    case "transfer":
      return (
        (m.toAccountId === accountId ? m.amount : 0) +
        (m.fromAccountId === accountId ? -m.amount : 0)
      );
    default:
      return 0;
  }
}

/** Saldo de uma conta. `before` (ISO) = considerar apenas movimentos anteriores. */
export function accountBalance(
  account: Account,
  movements: Movement[],
  before?: string,
  cardPayments: CardPayment[] = [],
): number {
  let total = account.initialBalance;
  for (const m of movements) {
    if (before && m.date >= before) continue;
    total += movementDelta(m, account.id);
  }
  // Pagamento de fatura: sai dinheiro da conta (liquidação de dívida, não consumo).
  for (const p of cardPayments) {
    if (before && p.date >= before) continue;
    if (p.accountId === account.id) total -= p.amount;
  }
  return round2(total);
}

export function activeAccounts(data: FinanceData): Account[] {
  return data.accounts.filter((a) => !a.archived);
}

export interface AccountWithBalance extends Account {
  balance: number;
}

export function accountsWithBalances(data: FinanceData): AccountWithBalance[] {
  return activeAccounts(data).map((a) => ({
    ...a,
    balance: accountBalance(a, data.movements, undefined, data.cardPayments ?? []),
  }));
}

/* ------------------------------------------------- dinheiro agora --------- */

export interface MoneyNow {
  total: number;
  inBanks: number;
  inPockets: number;
  inCash: number;
  restricted: number;
}

/** Dinheiro acessível. `before` permite reconstruir uma data passada. */
export function moneyNow(data: FinanceData, before?: string): MoneyNow {
  let inBanks = 0;
  let inPockets = 0;
  let inCash = 0;
  let restricted = 0;
  for (const a of activeAccounts(data)) {
    const b = accountBalance(a, data.movements, before, data.cardPayments ?? []);
    if (a.type === "bank") inBanks += b;
    else if (a.type === "pocket") inPockets += b;
    else if (a.type === "cash") inCash += b;
    else restricted += b;
  }
  return {
    inBanks: round2(inBanks),
    inPockets: round2(inPockets),
    inCash: round2(inCash),
    restricted: round2(restricted),
    total: round2(inBanks + inPockets + inCash),
  };
}

/* ---------------------------------------------------- a receber ----------- */

export type ReceivableStatus = "pendente" | "parcial" | "pago" | "atraso";

export const RECEIVABLE_STATUS_LABELS: Record<ReceivableStatus, string> = {
  pendente: "Pendente",
  parcial: "Parcialmente pago",
  pago: "Pago",
  atraso: "Em atraso",
};

export interface ReceivableView extends Receivable {
  repaid: number;
  remaining: number;
  status: ReceivableStatus;
  repayments: Movement[];
}

export function receivableViews(data: FinanceData, today: string): ReceivableView[] {
  return data.receivables.map((r) => {
    const repayments = data.movements.filter(
      (m) => m.type === "repayment" && m.receivableId === r.id,
    );
    const repaid = round2(repayments.reduce((s, m) => s + m.amount, 0));
    const remaining = round2(r.amount - repaid);
    let status: ReceivableStatus;
    if (remaining <= 0.005) status = "pago";
    else if (r.dueDate && r.dueDate < today) status = "atraso";
    else if (repaid > 0.005) status = "parcial";
    else status = "pendente";
    const profile = r.personId ? data.people.find((p) => p.id === r.personId) : undefined;
    return { ...r, person: profile?.name ?? r.person, repaid, remaining, status, repayments };
  });
}

/** Total ainda em dívida por outras pessoas. Nunca entra em Dinheiro Agora. */
export function totalReceivable(data: FinanceData, today: string): number {
  return round2(
    receivableViews(data, today).reduce((s, r) => s + Math.max(0, r.remaining), 0),
  );
}

/* --------------------------------------------- fluxo real do mês ---------- */

export interface MonthFlow {
  month: string;
  openingBalance: number;
  income: number;
  expenses: number;
  balance: number;
  loansNet: number;
  other: number;
  closingBalance: number;
}

/**
 * Fluxo REAL do mês sobre o dinheiro acessível.
 * - Transferências internas não contam como entradas nem saídas.
 * - Empréstimos/devoluções aparecem numa linha própria (liquidez, não consumo).
 */
export function monthFlow(data: FinanceData, month: string): MonthFlow {
  const start = monthFirstDay(month);
  const end = monthFirstDay(addMonths(month, 1));
  const inMonth = data.movements.filter((m) => m.date >= start && m.date < end);

  const income = round2(
    inMonth.filter((m) => m.type === "income").reduce((s, m) => s + m.amount, 0),
  );
  const expenses = round2(
    inMonth.filter((m) => m.type === "expense").reduce((s, m) => s + m.amount, 0),
  );
  const loansNet = round2(
    inMonth.reduce(
      (s, m) =>
        s + (m.type === "repayment" ? m.amount : 0) - (m.type === "loan" ? m.amount : 0),
      0,
    ),
  );

  const openingBalance = moneyNow(data, start).total;
  const closingBalance = moneyNow(data, end).total;
  const other = round2(closingBalance - (openingBalance + income - expenses + loansNet));

  return {
    month,
    openingBalance,
    income,
    expenses,
    balance: round2(income - expenses),
    loansNet,
    other,
    closingBalance,
  };
}

/* ------------------------------------------------------ planeamento ------- */

export function getPlan(data: FinanceData, month: string): MonthPlan {
  return data.plans[month] ?? emptyPlan(month);
}

export interface PlanSummary {
  month: string;
  openingPosition: number;
  expectedIncome: number;
  plannedCommitments: number;
  /** Compromissos planeados que ainda não aconteceram. */
  pendingCommitments: number;
  reserved: number;
  personalBudget: number;
  expectedEndingPosition: number;
  /** Dinheiro acessível menos reservado menos compromissos pendentes. */
  freeToSpend: number;
}

/**
 * Posição inicial prevista:
 * - mês atual ou passado -> realidade (saldo acessível no início do mês);
 * - mês futuro -> posição final prevista do mês anterior.
 */
export function expectedOpeningPosition(
  data: FinanceData,
  month: string,
  currentMonth: string,
  depth = 0,
): number {
  if (compareMonths(month, currentMonth) <= 0 || depth > 24) {
    return moneyNow(data, monthFirstDay(month)).total;
  }
  const prev = addMonths(month, -1);
  return planSummary(data, prev, currentMonth, depth + 1).expectedEndingPosition;
}

export function planSummary(
  data: FinanceData,
  month: string,
  currentMonth: string,
  depth = 0,
): PlanSummary {
  const plan = getPlan(data, month);
  const expectedIncome = round2(plan.incomes.reduce((s, i) => s + i.amount, 0));
  const plannedCommitments = round2(plan.expenses.reduce((s, e) => s + e.amount, 0));
  const pendingCommitments = round2(
    plan.expenses.filter((e) => !e.movementId).reduce((s, e) => s + e.amount, 0),
  );
  const openingPosition = expectedOpeningPosition(data, month, currentMonth, depth);
  const reserved = round2(plan.reserved);
  const personalBudget = round2(plan.personalBudget);
  const expectedEndingPosition = round2(
    openingPosition + expectedIncome - plannedCommitments - personalBudget,
  );
  const accessible = moneyNow(data).total;
  const freeToSpend = round2(accessible - reserved - pendingCommitments);

  return {
    month,
    openingPosition,
    expectedIncome,
    plannedCommitments,
    pendingCommitments,
    reserved,
    personalBudget,
    expectedEndingPosition,
    freeToSpend,
  };
}

/* ------------------------------------------------- previsto vs real ------- */

export interface PlanVsActual {
  plannedIncome: number;
  actualIncome: number;
  plannedExpenses: number;
  actualExpenses: number;
  plannedBalance: number;
  actualBalance: number;
}

export function planVsActual(data: FinanceData, month: string): PlanVsActual {
  const plan = getPlan(data, month);
  const flow = monthFlow(data, month);
  const plannedIncome = round2(plan.incomes.reduce((s, i) => s + i.amount, 0));
  const plannedExpenses = round2(plan.expenses.reduce((s, e) => s + e.amount, 0));
  return {
    plannedIncome,
    plannedExpenses,
    plannedBalance: round2(plannedIncome - plannedExpenses),
    actualIncome: flow.income,
    actualExpenses: flow.expenses,
    actualBalance: flow.balance,
  };
}

/* ------------------------------------------------------- posição ---------- */

export function financialPosition(data: FinanceData, today: string): number {
  return round2(moneyNow(data).total + totalReceivable(data, today));
}

/* ------------------------------------------------------- pessoas ---------- */

/** Normaliza nomes para evitar perfis duplicados ("  pai " == "Pai"). */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-PT");
}

export interface PersonView extends Person {
  lent: number;
  repaid: number;
  outstanding: number;
  loans: ReceivableView[];
  hasPending: boolean;
}

export function personViews(data: FinanceData, today: string): PersonView[] {
  const views = receivableViews(data, today);
  return data.people
    .map((p) => {
      const loans = views.filter((r) => r.personId === p.id);
      const lent = round2(loans.reduce((s, r) => s + r.amount, 0));
      const repaid = round2(loans.reduce((s, r) => s + r.repaid, 0));
      const outstanding = round2(loans.reduce((s, r) => s + Math.max(0, r.remaining), 0));
      return { ...p, loans, lent, repaid, outstanding, hasPending: outstanding > 0.005 };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-PT"));
}

/* ---------------------------------------------- filtros de movimentos ----- */

export interface MovementFilter {
  from?: string | undefined;
  to?: string | undefined;
  categoryId?: string | undefined;
  accountId?: string | undefined;
  type?: MovementType | undefined;
  min?: number | undefined;
  max?: number | undefined;
  text?: string | undefined;
}

export type PeriodPreset = "this" | "prev" | "last3" | "all" | "custom";

/** Intervalo (inclusivo, ISO) para um período pré-definido. */
export function periodRange(
  preset: PeriodPreset,
  today: string,
): { from?: string | undefined; to?: string | undefined } {
  const m = monthOf(today);
  const lastDay = (mk: string) => {
    const next = new Date(`${addMonths(mk, 1)}-01T00:00:00Z`);
    next.setUTCDate(0);
    return next.toISOString().slice(0, 10);
  };
  if (preset === "this") return { from: monthFirstDay(m), to: lastDay(m) };
  if (preset === "prev") {
    const p = addMonths(m, -1);
    return { from: monthFirstDay(p), to: lastDay(p) };
  }
  if (preset === "last3") return { from: monthFirstDay(addMonths(m, -2)), to: lastDay(m) };
  return {};
}

export function filterMovements(data: FinanceData, f: MovementFilter): Movement[] {
  const text = f.text?.trim().toLocaleLowerCase("pt-PT");
  return data.movements
    .filter((m) => {
      if (f.from && m.date < f.from) return false;
      if (f.to && m.date > f.to) return false;
      if (f.type && m.type !== f.type) return false;
      if (f.categoryId && m.categoryId !== f.categoryId) return false;
      if (
        f.accountId &&
        m.accountId !== f.accountId &&
        m.fromAccountId !== f.accountId &&
        m.toAccountId !== f.accountId
      )
        return false;
      if (f.min !== undefined && m.amount < f.min) return false;
      if (f.max !== undefined && m.amount > f.max) return false;
      if (text) {
        const hay = `${m.description} ${m.notes ?? ""}`.toLocaleLowerCase("pt-PT");
        if (!hay.includes(text)) return false;
      }
      return true;
    })
    .sort((a, b) =>
      a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date),
    );
}

export interface MovementTotals {
  count: number;
  income: number;
  expenses: number;
  net: number;
  /** Empréstimos concedidos (não são despesa). */
  loansOut: number;
  /** Devoluções recebidas (não são receita). */
  repaymentsIn: number;
  transfers: number;
}

/** Mesmas regras do Dashboard: só receitas/despesas contam como entradas/saídas. */
export function movementTotals(movs: Movement[]): MovementTotals {
  const sum = (t: MovementType) =>
    round2(movs.filter((m) => m.type === t).reduce((s, m) => s + m.amount, 0));
  const income = sum("income");
  const expenses = sum("expense");
  return {
    count: movs.length,
    income,
    expenses,
    net: round2(income - expenses),
    loansOut: sum("loan"),
    repaymentsIn: sum("repayment"),
    transfers: sum("transfer"),
  };
}

export function spendingByCategory(
  data: FinanceData,
  movs: Movement[],
): { categoryId: string | undefined; name: string; total: number }[] {
  const map = new Map<string, number>();
  for (const m of movs) {
    if (m.type !== "expense") continue;
    const k = m.categoryId ?? "";
    map.set(k, (map.get(k) ?? 0) + m.amount);
  }
  return [...map.entries()]
    .map(([k, total]) => ({
      categoryId: k || undefined,
      name: data.categories.find((c) => c.id === k)?.name ?? "Sem categoria",
      total: round2(total),
    }))
    .sort((a, b) => b.total - a.total);
}

/* ---------------------------------------------- filtros de empréstimos ---- */

export interface LoanFilter {
  personIds?: string[] | undefined;
  scope?: "pending" | "done" | "all" | undefined;
  status?: ReceivableStatus | undefined;
  from?: string | undefined;
  to?: string | undefined;
  text?: string | undefined;
}

export function filterLoans(views: ReceivableView[], f: LoanFilter): ReceivableView[] {
  const text = f.text?.trim().toLocaleLowerCase("pt-PT");
  return views
    .filter((r) => {
      if (f.personIds && f.personIds.length > 0 && !f.personIds.includes(r.personId ?? ""))
        return false;
      if (f.scope === "pending" && r.status === "pago") return false;
      if (f.scope === "done" && r.status !== "pago") return false;
      if (f.status && r.status !== f.status) return false;
      if (f.from && r.date < f.from) return false;
      if (f.to && r.date > f.to) return false;
      if (text) {
        const hay = `${r.description} ${r.notes ?? ""}`.toLocaleLowerCase("pt-PT");
        if (!hay.includes(text)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function loanTotals(loans: ReceivableView[]) {
  return {
    count: loans.length,
    lent: round2(loans.reduce((s, r) => s + r.amount, 0)),
    repaid: round2(loans.reduce((s, r) => s + r.repaid, 0)),
    outstanding: round2(loans.reduce((s, r) => s + Math.max(0, r.remaining), 0)),
  };
}
