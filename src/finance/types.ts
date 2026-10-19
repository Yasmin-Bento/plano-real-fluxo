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
  categoryId?: string | undefined;
  accountId?: string | undefined;
  notes?: string | undefined;
  movementId?: string | undefined;
}

export interface PlannedExpense {
  id: string;
  description: string;
  amount: number;
  date?: string | undefined;
  categoryId?: string | undefined;
  accountId?: string | undefined;
  notes?: string | undefined;
  /** Movimento real criado quando foi marcado como realizado. */
  movementId?: string | undefined;
  /** Financiamento explícito pelo jarro desta meta; ausência = dinheiro livre. */
  goalId?: string | undefined;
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
  /** Fase 3b (aditivo): assinaturas, metas e jarros virtuais. */
  subscriptions: Subscription[];
  subscriptionPayments: SubscriptionPayment[];
  goals: Goal[];
  jarMovements: JarMovement[];
  settings: AppSettings;
}

/** Taxa de câmbio guardada em cache: 1 unidade de `from` = rate unidades de `to`. */
export interface CachedRate {
  rate: number;
  /** Ex.: "referência (open.er-api.com)" ou "manual". */
  source: string;
  updatedAt: string;
}

export interface AppSettings {
  /** ISO 4217. Preferência ao nível da app; no futuro passa a ser por espaço financeiro. */
  mainCurrency?: string | undefined;
  /** Cache de taxas de referência, chave `${FROM}_${TO}`. Nunca reescreve registos. */
  rates?: Record<string, CachedRate> | undefined;
}

/* ------------------------------------------------------ assinaturas ------- */

export type SubscriptionFrequency = "monthly" | "quarterly" | "yearly";
export type SubscriptionPaymentMethod = "debit" | "direct_debit" | "credit_card";
export type SubscriptionStatus = "active" | "paused" | "canceled";
/** Quem suportou economicamente o custo de uma ocorrência. */
export type CostResponsibility = "self" | "other" | "reimbursable";

export interface Subscription {
  id: string;
  name: string;
  description?: string | undefined;
  /** Valor na moeda original. */
  amount: number;
  /** ISO 4217. */
  currency: string;
  frequency: SubscriptionFrequency;
  /** Dia de cobrança (1–31; ajustado ao último dia em meses curtos). */
  billingDay: number;
  startDate: string;
  endDate?: string | undefined;
  categoryId?: string | undefined;
  paymentMethod: SubscriptionPaymentMethod;
  /** Obrigatório para debit / direct_debit. */
  accountId?: string | undefined;
  /** Obrigatório para credit_card. */
  cardId?: string | undefined;
  /** Instituição preferida para a taxa (ex.: "Wise"); informativo. */
  rateProvider?: string | undefined;
  /** Taxa manual: 1 unidade da moeda da assinatura = manualRate da moeda principal. */
  manualRate?: number | undefined;
  status: SubscriptionStatus;
  notes?: string | undefined;
  createdAt: string;
}

/** Confirmação de uma ocorrência de assinatura. Ocorrências futuras são previsões. */
export interface SubscriptionPayment {
  id: string;
  subscriptionId: string;
  /** Data de cobrança prevista (chave estável da ocorrência, evita duplicados). */
  occurrenceDate: string;
  /** Data real do pagamento. */
  date: string;
  /** Valor real na moeda original. */
  amount: number;
  currency: string;
  /** Valor real na moeda principal (quando diferente). */
  amountMain?: number | undefined;
  responsibility: CostResponsibility;
  /** Movimento de despesa criado (débito / débito direto). */
  movementId?: string | undefined;
  /** Compra no cartão criada (credit_card). */
  cardPurchaseId?: string | undefined;
  /** A receber criado quando responsibility === "reimbursable". */
  receivableId?: string | undefined;
  notes?: string | undefined;
  createdAt: string;
}

/* ---------------------------------------------------------- metas --------- */

export type GoalStatus = "active" | "paused" | "completed";

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  /** ISO 4217. */
  currency: string;
  deadline?: string | undefined;
  /** 1 = alta, 2 = média, 3 = baixa. */
  priority: number;
  /** Conta/instituição associada ao jarro virtual (ex.: Wise). */
  accountId?: string | undefined;
  status: GoalStatus;
  notes?: string | undefined;
  createdAt: string;
  startingMonth?: string | undefined;
  /** Plano aprovado, canónico; Planeamento lê os mesmos registos. */
  reservations?: GoalReservation[] | undefined;
}

export interface GoalReservation {
  id: string;
  month: string;
  amount: number;
  jarMovementId?: string | undefined;
}

/**
 * Movimento de jarro virtual: NÃO altera saldos de contas.
 * O dinheiro continua na conta; o jarro apenas o marca como reservado.
 */
export interface JarMovement {
  id: string;
  goalId: string;
  direction: "deposit" | "withdraw";
  date: string;
  amount: number;
  accountId: string;
  notes?: string | undefined;
  createdAt: string;
  reservationId?: string | undefined;
  /** Levantamento atómico que financia uma despesa real. */
  expenseMovementId?: string | undefined;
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
  subscriptions: [],
  subscriptionPayments: [],
  goals: [],
  jarMovements: [],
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

export const SUBSCRIPTION_FREQUENCY_LABELS: Record<SubscriptionFrequency, string> = {
  monthly: "Mensal",
  quarterly: "Trimestral",
  yearly: "Anual",
};

export const SUBSCRIPTION_METHOD_LABELS: Record<SubscriptionPaymentMethod, string> = {
  debit: "Cartão de débito",
  direct_debit: "Débito direto",
  credit_card: "Cartão de crédito",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: "Ativa",
  paused: "Em pausa",
  canceled: "Cancelada",
};

export const COST_RESPONSIBILITY_LABELS: Record<CostResponsibility, string> = {
  self: "Eu",
  other: "Outra pessoa",
  reimbursable: "Eu, mas vou receber reembolso",
};

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "Ativa",
  paused: "Em pausa",
  completed: "Concluída",
};

export const GOAL_PRIORITY_LABELS: Record<number, string> = {
  1: "Alta",
  2: "Média",
  3: "Baixa",
};
