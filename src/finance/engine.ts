/**
 * MOTOR FINANCEIRO — única fonte de verdade para todos os cálculos.
 * Nenhum componente de UI deve recriar estas fórmulas.
 */
import { round2 } from "./format";
import type { Account, FinanceData, MonthPlan, Movement, Receivable } from "./types";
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
): number {
  let total = account.initialBalance;
  for (const m of movements) {
    if (before && m.date >= before) continue;
    total += movementDelta(m, account.id);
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
    balance: accountBalance(a, data.movements),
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
    const b = accountBalance(a, data.movements, before);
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
    return { ...r, repaid, remaining, status, repayments };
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
