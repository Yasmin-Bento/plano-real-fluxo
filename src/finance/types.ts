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
  parentId?: string | undefined;
  /** Apenas para type === "restricted": categorias onde pode ser gasto. */
  allowedCategoryIds?: string[] | undefined;
  archived?: boolean | undefined;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  archived?: boolean | undefined;
}

export type MovementType = "expense" | "income" | "transfer" | "loan" | "repayment";

export interface Movement {
  id: string;
  type: MovementType;
  description: string;
  amount: number;
  /** Data no formato ISO: YYYY-MM-DD */
  date: string;
  categoryId?: string | undefined;
  /** Conta afetada em despesa / receita / empréstimo / devolução. */
  accountId?: string | undefined;
  /** Transferência interna. */
  fromAccountId?: string | undefined;
  toAccountId?: string | undefined;
  /** Liga empréstimos concedidos e devoluções ao registo de "A Receber". */
  receivableId?: string | undefined;
  /** Liga um movimento real ao item planeado que o originou. */
  plannedItemId?: string | undefined;
  notes?: string | undefined;
  createdAt: string;
}

export interface Person {
  id: string;
  name: string;
  /** Opcional: Pai, Mãe, Amigo… */
  relationship?: string | undefined;
  notes?: string | undefined;
  createdAt: string;
}

export interface Receivable {
  id: string;
  /** Nome da pessoa (mantido por compatibilidade; sincronizado com Person.name). */
  person: string;
  /** Ligação ao perfil da pessoa (adicionado por migração não destrutiva). */
  personId?: string | undefined;
  description: string;
  amount: number;
  /** Data em que o dinheiro saiu (ISO). */
  date: string;
  accountId: string;
  dueDate?: string | undefined;
  notes?: string | undefined;
  createdAt: string;
}

export interface PlannedIncome {
  id: string;
  description: string;
  amount: number;
  date?: string | undefined;
}

export interface PlannedExpense {
  id: string;
  description: string;
  amount: number;
  date?: string | undefined;
  categoryId?: string | undefined;
  /** Movimento real criado quando foi marcado como realizado. */
  movementId?: string | undefined;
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
  /** Perfis de pessoas (A Receber). Criado por migração a partir dos empréstimos. */
  people: Person[];
  plans: Record<string, MonthPlan>;
  /** Fase 3 (aditivo): cartões de crédito. Faturas são DERIVADAS, nunca guardadas. */
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardPayments: CardPayment[];
  settings: AppSettings;
}

export interface AppSettings {
  /** ISO 4217. Preferência ao nível da app; no futuro passa a ser por espaço financeiro. */
  mainCurrency?: string | undefined;
}

export interface CreditCard {
  id: string;
  name: string;
  institution?: string | undefined;
  /** ISO 4217 */
  currency: string;
  limit: number;
  /** Dia de fecho da fatura (1–31; ajustado ao último dia em meses curtos). */
  closingDay: number;
  /** Dia de vencimento (1–31; ajustado ao último dia em meses curtos). */
  dueDay: number;
  /** Conta bancária habitual para pagar a fatura. */
  accountId?: string | undefined;
  active: boolean;
  notes?: string | undefined;
  createdAt: string;
}

export interface CardPurchase {
  id: string;
  cardId: string;
  description: string;
  /** Valor total da compra (consumo na data da compra). */
  amount: number;
  /** ISO 4217 — igual à moeda do cartão nesta versão. */
  currency: string;
  date: string;
  categoryId?: string | undefined;
  /** Nº de prestações (1 = pagamento único). */
  installments: number;
  notes?: string | undefined;
  createdAt: string;
}

/** Pagamento (total ou parcial) de uma fatura: liquidação de dívida, NÃO é consumo. */
export interface CardPayment {
  id: string;
  cardId: string;
  /** `${cardId}:${YYYY-MM}` (mês de fecho da fatura). */
  statementId: string;
  date: string;
  accountId: string;
  amount: number;
  notes?: string | undefined;
  createdAt: string;
}

export const emptyData = (): FinanceData => ({
  version: 1,
  accounts: [],
  categories: [],
  movements: [],
  receivables: [],
  people: [],
  plans: {},
  creditCards: [],
  cardPurchases: [],
  cardPayments: [],
  settings: {},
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
