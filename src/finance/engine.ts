/**
 * MOTOR FINANCEIRO — única fonte de verdade para todos os cálculos.
 * Nenhum componente de UI deve recriar estas fórmulas.
 */
import { round2 } from "./format";
import type {
  Account,
  CardPayment,
  CardPurchase,
  CreditCard,
  FinanceData,
  Goal,
  GoalReservation,
  PlannedExpense,
  MonthPlan,
  Movement,
  MovementType,
  Person,
  Receivable,
  Subscription,
  SubscriptionPayment,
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
  /** Pagamentos de faturas de cartão (saída de caixa, não consumo). */
  cardPaid: number;
  /** Compras no cartão neste mês (consumo; ainda não saiu da conta). */
  cardSpending: number;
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

  const liquidIds = new Set(activeAccounts(data).filter(isLiquid).map((a) => a.id));
  const cardPaid = round2(
    (data.cardPayments ?? [])
      .filter((p) => p.date >= start && p.date < end && liquidIds.has(p.accountId))
      .reduce((s, p) => s + p.amount, 0),
  );
  const cardSpending = round2(
    (data.cardPurchases ?? [])
      .filter((p) => p.date >= start && p.date < end)
      .reduce((s, p) => s + p.amount, 0),
  );

  const openingBalance = moneyNow(data, start).total;
  const closingBalance = moneyNow(data, end).total;
  const other = round2(
    closingBalance - (openingBalance + income - expenses + loansNet - cardPaid),
  );

  return {
    month,
    openingBalance,
    income,
    expenses,
    balance: round2(income - expenses),
    loansNet,
    cardPaid,
    cardSpending,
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
  realizedIncome: number;
  realizedPayments: number;
  actualCash: number;
  projectedFreeToSpend: number;
  expectedIncome: number;
  plannedCommitments: number;
  /** Compromissos planeados que ainda não aconteceram. */
  pendingCommitments: number;
  /** Parte dos compromissos que vem de faturas de cartão (uma por fatura). */
  cardStatementsDue: number;
  /** Previsão de assinaturas do mês (ocorrências ainda não confirmadas), na moeda principal. */
  subscriptionForecast: number;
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
  const today = currentMonth.length > 7 ? currentMonth : monthFirstDay(currentMonth);
  return monthCashView(data, month, today, depth).carriedIn;
}

export function planSummary(
  data: FinanceData,
  month: string,
  currentMonth: string,
  depth = 0,
): PlanSummary {
  const plan = getPlan(data, month);
  const today = currentMonth.length > 7 ? currentMonth : monthFirstDay(currentMonth);
  const view = monthCashView(data, month, today, depth);
  const historical = month < monthOf(today);
  const cardDue = statementsDueInMonth(data, month);
  const allocation = monthGoalAllocation(data, month, today);
  const reserved = round2(plan.reserved + allocation.actualReserved);
  const spending = freeToSpendBreakdown(data, today, month);
  const actualCash = spending.accessible;
  return {
    month,
    openingPosition: view.carriedIn,
    realizedIncome: view.cashIn,
    realizedPayments: view.cashOut,
    actualCash,
    expectedIncome: view.futureIn,
    plannedCommitments: view.futureOut,
    pendingCommitments: view.futureOut,
    cardStatementsDue: round2(cardDue.reduce((s, st) => s + st.total - st.payments.filter((p) => p.date < monthFirstDay(month)).reduce((sum, p) => sum + p.amount, 0), 0)),
    subscriptionForecast: historical ? 0 : subscriptionForecastForMonth(data, month),
    reserved,
    personalBudget: round2(plan.personalBudget),
    expectedEndingPosition: view.projectedEnd,
    freeToSpend: spending.availableNow,
    projectedFreeToSpend: spending.availableForecast,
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
  // Jarros/cofrinhos já fazem parte do Dinheiro agora — nunca somados duas vezes.
  return round2(moneyNow(data).total + totalReceivable(data, today) - totalCardDebt(data));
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

/* ------------------------------------------------ cartões de crédito ------ */
/*
 * REGRAS DE FATURA (documentadas):
 * - Dia de fecho/vencimento > dias do mês -> usa o último dia do mês (ex.: 31 -> 28/29 em fevereiro).
 * - Compra com dia <= dia de fecho do seu mês entra na fatura que fecha nesse mês;
 *   compra depois do fecho entra na fatura do mês seguinte.
 * - Vencimento = primeira ocorrência do dia de vencimento DEPOIS da data de fecho
 *   (mesmo mês se dueDay > closingDay, senão mês seguinte).
 * - Prestações: a prestação i (0..n-1) vai para a fatura (mês da 1.ª + i).
 *   Cálculo em cêntimos; o resto do arredondamento vai para a 1.ª prestação.
 * - Identidade da fatura: `${cardId}:${YYYY-MM}` (mês de fecho). Faturas são sempre derivadas.
 */

const toCents = (n: number) => Math.round(n * 100);
const fromCents = (c: number) => c / 100;

function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y as number, m as number, 0).getDate();
}

export function clampedDate(monthKey: string, day: number): string {
  const d = Math.min(Math.max(1, Math.floor(day)), daysInMonth(monthKey));
  return `${monthKey}-${String(d).padStart(2, "0")}`;
}

export function statementMonthFor(card: Pick<CreditCard, "closingDay">, date: string): string {
  const month = monthOf(date);
  return date <= clampedDate(month, card.closingDay) ? month : addMonths(month, 1);
}

export function statementDates(
  card: Pick<CreditCard, "closingDay" | "dueDay">,
  month: string,
): { closingDate: string; dueDate: string } {
  const closingDate = clampedDate(month, card.closingDay);
  const sameMonthDue = clampedDate(month, card.dueDay);
  const dueDate = sameMonthDue > closingDate ? sameMonthDue : clampedDate(addMonths(month, 1), card.dueDay);
  return { closingDate, dueDate };
}

export interface InstallmentShare {
  purchaseId: string;
  index: number;
  count: number;
  statementMonth: string;
  amount: number;
}

export function installmentSchedule(
  card: Pick<CreditCard, "closingDay">,
  p: Pick<CardPurchase, "id" | "amount" | "date" | "installments">,
): InstallmentShare[] {
  const n = Math.max(1, Math.floor(p.installments || 1));
  const total = toCents(p.amount);
  const base = Math.floor(total / n);
  const rest = total - base * n;
  const first = statementMonthFor(card, p.date);
  return Array.from({ length: n }, (_, i) => ({
    purchaseId: p.id,
    index: i + 1,
    count: n,
    statementMonth: addMonths(first, i),
    amount: fromCents(base + (i === 0 ? rest : 0)),
  }));
}

export const statementId = (cardId: string, month: string) => `${cardId}:${month}`;

export type StatementStatus = "aberta" | "fechada" | "parcial" | "paga" | "atraso";
export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  aberta: "Aberta",
  fechada: "Fechada",
  parcial: "Parcialmente paga",
  paga: "Paga",
  atraso: "Em atraso",
};

export interface Statement {
  id: string;
  cardId: string;
  month: string;
  closingDate: string;
  dueDate: string;
  total: number;
  paid: number;
  remaining: number;
  status: StatementStatus;
  items: (InstallmentShare & { purchase: CardPurchase })[];
  payments: CardPayment[];
}

export function cardStatements(data: FinanceData, card: CreditCard, today: string): Statement[] {
  const byMonth = new Map<string, { cents: number; items: Statement["items"] }>();
  for (const p of data.cardPurchases ?? []) {
    if (p.cardId !== card.id) continue;
    for (const share of installmentSchedule(card, p)) {
      const e = byMonth.get(share.statementMonth) ?? { cents: 0, items: [] };
      e.cents += toCents(share.amount);
      e.items.push({ ...share, purchase: p });
      byMonth.set(share.statementMonth, e);
    }
  }
  const payments = (data.cardPayments ?? []).filter((p) => p.cardId === card.id);
  // Pagamentos de faturas sem compras continuam visíveis (nunca escondidos).
  for (const pay of payments) {
    const month = pay.statementId.split(":").pop() ?? "";
    if (/^\d{4}-\d{2}$/.test(month) && !byMonth.has(month)) byMonth.set(month, { cents: 0, items: [] });
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, e]) => {
      const id = statementId(card.id, month);
      const pays = payments.filter((p) => p.statementId === id);
      const paidC = pays.reduce((s, p) => s + toCents(p.amount), 0);
      const remC = e.cents - paidC;
      const { closingDate, dueDate } = statementDates(card, month);
      let status: StatementStatus;
      if (e.cents > 0 && remC <= 0) status = "paga";
      else if (today > dueDate && remC > 0) status = "atraso";
      else if (paidC > 0) status = "parcial";
      else if (today <= closingDate) status = "aberta";
      else status = "fechada";
      return {
        id,
        cardId: card.id,
        month,
        closingDate,
        dueDate,
        total: fromCents(e.cents),
        paid: fromCents(paidC),
        remaining: fromCents(Math.max(0, remC)),
        status,
        items: e.items,
        payments: pays,
      };
    });
}

export interface CardView extends CreditCard {
  /** Utilização real: compras confirmadas (incl. prestações futuras) − pagamentos. */
  debt: number;
  available: number;
  utilization: number;
  current?: Statement | undefined;
  nextDue?: Statement | undefined;
  statements: Statement[];
}

export function cardView(data: FinanceData, card: CreditCard, today: string): CardView {
  const statements = cardStatements(data, card, today);
  const debtC = statements.reduce((s, st) => s + toCents(st.total) - toCents(st.paid), 0);
  const debt = fromCents(Math.max(0, debtC));
  const currentMonth = statementMonthFor(card, today);
  return {
    ...card,
    debt,
    available: round2(card.limit - debt),
    utilization: card.limit > 0 ? debt / card.limit : 0,
    current: statements.find((s) => s.month === currentMonth),
    nextDue: statements.find((s) => s.remaining > 0 && s.closingDate < today) ??
      statements.find((s) => s.remaining > 0),
    statements,
  };
}

export function cardViews(data: FinanceData, today: string): CardView[] {
  return (data.creditCards ?? []).map((c) => cardView(data, c, today));
}

export function totalCardDebt(data: FinanceData): number {
  const today = new Date().toISOString().slice(0, 10);
  return round2(cardViews(data, today).reduce((s, c) => s + c.debt, 0));
}

/** Faturas com vencimento no mês — usadas no Planeamento como obrigação única. */
export function statementsDueInMonth(
  data: FinanceData,
  month: string,
): (Statement & { cardName: string; forecastAmount: number; missingRate: boolean })[] {
  const today = new Date().toISOString().slice(0, 10);
  const out: (Statement & { cardName: string; forecastAmount: number; missingRate: boolean })[] = [];
  for (const c of data.creditCards ?? []) {
    for (const st of projectedCardStatements(data, c, today, monthFirstDay(month), `${month}-31`)) {
      if (monthOf(st.dueDate) === month && st.total > 0) out.push({ ...st, cardName: c.name });
    }
  }
  return out;
}

/** Faturas afetadas por uma compra que já têm pagamentos (exige confirmação ao editar). */
export function paidStatementsTouched(
  data: FinanceData,
  card: CreditCard,
  p: Pick<CardPurchase, "id" | "amount" | "date" | "installments">,
): string[] {
  const ids = new Set(installmentSchedule(card, p).map((s) => statementId(card.id, s.statementMonth)));
  return [...ids].filter((id) => (data.cardPayments ?? []).some((pay) => pay.statementId === id));
}

/** Valida que nenhuma fatura fica com pagamentos acima do total. Devolve erro ou null. */
export function validateCardData(data: FinanceData): string | null {
  const today = new Date().toISOString().slice(0, 10);
  for (const c of data.creditCards ?? []) {
    for (const st of cardStatements(data, c, today)) {
      if (toCents(st.paid) > toCents(st.total))
        return `A fatura de ${st.month} do cartão "${c.name}" ficaria com pagamentos (${st.paid.toFixed(2)}) superiores ao total (${st.total.toFixed(2)}).`;
    }
  }
  return null;
}

/* -------------------------------------------------------- moedas ---------- */

/** Moeda principal da app (definição do utilizador; EUR por omissão). */
export function mainCurrency(data: FinanceData): string {
  return data.settings?.mainCurrency ?? "EUR";
}

/**
 * Converte `amount` de `from` para a moeda principal.
 * Hierarquia: taxa manual da assinatura > taxa de referência em cache > null.
 * NUNCA reescreve registos; devolve null quando não há taxa disponível.
 */
export function convertToMain(
  data: FinanceData,
  amount: number,
  from: string,
  manualRate?: number | undefined,
): { value: number; source: string } | null {
  const to = mainCurrency(data);
  if (from === to) return { value: round2(amount), source: "mesma moeda" };
  if (manualRate && manualRate > 0)
    return { value: round2(amount * manualRate), source: "taxa manual" };
  const rates = data.settings?.rates ?? {};
  const direct = rates[`${from}_${to}`];
  if (direct && direct.rate > 0)
    return { value: round2(amount * direct.rate), source: direct.source };
  const inverse = rates[`${to}_${from}`];
  if (inverse && inverse.rate > 0)
    return { value: round2(amount / inverse.rate), source: inverse.source };
  return null;
}

/* ------------------------------------------------------ assinaturas ------- */

const FREQ_STEP: Record<Subscription["frequency"], number> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};

/**
 * Datas de cobrança de uma assinatura dentro de [from, to] (ISO, inclusivo).
 * Mensal: dia de cobrança em cada mês; trimestral/anual: de N em N meses a
 * partir do mês de início. Respeita startDate, endDate e estado.
 */
export function subscriptionChargeDates(
  sub: Subscription,
  from: string,
  to: string,
): string[] {
  if (sub.status !== "active") return [];
  const step = FREQ_STEP[sub.frequency];
  const startMonth = monthOf(sub.startDate);
  const endMonth = monthOf(sub.endDate && sub.endDate < to ? sub.endDate : to);
  const out: string[] = [];
  let m = startMonth;
  while (compareMonths(m, endMonth) <= 0) {
    const date = clampedDate(m, sub.billingDay);
    if (date >= sub.startDate && (!sub.endDate || date <= sub.endDate) && date >= from && date <= to)
      out.push(date);
    m = addMonths(m, step);
  }
  return out;
}

export interface SubscriptionOccurrence {
  /** Chave estável: `${subscriptionId}:${occurrenceDate}` — evita duplicados. */
  key: string;
  subscription: Subscription;
  date: string;
  /** Estimativa na moeda principal (null se não houver taxa). */
  estimatedMain: number | null;
  estimateSource: string | null;
}

/** Ocorrências previstas (ainda não confirmadas) num intervalo. */
export function subscriptionOccurrences(
  data: FinanceData,
  from: string,
  to: string,
): SubscriptionOccurrence[] {
  const confirmed = new Set(
    (data.subscriptionPayments ?? []).map((p) => `${p.subscriptionId}:${p.occurrenceDate}`),
  );
  const out: SubscriptionOccurrence[] = [];
  for (const sub of data.subscriptions ?? []) {
    for (const date of subscriptionChargeDates(sub, from, to)) {
      const key = `${sub.id}:${date}`;
      if (confirmed.has(key)) continue;
      const conv = convertToMain(data, sub.amount, sub.currency, sub.manualRate);
      out.push({
        key,
        subscription: sub,
        date,
        estimatedMain: conv?.value ?? null,
        estimateSource: conv?.source ?? null,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Custo mensal equivalente (só para análise; trimestral/anual divididos). */
export function subscriptionMonthlyEquivalent(sub: Subscription): number {
  const n = sub.frequency === "monthly" ? 1 : sub.frequency === "quarterly" ? 3 : 12;
  return round2(sub.amount / n);
}

export function subscriptionAnnualEquivalent(sub: Subscription): number {
  const n = sub.frequency === "monthly" ? 12 : sub.frequency === "quarterly" ? 4 : 1;
  return round2(sub.amount * n);
}

/**
 * Previsão de assinaturas para um mês, na moeda principal (estimativa).
 * Só ocorrências NÃO confirmadas: as confirmadas já são movimentos reais ou
 * compras no cartão (faturas), e nunca devem contar duas vezes.
 */
export function subscriptionForecastForMonth(data: FinanceData, month: string): number {
  const from = monthFirstDay(month);
  const to = monthFirstDay(addMonths(month, 1));
  return round2(
    subscriptionOccurrences(data, from, to)
      .filter((o) => o.date < to && o.subscription.paymentMethod !== "credit_card")
      .reduce((s, o) => s + (o.estimatedMain ?? 0), 0),
  );
}

/** Read-only cash forecast. Actual purchases/debt remain in cardStatements.
 * Pending card subscriptions augment only their billing statement, never cash
 * at purchase date. Confirmed occurrence keys reuse their canonical purchase.
 * All amounts returned here are in the main currency; records are untouched.
 */
export function projectedCardStatements(
  data: FinanceData,
  card: CreditCard,
  today: string,
  from: string,
  to: string,
): (Statement & { forecastAmount: number; missingRate: boolean })[] {
  const byId = new Map<string, Statement & { forecastAmount: number; missingRate: boolean }>();
  for (const st of cardStatements(data, card, today)) {
    // Linked subscription confirmations can retain a currency different from
    // the card. Prefer their actual main amount, including installment shares.
    const amounts = st.items.map((item) => {
      const payment = (data.subscriptionPayments ?? []).find((p) => p.cardPurchaseId === item.purchaseId);
      if (payment?.amountMain && payment.amountMain > 0 && item.purchase.amount > 0)
        return round2(payment.amountMain * item.amount / item.purchase.amount);
      return convertToMain(data, item.amount, item.purchase.currency)?.value ?? null;
    });
    const total = round2(amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0));
    const paid = convertToMain(data, st.paid, card.currency);
    byId.set(st.id, {
      ...st,
      total,
      paid: paid?.value ?? 0,
      remaining: round2(Math.max(0, total - (paid?.value ?? 0))),
      payments: st.payments.map((p) => ({ ...p, amount: convertToMain(data, p.amount, card.currency)?.value ?? 0 })),
      forecastAmount: 0,
      missingRate: amounts.some((amount) => amount === null) || paid === null,
    });
  }
  // Two preceding months cover a charge after closing with next-month due date.
  const chargeFrom = monthFirstDay(addMonths(monthOf(from), -2));
  for (const occ of subscriptionOccurrences(data, chargeFrom, to)) {
    if (occ.subscription.paymentMethod !== "credit_card" || occ.subscription.cardId !== card.id) continue;
    const month = statementMonthFor(card, occ.date);
    const dates = statementDates(card, month);
    if (dates.dueDate < from || dates.dueDate > to) continue;
    const id = statementId(card.id, month);
    const st = byId.get(id) ?? {
      id, cardId: card.id, month, ...dates,
      total: 0, paid: 0, remaining: 0, status: "aberta" as StatementStatus,
      items: [], payments: [], forecastAmount: 0, missingRate: false,
    };
    const amount = occ.estimatedMain ?? 0;
    st.total = round2(st.total + amount);
    st.remaining = round2(Math.max(0, st.total - st.paid));
    st.forecastAmount = round2(st.forecastAmount + amount);
    st.missingRate ||= occ.estimatedMain === null;
    if (st.remaining > 0) st.status = today > st.dueDate ? "atraso" : st.paid > 0 ? "parcial" : today <= st.closingDate ? "aberta" : "fechada";
    byId.set(id, st);
  }
  return [...byId.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Informational label; financial totals use the statement forecast above. */
export function subscriptionPlanningLabel(data: FinanceData, occ: SubscriptionOccurrence): string {
  const sub = occ.subscription;
  if (sub.paymentMethod === "credit_card") {
    const card = (data.creditCards ?? []).find((c) => c.id === sub.cardId);
    if (!card) return "Cartão não encontrado — fatura por identificar";
    const { dueDate } = statementDates(card, statementMonthFor(card, occ.date));
    const [year, month, day] = dueDate.split("-");
    return `Incluída na fatura ${card.name} · vence ${day}/${month}/${year}`;
  }
  const account = data.accounts.find((a) => a.id === sub.accountId);
  const method = sub.paymentMethod === "direct_debit" ? "Débito direto" : account?.type === "cash" ? "Dinheiro" : "Conta / Débito";
  return `${method}${account ? ` — ${account.name}` : ""}`;
}

/* ------------------------------------------------------------ metas ------- */

/** Saldo do jarro virtual de uma meta (depósitos − levantamentos). */
export function jarBalance(data: FinanceData, goalId: string, before?: string, accountId?: string): number {
  return round2(
    (data.jarMovements ?? [])
      .filter((j) => j.goalId === goalId && (!before || j.date < before) && (!accountId || j.accountId === accountId))
      .reduce((s, j) => s + (j.direction === "deposit" ? j.amount : -j.amount), 0),
  );
}

/** Sugestão apenas: meses anteriores ao prazo, distribuição exata em cêntimos. */
export function suggestedGoalReservations(target: number, saved: number, start: string, deadline: string): { month: string; amount: number }[] {
  if (!/^\d{4}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) || !Number.isFinite(target) || !Number.isFinite(saved)) return [];
  const months: string[] = [];
  for (let m = start; m < monthOf(deadline) && months.length < 600; m = addMonths(m, 1)) months.push(m);
  if (!months.length) return [];
  const cents = Math.round(Math.max(0, target - saved) * 100);
  const each = Math.floor(cents / months.length);
  return months.map((month, i) => ({ month, amount: (each + (i < cents % months.length ? 1 : 0)) / 100 }));
}

export function suggestedGoalRevision(data: FinanceData, goal: Goal, start: string, deadline: string) {
  const dates = suggestedGoalReservations(goal.targetAmount, jarBalance(data, goal.id), start, deadline);
  const pending = dates.filter((r) => !goal.reservations?.some((e) => e.month === r.month && reservationActual(data, e)));
  const cents = Math.round(Math.max(0, goal.targetAmount - jarBalance(data, goal.id)) * 100);
  const count = pending.length;
  return dates.map((r) => {
    const completed = goal.reservations?.find((e) => e.month === r.month && reservationActual(data, e));
    if (completed) return { month: r.month, amount: completed.amount };
    const index = pending.findIndex((e) => e.month === r.month);
    return { month: r.month, amount: count ? (Math.floor(cents / count) + (index < cents % count ? 1 : 0)) / 100 : 0 };
  });
}

export function accountUnreservedAt(data: FinanceData, accountId: string, date: string): number {
  const account = data.accounts.find((a) => a.id === accountId);
  if (!account) return 0;
  const reserved = data.jarMovements.filter((j) => j.accountId === accountId && j.date <= date).reduce((sum, j) => sum + (j.direction === "deposit" ? j.amount : -j.amount), 0);
  return round2(accountBalance(account, data.movements, date + "~", data.cardPayments) - reserved);
}

export function validJarTimeline(data: FinanceData, goalId: string, accountId: string): boolean {
  return data.jarMovements.filter((j) => j.goalId === goalId && j.accountId === accountId).every((j) => jarBalance(data, goalId, j.date + "~", accountId) >= -0.005);
}

export function reservationActual(data: FinanceData, entry: GoalReservation) {
  return (data.jarMovements ?? []).find((j) => j.id === entry.jarMovementId && j.reservationId === entry.id && j.direction === "deposit");
}

export function goalReservationRows(data: FinanceData, month?: string) {
  return data.goals.flatMap((goal) => (goal.reservations ?? []).filter((r) => !month || r.month === month).map((entry) => {
    const actual = reservationActual(data, entry);
    return { goal, entry, actual, difference: round2(entry.amount - (actual?.amount ?? 0)) };
  })).sort((a, b) => a.entry.month.localeCompare(b.entry.month) || a.entry.id.localeCompare(b.entry.id));
}

/** Allocation is deterministic by due date/id: the same jar cannot cover two bills. */
export function goalExpenseCoverage(data: FinanceData, today: string) {
  const cutoff = today + "~";
  const actual = new Map(data.goals.map((g) => [g.id, Math.max(0, jarBalance(data, g.id, cutoff))]));
  const projected = new Map(actual);
  const schedules = goalReservationRows(data).filter((r) => !r.actual && r.entry.month >= monthOf(today));
  const expenses = Object.values(data.plans).flatMap((p) => p.expenses.filter((e) => e.goalId && !plannedMovement(data, e, "expense")).map((expense) => ({ expense, month: p.month, date: expense.date ?? clampedDate(p.month, 31) })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.expense.id.localeCompare(b.expense.id));
  const used = new Set<string>();
  return expenses.map(({ expense, month, date }) => {
    const goalId = expense.goalId ?? "";
    for (const r of schedules) {
      if (r.goal.id === goalId && r.entry.month <= monthOf(date) && !used.has(r.entry.id)) {
        projected.set(goalId, round2((projected.get(goalId) ?? 0) + r.entry.amount));
        used.add(r.entry.id);
      }
    }
    const actualAvailable = actual.get(goalId) ?? 0;
    const projectedAvailable = projected.get(goalId) ?? 0;
    const covered = round2(Math.min(expense.amount, actualAvailable));
    const expectedCovered = round2(Math.min(expense.amount, projectedAvailable));
    actual.set(goalId, round2(actualAvailable - covered));
    projected.set(goalId, round2(projectedAvailable - expectedCovered));
    return { expenseId: expense.id, goalId, month, date, amount: expense.amount, actualAvailable, covered, uncovered: round2(expense.amount - covered), plannedFuture: round2(Math.max(0, projectedAvailable - actualAvailable)), expectedCovered, expectedUncovered: round2(expense.amount - expectedCovered) };
  });
}

export function goalPaymentFunding(data: FinanceData, goalId: string, accountId: string, amount: number, use: number, date: string) {
  const available = Math.max(0, jarBalance(data, goalId, date + "~", accountId));
  return { available, suggestedUse: round2(Math.min(amount, available)), use: round2(use), uncovered: round2(Math.max(0, amount - use)), difference: round2(amount - use) };
}

/** Project existing allocations, approved reservations and their consumption, never cash outflows. */
export function monthGoalAllocation(data: FinanceData, month: string, today: string) {
  const current = monthOf(today);
  const end = monthFirstDay(addMonths(month, 1));
  const cutoff = month < current ? end : today + "~";
  const actualReserved = totalJarReserved(data, cutoff);
  if (month < current) return { actualReserved, carriedReserved: actualReserved, plannedReservations: 0, coveredPayments: 0, projectedReserved: actualReserved };
  const balances = new Map(data.goals.map((g) => [g.id, Math.max(0, jarBalance(data, g.id, cutoff))]));
  let carriedReserved = actualReserved;
  let plannedReservations = 0;
  let coveredPayments = 0;
  const coverage = goalExpenseCoverage(data, today);
  for (let m = current, n = 0; m <= month && n < 600; m = addMonths(m, 1), n++) {
    if (m === month) carriedReserved = round2([...balances.values()].reduce((a, b) => a + b, 0));
    for (const r of goalReservationRows(data, m).filter((r) => !r.actual)) {
      balances.set(r.goal.id, round2((balances.get(r.goal.id) ?? 0) + r.entry.amount));
      if (m === month) plannedReservations = round2(plannedReservations + r.entry.amount);
    }
    for (const c of coverage.filter((c) => c.month === m || (m === current && c.month < current))) {
      const covered = round2(Math.min(c.amount, balances.get(c.goalId) ?? 0));
      balances.set(c.goalId, round2((balances.get(c.goalId) ?? 0) - covered));
      if (m === month) coveredPayments = round2(coveredPayments + covered);
    }
  }
  return { actualReserved, carriedReserved, plannedReservations, coveredPayments, projectedReserved: round2([...balances.values()].reduce((a, b) => a + b, 0)) };
}

export function goalPlanProgress(data: FinanceData, goal: Goal, today: string) {
  const saved = Math.max(0, jarBalance(data, goal.id, today + "~"));
  const pending = (goal.reservations ?? []).filter((r) => !reservationActual(data, r) && r.month >= monthOf(today) && (!goal.deadline || r.month < monthOf(goal.deadline)));
  const planned = round2(pending.reduce((s, r) => s + r.amount, 0));
  return { saved, planned, projected: round2(saved + planned), shortfall: round2(Math.max(0, goal.targetAmount - saved - planned)), complete: saved + planned >= goal.targetAmount };
}

/** Total reservado em jarros virtuais (dinheiro que continua nas contas). */
export function totalJarReserved(data: FinanceData, before?: string): number {
  return round2(
    (data.goals ?? []).reduce((s, g) => s + Math.max(0, jarBalance(data, g.id, before)), 0),
  );
}

/**
 * Dinheiro livre e não reservado: Dinheiro agora − reservado em jarros −
 * reservado do plano do mês atual. Nunca conta os jarros como dinheiro novo.
 */
export function unrestrictedMoney(data: FinanceData, currentMonth: string): number {
  const planReserved = getPlan(data, currentMonth).reserved;
  return round2(moneyNow(data).total - totalJarReserved(data) - planReserved);
}

export interface GoalView extends Goal {
  saved: number;
  remaining: number;
  /** 0–100 */
  progress: number;
  /** Meses até ao prazo (null sem prazo). */
  monthsLeft: number | null;
  /** Poupança mensal necessária para chegar ao prazo (null sem prazo). */
  requiredMonthly: number | null;
}

export function goalViews(data: FinanceData, today: string): GoalView[] {
  return (data.goals ?? []).map((g) => {
    const saved = Math.max(0, jarBalance(data, g.id));
    const remaining = round2(Math.max(0, g.targetAmount - saved));
    let monthsLeft: number | null = null;
    let requiredMonthly: number | null = null;
    if (g.deadline) {
      const end = monthOf(g.deadline);
      let n = 0;
      let m = monthOf(today);
      while (compareMonths(m, end) < 0 && n < 600) {
        n += 1;
        m = addMonths(m, 1);
      }
      monthsLeft = Math.max(1, n);
      requiredMonthly = round2(remaining / monthsLeft);
    }
    return {
      ...g,
      saved,
      remaining,
      progress: g.targetAmount > 0 ? Math.min(100, Math.round((saved / g.targetAmount) * 100)) : 0,
      monthsLeft,
      requiredMonthly,
    };
  });
}

/* --------------------------------- atividade de cartões (listagens) ------- */

export interface CardActivityRow {
  kind: "purchase" | "payment";
  id: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  cardId: string;
  cardName: string;
  categoryId?: string | undefined;
  accountId?: string | undefined;
  notes?: string | undefined;
}

/**
 * Compras e pagamentos de faturas filtrados como os movimentos, para listar
 * em Movimentações/Relatórios. NUNCA se misturam nas entradas/saídas:
 * compras são consumo na data da compra; pagamentos são liquidação de dívida.
 * Com um filtro de tipo ativo, a atividade de cartões não é incluída (evita
 * classificações erradas).
 */
export function filterCardActivity(data: FinanceData, f: MovementFilter): CardActivityRow[] {
  if (f.type) return [];
  const text = f.text?.trim().toLocaleLowerCase("pt-PT");
  const cardName = (id: string) => (data.creditCards ?? []).find((c) => c.id === id)?.name ?? "Cartão";
  const rows: CardActivityRow[] = [];
  for (const p of data.cardPurchases ?? []) {
    if (f.accountId) continue; // compras no cartão não saem de nenhuma conta
    if (f.categoryId && p.categoryId !== f.categoryId) continue;
    rows.push({
      kind: "purchase",
      id: p.id,
      date: p.date,
      description: p.description,
      amount: p.amount,
      currency: p.currency,
      cardId: p.cardId,
      cardName: cardName(p.cardId),
      categoryId: p.categoryId,
      notes: p.notes,
    });
  }
  for (const p of data.cardPayments ?? []) {
    if (f.accountId && p.accountId !== f.accountId) continue;
    if (f.categoryId) continue; // pagamentos de fatura não têm categoria
    rows.push({
      kind: "payment",
      id: p.id,
      date: p.date,
      description: `Pagamento de fatura — ${cardName(p.cardId)}`,
      amount: p.amount,
      currency: mainCurrency(data),
      cardId: p.cardId,
      cardName: cardName(p.cardId),
      accountId: p.accountId,
      notes: p.notes,
    });
  }
  return rows
    .filter((r) => {
      if (f.from && r.date < f.from) return false;
      if (f.to && r.date > f.to) return false;
      if (f.min !== undefined && r.amount < f.min) return false;
      if (f.max !== undefined && r.amount > f.max) return false;
      if (text) {
        const hay = `${r.description} ${r.notes ?? ""}`.toLocaleLowerCase("pt-PT");
        if (!hay.includes(text)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function cardActivityTotals(rows: CardActivityRow[]) {
  return {
    count: rows.length,
    spending: round2(rows.filter((r) => r.kind === "purchase").reduce((s, r) => s + r.amount, 0)),
    paid: round2(rows.filter((r) => r.kind === "payment").reduce((s, r) => s + r.amount, 0)),
  };
}

/* --------------------------------------- recomendação de poupança --------- */

export interface GoalRecommendation {
  goal: GoalView;
  requiredMonthly: number | null;
  recommended: number;
  /** Previsão de conclusão com o ritmo recomendado (YYYY-MM) ou null. */
  forecastMonth: string | null;
  feasible: boolean;
  note: string | null;
}

export interface SavingsRecommendation {
  unrestricted: number;
  /** Obrigações previstas até à próxima receita esperada. */
  obligations: number;
  nextIncomeDate: string | null;
  /** Almofada de segurança = reservado do plano do mês. */
  buffer: number;
  safeToSave: number;
  goals: GoalRecommendation[];
}

/**
 * Quanto pode razoavelmente reservar para metas AGORA, sem transferir nada.
 * Considera: dinheiro livre, obrigações (plano pendente + faturas + assinaturas)
 * até à próxima receita esperada, e a almofada reservada do plano.
 * É apenas uma sugestão — nenhum dinheiro é movido automaticamente.
 */
export function savingsRecommendation(data: FinanceData, today: string): SavingsRecommendation {
  const month = monthOf(today);
  const plan = getPlan(data, month);
  const unrestricted = unrestrictedMoney(data, month);

  // Próxima receita esperada (plano do mês; se não houver data, fim do mês).
  const dated = plan.incomes.filter((i) => i.date && i.date >= today).map((i) => i.date as string);
  const nextIncomeDate = dated.length > 0 ? dated.sort()[0]! : null;
  const horizon = nextIncomeDate ?? monthFirstDay(addMonths(month, 1));

  // Obrigações até ao horizonte: compromissos planeados pendentes + faturas + assinaturas.
  const obligations = round2(upcomingPayments(data, today, horizon).reduce((s, item) => s + item.amount, 0));

  // A almofada (reservado do plano) já está excluída de `unrestricted` —
  // mostra-se ao utilizador, mas não se subtrai outra vez.
  const buffer = round2(plan.reserved);
  const safeToSave = round2(Math.max(0, unrestricted - obligations));

  // Distribuir pelas metas ativas: prioridade, depois prazo mais próximo.
  const active = goalViews(data, today)
    .filter((g) => g.status === "active" && g.remaining > 0.005)
    .sort((a, b) => a.priority - b.priority || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));

  let available = safeToSave;
  const goals: GoalRecommendation[] = active.map((g) => {
    const target = g.requiredMonthly ?? g.remaining;
    const recommended = round2(Math.min(target, Math.max(0, available)));
    available = round2(available - recommended);
    let forecastMonth: string | null = null;
    if (recommended > 0.005) {
      const monthsNeeded = Math.ceil(g.remaining / recommended);
      forecastMonth = addMonths(month, monthsNeeded);
    }
    const feasible = g.deadline ? forecastMonth !== null && forecastMonth <= monthOf(g.deadline) : true;
    let note: string | null = null;
    if (recommended <= 0.005) note = "Sem margem segura este mês.";
    else if (g.deadline && !feasible)
      note = "Ao ritmo seguro atual, não chega ao prazo — precisa de poupar mais ou ajustar a meta.";
    else if (g.requiredMonthly !== null && recommended < g.requiredMonthly - 0.005)
      note = `Abaixo do necessário para o prazo (${round2(g.requiredMonthly).toFixed(2)} €/mês).`;
    return { goal: g, requiredMonthly: g.requiredMonthly, recommended, forecastMonth, feasible, note };
  });

  return { unrestricted, obligations, nextIncomeDate, buffer, safeToSave, goals };
}

/* ======================================================================== */
/* FASE 4 — continuidade mensal, consumo, próximos pagamentos, livre        */
/* ======================================================================== */

/**
 * Continuidade mensal: o saldo inicial de um mês é SEMPRE derivado dos
 * movimentos anteriores (nunca guardado). Por isso:
 * - o saldo que sobra de um mês aparece automaticamente no mês seguinte;
 * - corrigir um registo antigo recalcula todos os meses seguintes;
 * - nenhuma receita artificial é criada na mudança de mês.
 */
export interface MonthCarryover {
  month: string;
  /** Saldo acessível trazido do mês anterior (= saldo final do mês anterior). */
  carriedIn: number;
  /** Entradas de caixa reais (receitas + devoluções recebidas). */
  cashIn: number;
  /** Saídas de caixa reais (despesas + empréstimos concedidos + faturas pagas). */
  cashOut: number;
  /** Resultado operacional do mês (receitas − despesas). */
  operatingResult: number;
  /** Saldo acessível no fim do mês. */
  closing: number;
  /** Reservado em jarros virtuais (parte do saldo, nunca dinheiro adicional). */
  jarReserved: number;
}

export function monthCarryover(data: FinanceData, month: string): MonthCarryover {
  const flow = monthFlow(data, month);
  const start = monthFirstDay(month);
  const end = monthFirstDay(addMonths(month, 1));
  const inMonth = data.movements.filter((m) => m.date >= start && m.date < end);
  const sum = (t: MovementType) =>
    inMonth.filter((m) => m.type === t).reduce((s, m) => s + m.amount, 0);
  return {
    month,
    carriedIn: flow.openingBalance,
    cashIn: round2(sum("income") + sum("repayment")),
    cashOut: round2(sum("expense") + sum("loan") + flow.cardPaid),
    operatingResult: flow.balance,
    closing: flow.closingBalance,
    jarReserved: totalJarReserved(data),
  };
}

export interface MonthCashView {
  month: string;
  /** Saldo acessível no início do mês (= fecho do mês anterior; não é receita). */
  carriedIn: number;
  income: number;
  repaymentsIn: number;
  /** Receitas + devoluções recebidas em contas acessíveis. */
  cashIn: number;
  /** Saldo trazido + entradas. Denominador das barras. */
  available: number;
  expenses: number;
  loansOut: number;
  cardPaid: number;
  /** Despesas + empréstimos concedidos + faturas pagas (saídas de caixa). */
  cashOut: number;
  /** Disponível − saídas. */
  remaining: number;
  /** Saldo consolidado das contas acessíveis no fim do mês (ou agora). */
  accountsTotal: number;
  /** accountsTotal − remaining (ex.: transferências de/para saldos restritos). */
  difference: number;
  /** Entradas/saídas ainda esperadas no mês (plano, faturas, assinaturas). */
  futureIn: number;
  futureOut: number;
  /** remaining + futureIn − futureOut. */
  projectedEnd: number;
  /** Resultado operacional (receitas − despesas), métrica secundária. */
  operatingResult: number;
}

/**
 * Caixa real do mês: saldo trazido + entradas − saídas, só em contas acessíveis.
 * Transferências internas entre contas acessíveis são neutras; compras no
 * cartão não saem da conta (só o pagamento da fatura).
 */
/**
 * Receitas planeadas ainda por receber num mês — fonte única usada por
 * "Livre para gastar" e "Previsões". Exclui receitas ligadas a um movimento
 * real (plannedItemId) e, no mês atual, as com data já passada.
 */
export function plannedMovement(data: FinanceData, item: { id: string; movementId?: string | undefined }, kind: "income" | "expense"): Movement | undefined {
  return data.movements.find((m) => m.type === kind &&
    (m.plannedItemId === item.id || (m.id === item.movementId && (!m.plannedItemId || m.plannedItemId === item.id))));
}

export function plannedDifference(planned: number, actual: number): number {
  return round2(actual - planned);
}

export function pendingPlannedIncome(data: FinanceData, month: string, today: string): number {
  if (month < monthOf(today)) return 0;
  const isCurrent = month === monthOf(today);
  return round2(
    getPlan(data, month)
      .incomes.filter((i) => !plannedMovement(data, i, "income") && (!isCurrent || !i.date || i.date >= today))
      .reduce((s, i) => s + i.amount, 0),
  );
}

export function monthCashView(data: FinanceData, month: string, today: string, depth = 0): MonthCashView {
  const start = monthFirstDay(month);
  const end = monthFirstDay(addMonths(month, 1));
  const liquid = new Set(activeAccounts(data).filter(isLiquid).map((a) => a.id));
  const inMonth = data.movements.filter(
    (m) => m.date >= start && m.date < end && m.accountId && liquid.has(m.accountId),
  );
  const sum = (t: MovementType) =>
    round2(inMonth.filter((m) => m.type === t).reduce((s, m) => s + m.amount, 0));
  const income = sum("income");
  const repaymentsIn = sum("repayment");
  const expenses = sum("expense");
  const loansOut = sum("loan");
  const cardPaid = round2(
    (data.cardPayments ?? [])
      .filter((p) => p.date >= start && p.date < end && liquid.has(p.accountId))
      .reduce((s, p) => s + p.amount, 0),
  );
  const actualOpening = moneyNow(data, start).total;
  const carriedIn = month > monthOf(today) && depth < 600
    ? monthCashView(data, addMonths(month, -1), today, depth + 1).projectedEnd
    : actualOpening;
  // Transfers within accessible accounts are neutral. Transfers across the
  // restricted boundary reconcile accessible cash without becoming consumption.
  const transfers = data.movements.filter((m) => m.type === "transfer" && m.date >= start && m.date < end);
  const transfersIn = transfers.filter((m) => m.toAccountId && liquid.has(m.toAccountId) && (!m.fromAccountId || !liquid.has(m.fromAccountId))).reduce((s, m) => s + m.amount, 0);
  const transfersOut = transfers.filter((m) => m.fromAccountId && liquid.has(m.fromAccountId) && (!m.toAccountId || !liquid.has(m.toAccountId))).reduce((s, m) => s + m.amount, 0);
  const cashIn = round2(income + repaymentsIn + transfersIn);
  const available = round2(carriedIn + cashIn);
  const cashOut = round2(expenses + loansOut + cardPaid + transfersOut);
  const remaining = round2(available - cashOut);
  const accountsTotal = moneyNow(data, end).total;
  const difference = round2(accountsTotal - (actualOpening + cashIn - cashOut));

  const current = monthOf(today);
  let futureIn = 0;
  let futureOut = 0;
  if (compareMonths(month, current) >= 0) {
    const lastDay = new Date(`${end}T00:00:00Z`);
    lastDay.setUTCDate(lastDay.getUTCDate() - 1);
    const obligations = upcomingPayments(data, today, lastDay.toISOString().slice(0, 10), start)
      .filter((item) => month === current || item.date >= start);
    futureIn = pendingPlannedIncome(data, month, today);
    futureOut = round2(obligations.reduce((s, item) => s + item.amount, 0));
  }
  return {
    month,
    carriedIn,
    income,
    repaymentsIn,
    cashIn,
    available,
    expenses,
    loansOut,
    cardPaid,
    cashOut,
    remaining,
    accountsTotal,
    difference,
    futureIn,
    futureOut,
    projectedEnd: round2(remaining + futureIn - futureOut),
    operatingResult: round2(income - expenses),
  };
}

export interface ReceivablesOverview {
  outstanding: number;
  pendingCount: number;
  cashNow: number;
  /** Dinheiro agora + a receber (hipotético; nunca entra em Dinheiro agora). */
  ifAllReceived: number;
  topPeople: { id: string; name: string; outstanding: number }[];
}

export function receivablesOverview(data: FinanceData, today: string): ReceivablesOverview {
  const outstanding = totalReceivable(data, today);
  const pendingCount = receivableViews(data, today).filter((r) => r.remaining > 0.005).length;
  const cashNow = moneyNow(data).total;
  const topPeople = personViews(data, today)
    .filter((p) => p.outstanding > 0.005)
    .sort((a, b) => b.outstanding - a.outstanding)
    .slice(0, 4)
    .map((p) => ({ id: p.id, name: p.name, outstanding: p.outstanding }));
  return {
    outstanding,
    pendingCount,
    cashNow,
    ifAllReceived: round2(cashNow + outstanding),
    topPeople,
  };
}

/** Série de continuidade: cada mês abre exatamente com o fecho do anterior. */
export function carryoverSeries(data: FinanceData, from: string, to: string): MonthCarryover[] {
  const out: MonthCarryover[] = [];
  let m = from;
  let guard = 0;
  while (compareMonths(m, to) <= 0 && guard < 600) {
    out.push(monthCarryover(data, m));
    m = addMonths(m, 1);
    guard += 1;
  }
  return out;
}

/* ------------------------------------------------------------ consumo ---- */

export interface ConsumptionRow {
  kind: "expense" | "card";
  id: string;
  date: string;
  description: string;
  amount: number;
  categoryId?: string | undefined;
}

/**
 * Consumo real num intervalo (inclusivo em `from`, exclusivo em `to`):
 * despesas normais + compras no cartão confirmadas (consumo na data da compra,
 * valor total mesmo em prestações).
 * NÃO entram: transferências internas, jarros, empréstimos/devoluções,
 * pagamentos de faturas (liquidação) e assinaturas ainda não confirmadas.
 * Assinaturas confirmadas já existem como despesa OU compra no cartão — nunca
 * ambas —, pelo que não há dupla contagem.
 */
export function consumptionRows(data: FinanceData, from: string, to: string): ConsumptionRow[] {
  const rows: ConsumptionRow[] = [];
  for (const m of data.movements) {
    if (m.type !== "expense") continue;
    if (m.date < from || m.date >= to) continue;
    rows.push({
      kind: "expense",
      id: m.id,
      date: m.date,
      description: m.description,
      amount: m.amount,
      categoryId: m.categoryId,
    });
  }
  for (const p of data.cardPurchases ?? []) {
    if (p.date < from || p.date >= to) continue;
    rows.push({
      kind: "card",
      id: p.id,
      date: p.date,
      description: p.description,
      amount: p.amount,
      categoryId: p.categoryId,
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export interface ConsumptionSlice {
  categoryId: string | undefined;
  name: string;
  total: number;
  /** 0–100, sobre o consumo total do período. */
  share: number;
}

export function consumptionByCategory(
  data: FinanceData,
  from: string,
  to: string,
): { total: number; slices: ConsumptionSlice[] } {
  const rows = consumptionRows(data, from, to);
  const total = round2(rows.reduce((s, r) => s + r.amount, 0));
  const map = new Map<string, number>();
  for (const r of rows) {
    const k = r.categoryId ?? "";
    map.set(k, (map.get(k) ?? 0) + r.amount);
  }
  const slices = [...map.entries()]
    .map(([k, value]) => ({
      categoryId: k || undefined,
      name: data.categories.find((c) => c.id === k)?.name ?? "Sem categoria",
      total: round2(value),
      share: total > 0 ? round2((value / total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
  return { total, slices };
}

/* ------------------------------------------- próximos pagamentos --------- */

export type UpcomingKind = "plan" | "card" | "subscription";
export type UpcomingStatus = "atraso" | "hoje" | "semana" | "futuro";

export interface UpcomingPayment {
  key: string;
  kind: UpcomingKind;
  description: string;
  /** Data de vencimento (ISO). */
  date: string;
  amount: number;
  status: UpcomingStatus;
  /** Conta de pagamento conhecida (quando aplicável). */
  accountId?: string | undefined;
  /** Identificadores para navegação. */
  cardId?: string | undefined;
  statementId?: string | undefined;
  subscriptionId?: string | undefined;
  /** Pago através de fatura de cartão (não é saída direta do banco). */
  viaCard?: boolean | undefined;
  note?: string | undefined;
}

function upcomingStatus(date: string, today: string): UpcomingStatus {
  if (date < today) return "atraso";
  if (date === today) return "hoje";
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 7);
  return date <= limit.toISOString().slice(0, 10) ? "semana" : "futuro";
}

/**
 * Obrigações futuras até `horizon` (ISO, inclusivo).
 * Assinaturas de cartão, confirmadas ou previstas, entram apenas na fatura,
 * pelo vencimento. Nunca aparecem como pagamento bancário separado.
 */
export function upcomingPayments(
  data: FinanceData,
  today: string,
  horizon: string,
  /** Início da geração de ocorrências de assinaturas (por omissão: hoje).
   *  O Dashboard passa um mês anterior para mostrar cobranças em atraso. */
  subsFrom: string = today,
): UpcomingPayment[] {
  const out: UpcomingPayment[] = [];

  // 1. Compromissos planeados ainda não realizados.
  for (const key of Object.keys(data.plans)) {
    const plan = data.plans[key];
    if (!plan) continue;
    for (const e of plan.expenses) {
      if (plannedMovement(data, e, "expense")) continue;
      const date = e.date ?? monthFirstDay(key);
      if (date > horizon) continue;
      out.push({
        key: `plan:${key}:${e.id}`,
        kind: "plan",
        description: e.description,
        date,
        amount: e.amount,
        status: upcomingStatus(date, today),
      });
    }
  }

  // 2. Faturas de cartão por liquidar (obrigação única por fatura).
  for (const card of data.creditCards ?? []) {
    for (const st of projectedCardStatements(data, card, today, monthFirstDay(monthOf(subsFrom)), horizon)) {
      if (st.remaining <= 0.005) continue;
      if (st.dueDate > horizon) continue;
      out.push({
        key: `card:${st.id}`,
        kind: "card",
        description: `Fatura ${card.name}`,
        date: st.dueDate,
        amount: st.remaining,
        status: upcomingStatus(st.dueDate, today),
        accountId: card.accountId,
        cardId: card.id,
        statementId: st.id,
        note: st.missingRate ? "Sem taxa de câmbio — previsão incompleta" : st.forecastAmount > 0 ? "Inclui assinaturas previstas" : undefined,
      });
    }
  }

  // 3. Assinaturas ainda não confirmadas (as confirmadas já são despesa ou
  //    compra no cartão — e, no cartão, já estão dentro da fatura acima).
  for (const occ of subscriptionOccurrences(data, subsFrom, horizon)) {
    const sub = occ.subscription;
    if (sub.paymentMethod === "credit_card") continue;
    out.push({
      key: `sub:${occ.key}`,
      kind: "subscription",
      description: sub.name,
      date: occ.date,
      amount: occ.estimatedMain ?? 0,
      status: upcomingStatus(occ.date, today),
      accountId: sub.accountId,
      cardId: sub.cardId,
      subscriptionId: sub.id,
      note: occ.estimatedMain === null
          ? "Sem taxa de câmbio — valor estimado indisponível"
          : undefined,
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ------------------------------------------------ livre para gastar ------ */

export interface FreeToSpendBreakdown {
  /** Dinheiro acessível total (inclui o reservado). */
  accessible: number;
  /** Reservado em jarros virtuais de metas. */
  jarReserved: number;
  plannedReservations: number;
  coveredPayments: number;
  projectedReserved: number;
  /** Almofada de segurança definida no plano do mês. */
  buffer: number;
  /** Obrigações até ao fim do período considerado (saídas de caixa). */
  obligations: number;
  /** Parte das obrigações que são faturas de cartão. */
  cardObligations: number;
  /** Parte das obrigações que são compromissos planeados. */
  planObligations: number;
  /** Parte das obrigações que são assinaturas fora do cartão. */
  subscriptionObligations: number;
  /** Disponível agora: dinheiro que já tem, sem contar receitas futuras. */
  availableNow: number;
  /** Disponível previsto: inclui receitas esperadas do período. */
  availableForecast: number;
  /** Receitas esperadas ainda por receber no período. */
  expectedIncome: number;
  /** Fim do período considerado (ISO). */
  horizon: string;
  /** 0–100: disponível agora sobre o dinheiro acessível (denominador claro). */
  sharePercent: number;
  shortfall: boolean;
}

/**
 * "Livre para gastar": quanto pode gastar hoje sem comprometer o que vem aí.
 * Dinheiro acessível − reservado em jarros − almofada − obrigações até ao fim
 * do mês. Receitas futuras NUNCA entram em "disponível agora"; aparecem apenas
 * no valor previsto. Faturas de cartão entram uma única vez (valor em falta),
 * e assinaturas de cartão não são subtraídas outra vez.
 */
export function freeToSpendBreakdown(data: FinanceData, today: string, month = monthOf(today)): FreeToSpendBreakdown {
  const plan = getPlan(data, month);
  const end = new Date(`${monthFirstDay(addMonths(month, 1))}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  const horizon = end.toISOString().slice(0, 10);

  const view = monthCashView(data, month, today);
  const allocation = monthGoalAllocation(data, month, today);
  const accessible = month === monthOf(today) ? moneyNow(data, today + "~").total : view.remaining;
  const jarReserved = allocation.carriedReserved;
  const buffer = round2(plan.reserved);

  const items = month < monthOf(today) ? [] : upcomingPayments(data, today, horizon, monthFirstDay(month)).filter((i) => month === monthOf(today) || i.date >= monthFirstDay(month));
  const planObligations = round2(
    items.filter((i) => i.kind === "plan").reduce((s, i) => s + i.amount, 0),
  );
  const cardObligations = round2(
    items.filter((i) => i.kind === "card").reduce((s, i) => s + i.amount, 0),
  );
  // Assinaturas pagas no cartão não saem do banco agora: vão para a fatura.
  const subscriptionObligations = round2(
    items.filter((i) => i.kind === "subscription" && !i.viaCard).reduce((s, i) => s + i.amount, 0),
  );
  const obligations = round2(planObligations + cardObligations + subscriptionObligations);

  const expectedIncome = pendingPlannedIncome(data, month, today);

  const availableNow = round2(accessible - jarReserved - buffer - allocation.plannedReservations - obligations + allocation.coveredPayments);
  const availableForecast = round2(availableNow + expectedIncome);
  const base = round2(accessible - jarReserved);
  return {
    accessible,
    jarReserved,
    plannedReservations: allocation.plannedReservations,
    coveredPayments: allocation.coveredPayments,
    projectedReserved: allocation.projectedReserved,
    buffer,
    obligations,
    cardObligations,
    planObligations,
    subscriptionObligations,
    availableNow,
    availableForecast,
    expectedIncome,
    horizon,
    sharePercent: base > 0 ? Math.max(0, Math.min(100, Math.round((availableNow / base) * 100))) : 0,
    shortfall: availableNow < -0.005,
  };
}

/* ------------------------------------------- cobranças do mês (assinaturas) */

export type MonthChargeStatus = "pendente" | "vencida" | "paga";

export interface MonthCharge {
  key: string;
  subscription: Subscription | undefined;
  subscriptionId: string;
  date: string;
  status: MonthChargeStatus;
  amount: number;
  currency: string;
  estimatedMain: number | null;
  estimateSource: string | null;
  payment?: SubscriptionPayment | undefined;
}

/**
 * Cobranças de um mês civil: previsões ainda não confirmadas (pendente/vencida,
 * conforme a data de hoje) + pagamentos já confirmados cuja ocorrência cai no mês.
 * Nunca cria registos; a chave estável evita duplicados.
 */
export function subscriptionMonthCharges(
  data: FinanceData,
  month: string,
  today: string,
): MonthCharge[] {
  const from = `${month}-01`;
  const to = `${month}-31`;
  const out: MonthCharge[] = [];
  for (const o of subscriptionOccurrences(data, from, to)) {
    out.push({
      key: o.key,
      subscription: o.subscription,
      subscriptionId: o.subscription.id,
      date: o.date,
      status: o.date < today ? "vencida" : "pendente",
      amount: o.subscription.amount,
      currency: o.subscription.currency,
      estimatedMain: o.estimatedMain,
      estimateSource: o.estimateSource,
    });
  }
  for (const p of data.subscriptionPayments ?? []) {
    if (monthOf(p.occurrenceDate) !== month) continue;
    out.push({
      key: `${p.subscriptionId}:${p.occurrenceDate}`,
      subscription: (data.subscriptions ?? []).find((s) => s.id === p.subscriptionId),
      subscriptionId: p.subscriptionId,
      date: p.occurrenceDate,
      status: "paga",
      amount: p.amount,
      currency: p.currency,
      estimatedMain: p.amountMain ?? null,
      estimateSource: p.amountMain ? "valor real" : null,
      payment: p,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
