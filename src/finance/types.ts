/**
 * Modelo de dados financeiro.
 *
 * Regras de ouro:
 * - Nenhum valor é guardado em duplicado: os saldos das contas são SEMPRE
 *   derivados de `initialBalance` + movimentos (ver engine.ts).
 * - Planeamento (plans) nunca altera saldos reais.
 * - Empréstimos e devoluções não são despesa nem receita.
 */

export type AccountType = "bank" | "pocket" | "cash" | "restricted";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  /** Saldo introduzido pelo utilizador quando criou a conta. */
  initialBalance: number;
  /** Apenas para type === "pocket": conta bancária a que pertence. */
  parentId?: string;
  /** Apenas para type === "restricted": categorias onde pode ser gasto. */
  allowedCategoryIds?: string[];
  archived?: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  archived?: boolean;
}

export type MovementType = "expense" | "income" | "transfer" | "loan" | "repayment";

export interface Movement {
  id: string;
  type: MovementType;
  description: string;
  amount: number;
  /** Data no formato ISO: YYYY-MM-DD */
  date: string;
  categoryId?: string;
  /** Conta afetada em despesa / receita / empréstimo / devolução. */
  accountId?: string;
  /** Transferência interna. */
  fromAccountId?: string;
  toAccountId?: string;
  /** Liga empréstimos concedidos e devoluções ao registo de "A Receber". */
  receivableId?: string;
  /** Liga um movimento real ao item planeado que o originou. */
  plannedItemId?: string;
  notes?: string;
  createdAt: string;
}

export interface Receivable {
  id: string;
  person: string;
  description: string;
  amount: number;
  /** Data em que o dinheiro saiu (ISO). */
  date: string;
  accountId: string;
  dueDate?: string;
  notes?: string;
  createdAt: string;
}

export interface PlannedIncome {
  id: string;
  description: string;
  amount: number;
  date?: string;
}

export interface PlannedExpense {
  id: string;
  description: string;
  amount: number;
  date?: string;
  categoryId?: string;
  /** Movimento real criado quando foi marcado como realizado. */
  movementId?: string;
}

export interface MonthPlan {
  /** YYYY-MM */
  month: string;
  incomes: PlannedIncome[];
  expenses: PlannedExpense[];
  reserved: number;
  personalBudget: number;
}

export interface FinanceData {
  version: 1;
  accounts: Account[];
  categories: Category[];
  movements: Movement[];
  receivables: Receivable[];
  plans: Record<string, MonthPlan>;
}

export const emptyData = (): FinanceData => ({
  version: 1,
  accounts: [],
  categories: [],
  movements: [],
  receivables: [],
  plans: {},
});

export const emptyPlan = (month: string): MonthPlan => ({
  month,
  incomes: [],
  expenses: [],
  reserved: 0,
  personalBudget: 0,
});

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: "Conta bancária",
  pocket: "Cofrinho / Espaço",
  cash: "Dinheiro físico",
  restricted: "Saldo restrito / Cartão benefício",
};

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  expense: "Despesa",
  income: "Receita",
  transfer: "Transferência interna",
  loan: "Empréstimo concedido",
  repayment: "Devolução de empréstimo",
};
