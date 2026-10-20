/**
 * Cópias de segurança, restauro e verificação de integridade.
 *
 * Regras de ouro:
 * - NUNCA altera dados por si só: a verificação é só de leitura e a
 *   importação só acontece depois de validação completa e confirmação
 *   explícita do utilizador (feita na UI).
 * - O backup inclui TODOS os dados persistentes (objeto FinanceData inteiro),
 *   nunca apenas registos filtrados.
 * - Nenhuma fórmula financeira é recriada aqui: os cálculos vêm do engine.
 */
import { accountBalance, accountsWithBalances, cardStatements, carryoverSeries, installmentSchedule, jarBalance, moneyNow, receivableViews } from "./engine";
import { round2, todayISO } from "./format";
import type { FinanceData } from "./types";
import { emptyData } from "./types";

export const BACKUP_FORMAT = "financas-backup";
/** v3 (fase 3b): inclui assinaturas, pagamentos de assinaturas, metas e jarros. v1/v2 continuam aceites. */
export const BACKUP_VERSION = 4;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  backupVersion: number;
  schemaVersion: number;
  exportedAt: string;
  counts: {
    accounts: number;
    categories: number;
    movements: number;
    receivables: number;
    people: number;
    plans: number;
    creditCards?: number;
    cardPurchases?: number;
    cardPayments?: number;
    subscriptions?: number;
    subscriptionPayments?: number;
    goals?: number;
    jarMovements?: number;
    goalReservations?: number;
  };
  data: FinanceData;
}

/** Constrói o objeto de backup completo a partir dos dados atuais. */
export function buildBackup(data: FinanceData): BackupFile {
  return {
    format: BACKUP_FORMAT,
    backupVersion: BACKUP_VERSION,
    schemaVersion: data.version,
    exportedAt: new Date().toISOString(),
    counts: {
      accounts: data.accounts.length,
      categories: data.categories.length,
      movements: data.movements.length,
      receivables: data.receivables.length,
      people: data.people.length,
      plans: Object.keys(data.plans).length,
      creditCards: (data.creditCards ?? []).length,
      cardPurchases: (data.cardPurchases ?? []).length,
      cardPayments: (data.cardPayments ?? []).length,
      subscriptions: (data.subscriptions ?? []).length,
      subscriptionPayments: (data.subscriptionPayments ?? []).length,
      goals: (data.goals ?? []).length,
      jarMovements: (data.jarMovements ?? []).length,
      goalReservations: data.goals.reduce((sum, g) => sum + (g.reservations?.length ?? 0), 0),
    },
    data,
  };
}

export function backupFilename(): string {
  return `finance-backup-${todayISO()}.json`;
}

/* ------------------------------------------------------------ validação --- */

export interface BackupValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** Resumo para mostrar ao utilizador antes de confirmar. */
  summary?: BackupFile["counts"] & { exportedAt: string; schemaVersion: number };
  data?: FinanceData;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Valida um ficheiro de backup sem tocar nos dados atuais.
 * Verifica estrutura, versão, referências e identificadores duplicados.
 */
export function validateBackup(raw: string): BackupValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ["O ficheiro não é um JSON válido."], warnings };
  }
  if (!isObj(parsed)) {
    return { ok: false, errors: ["O ficheiro não tem a estrutura de um backup."], warnings };
  }
  if (parsed["format"] !== BACKUP_FORMAT) {
    return {
      ok: false,
      errors: ["Este ficheiro não foi criado por esta aplicação (formato desconhecido)."],
      warnings,
    };
  }
  if (typeof parsed["backupVersion"] !== "number" || parsed["backupVersion"] > BACKUP_VERSION) {
    return {
      ok: false,
      errors: [
        `Versão de backup não suportada (${String(parsed["backupVersion"])}). Atualize a aplicação.`,
      ],
      warnings,
    };
  }
  const d = parsed["data"];
  if (!isObj(d)) {
    return { ok: false, errors: ["O backup não contém dados financeiros."], warnings };
  }
  for (const key of ["accounts", "categories", "movements", "receivables", "people"] as const) {
    if (!Array.isArray(d[key])) errors.push(`Falta a lista de ${key} no backup.`);
  }
  if (!isObj(d["plans"])) errors.push("Falta o planeamento (plans) no backup.");
  if (errors.length) return { ok: false, errors, warnings };

  const data = { ...emptyData(), ...(d as unknown as FinanceData) };

  // Identificadores duplicados.
  const dupCheck = (label: string, ids: (string | undefined)[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (!id) continue;
      if (seen.has(id)) errors.push(`Identificador duplicado em ${label}: ${id}`);
      seen.add(id);
    }
  };
  dupCheck("contas", data.accounts.map((a) => a.id));
  dupCheck("categorias", data.categories.map((c) => c.id));
  dupCheck("movimentos", data.movements.map((m) => m.id));
  dupCheck("empréstimos", data.receivables.map((r) => r.id));
  dupCheck("pessoas", data.people.map((p) => p.id));

  // Referências.
  const accIds = new Set(data.accounts.map((a) => a.id));
  const catIds = new Set(data.categories.map((c) => c.id));
  const personIds = new Set(data.people.map((p) => p.id));
  const recIds = new Set(data.receivables.map((r) => r.id));

  for (const a of data.accounts) {
    if (a.parentId && !accIds.has(a.parentId))
      errors.push(`A conta "${a.name}" pertence a uma conta bancária que não existe no backup.`);
  }
  for (const m of data.movements) {
    if (m.accountId && !accIds.has(m.accountId))
      errors.push(`O movimento "${m.description}" refere uma conta inexistente.`);
    if (m.fromAccountId && !accIds.has(m.fromAccountId))
      errors.push(`A transferência "${m.description}" tem conta de origem inexistente.`);
    if (m.toAccountId && !accIds.has(m.toAccountId))
      errors.push(`A transferência "${m.description}" tem conta de destino inexistente.`);
    if (m.categoryId && !catIds.has(m.categoryId))
      warnings.push(`O movimento "${m.description}" refere uma categoria inexistente.`);
    if (m.receivableId && !recIds.has(m.receivableId))
      errors.push(`O movimento "${m.description}" refere um empréstimo inexistente.`);
  }
  for (const r of data.receivables) {
    if (!accIds.has(r.accountId))
      errors.push(`O empréstimo "${r.description}" refere uma conta inexistente.`);
    if (r.personId && !personIds.has(r.personId))
      errors.push(`O empréstimo "${r.description}" refere uma pessoa inexistente.`);
  }

  // Fase 3: cartões (opcionais em backups v1).
  for (const key of ["creditCards", "cardPurchases", "cardPayments"] as const) {
    if (d[key] !== undefined && !Array.isArray(d[key])) errors.push(`A lista ${key} do backup é inválida.`);
  }
  const cards = Array.isArray(data.creditCards) ? data.creditCards : [];
  const purchases = Array.isArray(data.cardPurchases) ? data.cardPurchases : [];
  const payments = Array.isArray(data.cardPayments) ? data.cardPayments : [];
  dupCheck("cartões", cards.map((c) => c.id));
  dupCheck("compras no cartão", purchases.map((p) => p.id));
  dupCheck("pagamentos de faturas", payments.map((p) => p.id));
  const cardIds = new Set(cards.map((c) => c.id));
  for (const c of cards)
    if (c.accountId && !accIds.has(c.accountId))
      errors.push(`O cartão "${c.name}" refere uma conta de pagamento inexistente.`);
  for (const p of purchases)
    if (!cardIds.has(p.cardId)) errors.push(`A compra "${p.description}" refere um cartão inexistente.`);
  for (const p of payments) {
    if (!cardIds.has(p.cardId)) errors.push("Um pagamento de fatura refere um cartão inexistente.");
    if (!accIds.has(p.accountId)) errors.push("Um pagamento de fatura refere uma conta inexistente.");
    if (!p.statementId?.startsWith(`${p.cardId}:`)) errors.push("Um pagamento de fatura tem uma fatura inválida.");
  }

  // Fase 3b: assinaturas, metas e jarros (opcionais em backups v1/v2).
  for (const key of ["subscriptions", "subscriptionPayments", "goals", "jarMovements"] as const) {
    if (d[key] !== undefined && !Array.isArray(d[key])) errors.push(`A lista ${key} do backup é inválida.`);
  }
  const subs = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  const subPays = Array.isArray(data.subscriptionPayments) ? data.subscriptionPayments : [];
  const goals = Array.isArray(data.goals) ? data.goals : [];
  const jars = Array.isArray(data.jarMovements) ? data.jarMovements : [];
  dupCheck("assinaturas", subs.map((s) => s.id));
  dupCheck("pagamentos de assinaturas", subPays.map((p) => p.id));
  dupCheck("metas", goals.map((g) => g.id));
  dupCheck("movimentos de jarro", jars.map((j) => j.id));
  const subIds = new Set(subs.map((s) => s.id));
  const goalIds = new Set(goals.map((g) => g.id));
  const movIdsB = new Set(data.movements.map((m) => m.id));
  const purchaseIds = new Set(purchases.map((p) => p.id));
  for (const s of subs) {
    if (s.accountId && !accIds.has(s.accountId))
      errors.push(`A assinatura "${s.name}" refere uma conta inexistente.`);
    if (s.cardId && !cardIds.has(s.cardId))
      errors.push(`A assinatura "${s.name}" refere um cartão inexistente.`);
  }
  const occSeen = new Set<string>();
  for (const p of subPays) {
    if (!subIds.has(p.subscriptionId))
      errors.push("Um pagamento de assinatura refere uma assinatura inexistente.");
    const occKey = `${p.subscriptionId}:${p.occurrenceDate}`;
    if (occSeen.has(occKey))
      errors.push("Há pagamentos duplicados para a mesma ocorrência de uma assinatura.");
    occSeen.add(occKey);
    if (p.movementId && !movIdsB.has(p.movementId))
      errors.push("Um pagamento de assinatura refere um movimento inexistente.");
    if (p.cardPurchaseId && !purchaseIds.has(p.cardPurchaseId))
      errors.push("Um pagamento de assinatura refere uma compra no cartão inexistente.");
    if (p.receivableId && !recIds.has(p.receivableId))
      errors.push("Um pagamento de assinatura refere um A Receber inexistente.");
  }
  for (const g of goals) {
    if (!(g.targetAmount > 0)) errors.push(`A meta "${g.name}" tem um objetivo inválido.`);
    if (g.accountId && !accIds.has(g.accountId))
      errors.push(`A meta "${g.name}" refere uma conta inexistente.`);
  }
  for (const j of jars) {
    if (!goalIds.has(j.goalId)) errors.push("Um movimento de jarro refere uma meta inexistente.");
    if (!accIds.has(j.accountId)) errors.push("Um movimento de jarro refere uma conta inexistente.");
    if (!(j.amount > 0)) errors.push("Um movimento de jarro tem um valor inválido.");
  }

  errors.push(...goalLinkErrors(data));
  if (errors.length) return { ok: false, errors, warnings };

  return {
    ok: true,
    errors,
    warnings,
    summary: {
      exportedAt: typeof parsed["exportedAt"] === "string" ? parsed["exportedAt"] : "desconhecida",
      schemaVersion: typeof parsed["schemaVersion"] === "number" ? parsed["schemaVersion"] : 1,
      accounts: data.accounts.length,
      categories: data.categories.length,
      movements: data.movements.length,
      receivables: data.receivables.length,
      people: data.people.length,
      plans: Object.keys(data.plans).length,
      creditCards: (data.creditCards ?? []).length,
      cardPurchases: (data.cardPurchases ?? []).length,
      cardPayments: (data.cardPayments ?? []).length,
      subscriptions: (data.subscriptions ?? []).length,
      subscriptionPayments: (data.subscriptionPayments ?? []).length,
      goals: (data.goals ?? []).length,
      jarMovements: (data.jarMovements ?? []).length,
      goalReservations: data.goals.reduce((sum, g) => sum + (g.reservations?.length ?? 0), 0),
    },
    data,
  };
}

/** Validate additive links before restore and in read-only integrity checks. */
function goalLinkErrors(data: FinanceData): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const goal of data.goals ?? []) {
    if (goal.reservations !== undefined && !Array.isArray(goal.reservations)) { errors.push("Plano de reservas inválido."); continue; }
    const months = new Set<string>();
    for (const entry of goal.reservations ?? []) {
      if (!entry || !entry.id || seen.has(entry.id) || months.has(entry.month)) { errors.push("Reserva planeada duplicada ou inválida."); continue; }
      seen.add(entry.id); months.add(entry.month);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(entry.month) || !Number.isFinite(entry.amount) || entry.amount < 0) errors.push("Mês ou valor de reserva planeada inválido.");
      if (entry.jarMovementId) {
        const j = data.jarMovements.find((j) => j.id === entry.jarMovementId);
        if (!j || j.goalId !== goal.id || j.reservationId !== entry.id || j.direction !== "deposit") errors.push("Reserva planeada com ligação inválida ao jarro.");
      }
    }
  }
  const expenseLinks = new Set<string>();
  for (const j of data.jarMovements ?? []) {
    if (j.reservationId) {
      const goal = data.goals.find((g) => g.id === j.goalId);
      if (!Array.isArray(goal?.reservations) || !goal.reservations.some((r) => r.id === j.reservationId && r.jarMovementId === j.id)) errors.push("Movimento do jarro com reserva planeada inexistente.");
    }
    if (j.expenseMovementId) {
      const m = data.movements.find((m) => m.id === j.expenseMovementId);
      const item = Object.values(data.plans).flatMap((p) => p.expenses).find((e) => e.movementId === m?.id && e.id === m?.plannedItemId);
      if (!m || m.type !== "expense" || !item || item.goalId !== j.goalId || j.direction !== "withdraw" || j.accountId !== m.accountId || j.date !== m.date || j.amount > m.amount || expenseLinks.has(j.expenseMovementId)) errors.push("Pagamento financiado por meta com ligação inválida ou duplicada.");
      expenseLinks.add(j.expenseMovementId);
    }
  }
  for (const p of Object.values(data.plans)) for (const e of p.expenses) {
    if (e.goalId && !data.goals.some((g) => g.id === e.goalId)) errors.push("Despesa planeada ligada a uma meta inexistente.");
  }
  for (const g of data.goals ?? []) for (const date of new Set(data.jarMovements.filter((j) => j.goalId === g.id).map((j) => j.date))) {
    if (jarBalance(data, g.id, date + "~") < -0.005) errors.push("Reserva de meta negativa numa data histórica.");
  }
  return errors;
}

/* ---------------------------------------------------------- integridade --- */

export interface IntegrityIssue {
  severity: "erro" | "aviso";
  message: string;
}

export interface IntegrityReport {
  issues: IntegrityIssue[];
  checkedAt: string;
  counts: BackupFile["counts"];
}

/**
 * Verificação de integridade — SÓ LEITURA. Nunca modifica registos.
 */
export function checkIntegrity(data: FinanceData, today: string): IntegrityReport {
  const issues: IntegrityIssue[] = goalLinkErrors(data).map((message) => ({ severity: "erro", message }));
  const err = (message: string) => issues.push({ severity: "erro", message });
  const warn = (message: string) => issues.push({ severity: "aviso", message });

  const accIds = new Set(data.accounts.map((a) => a.id));
  const personIds = new Set(data.people.map((p) => p.id));
  const recIds = new Set(data.receivables.map((r) => r.id));
  const movIds = new Set(data.movements.map((m) => m.id));

  // Identificadores duplicados.
  const dup = (label: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) err(`Identificador duplicado em ${label}.`);
      seen.add(id);
    }
  };
  dup("contas", data.accounts.map((a) => a.id));
  dup("movimentos", data.movements.map((m) => m.id));
  dup("empréstimos", data.receivables.map((r) => r.id));
  dup("pessoas", data.people.map((p) => p.id));

  // Contas e cofrinhos.
  for (const a of data.accounts) {
    if (!Number.isFinite(a.initialBalance))
      err(`A conta "${a.name}" tem um saldo inicial inválido.`);
    if (a.type === "pocket" && (!a.parentId || !accIds.has(a.parentId)))
      err(`O cofrinho "${a.name}" não está ligado a uma conta bancária válida.`);
    const b = accountBalance(a, data.movements, undefined, data.cardPayments ?? []);
    if (!Number.isFinite(b)) err(`Não foi possível calcular o saldo da conta "${a.name}".`);
  }

  // Movimentos.
  for (const m of data.movements) {
    if (!(m.amount > 0)) err(`O movimento "${m.description}" tem um valor inválido.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date))
      err(`O movimento "${m.description}" tem uma data inválida.`);
    if (m.type === "transfer") {
      if (!m.fromAccountId || !m.toAccountId)
        err(`A transferência "${m.description}" não tem as duas contas definidas.`);
      else {
        if (!accIds.has(m.fromAccountId))
          err(`A transferência "${m.description}" tem conta de origem inexistente.`);
        if (!accIds.has(m.toAccountId))
          err(`A transferência "${m.description}" tem conta de destino inexistente.`);
        if (m.fromAccountId === m.toAccountId)
          err(`A transferência "${m.description}" tem origem e destino iguais.`);
      }
    } else if (m.accountId && !accIds.has(m.accountId)) {
      err(`O movimento "${m.description}" refere uma conta inexistente.`);
    }
    if ((m.type === "loan" || m.type === "repayment") && (!m.receivableId || !recIds.has(m.receivableId)))
      err(`O movimento "${m.description}" não está ligado a um empréstimo válido.`);
    if (m.plannedItemId) {
      const found = Object.values(data.plans).some((p) =>
        [...p.incomes, ...p.expenses].some((e) => e.id === m.plannedItemId),
      );
      if (!found) warn(`O movimento "${m.description}" refere um item planeado que já não existe.`);
    }
  }

  // Empréstimos e devoluções.
  const views = receivableViews(data, today);
  for (const r of views) {
    if (!accIds.has(r.accountId))
      err(`O empréstimo "${r.description}" refere uma conta inexistente.`);
    if (!r.personId || !personIds.has(r.personId))
      err(`O empréstimo "${r.description}" não está ligado a um perfil de pessoa.`);
    if (r.repaid > r.amount + 0.005)
      err(
        `O empréstimo "${r.description}" tem devoluções (${r.repaid.toFixed(2)} €) superiores ao valor emprestado (${r.amount.toFixed(2)} €).`,
      );
    if (r.remaining < -0.005)
      err(`O empréstimo "${r.description}" tem um valor em dívida negativo.`);
    const hasLoanMov = data.movements.some((m) => m.type === "loan" && m.receivableId === r.id);
    const fromSubscription = (data.subscriptionPayments ?? []).some((p) => p.receivableId === r.id);
    if (!hasLoanMov && !fromSubscription)
      warn(`O empréstimo "${r.description}" não tem um movimento de saída associado.`);
  }

  // Planeamento.
  for (const plan of Object.values(data.plans)) {
    for (const e of [...plan.incomes, ...plan.expenses]) {
      if (e.movementId && !movIds.has(e.movementId))
        warn(`O item planeado "${e.description}" (${plan.month}) refere um movimento inexistente.`);
      if (e.categoryId && !data.categories.some((c) => c.id === e.categoryId))
        warn(`O item planeado "${e.description}" (${plan.month}) refere uma categoria inexistente.`);
    }
    if (plan.reserved < 0) warn(`O valor reservado de ${plan.month} é negativo.`);
  }

  // Cartões de crédito.
  const cards = data.creditCards ?? [];
  const cardIds = new Set(cards.map((c) => c.id));
  dup("cartões", cards.map((c) => c.id));
  dup("compras no cartão", (data.cardPurchases ?? []).map((p) => p.id));
  dup("pagamentos de faturas", (data.cardPayments ?? []).map((p) => p.id));
  for (const p of data.cardPurchases ?? []) {
    const card = cards.find((c) => c.id === p.cardId);
    if (!card) {
      err(`A compra no cartão "${p.description}" refere um cartão inexistente.`);
      continue;
    }
    if (!(p.amount > 0)) err(`A compra no cartão "${p.description}" tem um valor inválido.`);
    if (!(p.installments >= 1)) err(`A compra no cartão "${p.description}" tem prestações inválidas.`);
    const sum = round2(installmentSchedule(card, p).reduce((s, i) => s + i.amount, 0));
    if (Math.abs(sum - p.amount) > 0.005)
      err(`As prestações da compra "${p.description}" não somam o valor total.`);
    if (p.currency !== card.currency)
      warn(`A compra "${p.description}" está numa moeda diferente da do cartão.`);
  }
  for (const p of data.cardPayments ?? []) {
    if (!cardIds.has(p.cardId)) err("Um pagamento de fatura refere um cartão inexistente.");
    if (!accIds.has(p.accountId)) err("Um pagamento de fatura refere uma conta inexistente.");
    if (!(p.amount > 0)) err("Um pagamento de fatura tem um valor inválido.");
  }
  for (const c of cards) {
    for (const st of cardStatements(data, c, today)) {
      if (st.paid > st.total + 0.005)
        err(`A fatura ${st.month} do cartão "${c.name}" tem pagamentos superiores ao total.`);
    }
  }

  // Assinaturas.
  const subs = data.subscriptions ?? [];
  const subIds = new Set(subs.map((s) => s.id));
  dup("assinaturas", subs.map((s) => s.id));
  dup("pagamentos de assinaturas", (data.subscriptionPayments ?? []).map((p) => p.id));
  for (const s of subs) {
    if (!(s.amount > 0)) err(`A assinatura "${s.name}" tem um valor inválido.`);
    if (s.accountId && !accIds.has(s.accountId))
      err(`A assinatura "${s.name}" refere uma conta inexistente.`);
    if (s.cardId && !cardIds.has(s.cardId))
      err(`A assinatura "${s.name}" refere um cartão inexistente.`);
  }
  const occSeen = new Set<string>();
  for (const p of data.subscriptionPayments ?? []) {
    if (!subIds.has(p.subscriptionId))
      err("Um pagamento de assinatura refere uma assinatura inexistente.");
    const occKey = `${p.subscriptionId}:${p.occurrenceDate}`;
    if (occSeen.has(occKey))
      err("Há pagamentos duplicados para a mesma ocorrência de uma assinatura.");
    occSeen.add(occKey);
    if (!(p.amount > 0)) err("Um pagamento de assinatura tem um valor inválido.");
    if (p.movementId && !movIds.has(p.movementId))
      err("Um pagamento de assinatura refere um movimento inexistente.");
    if (p.cardPurchaseId && !(data.cardPurchases ?? []).some((c) => c.id === p.cardPurchaseId))
      err("Um pagamento de assinatura refere uma compra no cartão inexistente.");
    if (p.receivableId && !recIds.has(p.receivableId))
      err("Um pagamento de assinatura refere um A Receber inexistente.");
  }

  // Metas e jarros virtuais.
  const goals = data.goals ?? [];
  const goalIds = new Set(goals.map((g) => g.id));
  dup("metas", goals.map((g) => g.id));
  dup("movimentos de jarro", (data.jarMovements ?? []).map((j) => j.id));
  for (const g of goals) {
    if (!(g.targetAmount > 0)) err(`A meta "${g.name}" tem um objetivo inválido.`);
    if (g.accountId && !accIds.has(g.accountId))
      err(`A meta "${g.name}" refere uma conta inexistente.`);
    if (jarBalance(data, g.id) < -0.005)
      err(`O jarro da meta "${g.name}" tem saldo negativo.`);
  }
  for (const j of data.jarMovements ?? []) {
    if (!goalIds.has(j.goalId)) err("Um movimento de jarro refere uma meta inexistente.");
    if (!accIds.has(j.accountId)) err("Um movimento de jarro refere uma conta inexistente.");
    if (!(j.amount > 0)) err("Um movimento de jarro tem um valor inválido.");
  }

  // Fase 4 — continuidade mensal (só leitura; saldos são sempre derivados).
  const allDates = [
    ...data.movements.map((m) => m.date),
    ...(data.cardPayments ?? []).map((p) => p.date),
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (allDates.length > 0) {
    const first = allDates.reduce((a, b) => (a < b ? a : b)).slice(0, 7);
    const last = today.slice(0, 7);
    const series = carryoverSeries(data, first, last > first ? last : first);
    for (let i = 1; i < series.length; i++) {
      const prev = series[i - 1]!;
      const cur = series[i]!;
      if (Math.abs(prev.closing - cur.carriedIn) > 0.005)
        err(`O saldo trazido para ${cur.month} não coincide com o fecho de ${prev.month}.`);
    }
  }
  // Saldos consolidados = soma dos saldos das contas.
  const liquidSum = accountsWithBalances(data)
    .filter((a) => a.type !== "restricted")
    .reduce((s, a) => s + a.balance, 0);
  if (Math.abs(liquidSum - moneyNow(data).total) > 0.01)
    err("O saldo consolidado não coincide com a soma das contas.");
  // Saldos iniciais mensais nunca são guardados como receitas.
  const carryLike = data.movements.filter(
    (m) => m.type === "income" && /saldo (trazido|transitado|do mês anterior)/i.test(m.description),
  );
  if (carryLike.length > 0)
    warn(
      `${carryLike.length} receita(s) parecem saldos trazidos do mês anterior — o saldo transita automaticamente; verifique se não estão duplicados.`,
    );
  // Possíveis pagamentos de fatura duplicados (mesma fatura, data, conta e valor).
  const payKeys = new Map<string, number>();
  for (const p of data.cardPayments ?? []) {
    const k = `${p.statementId}|${p.date}|${p.accountId}|${p.amount}`;
    payKeys.set(k, (payKeys.get(k) ?? 0) + 1);
  }
  for (const [k, n] of payKeys)
    if (n > 1) warn(`Possível pagamento de fatura duplicado (${n}×) em ${k.split("|")[1]}.`);
  // Jarros: o reservado numa conta não pode exceder o saldo dessa conta.
  const reservedByAcc = new Map<string, number>();
  for (const g of goals) {
    const b = Math.max(0, jarBalance(data, g.id));
    const accs = (data.jarMovements ?? []).filter((j) => j.goalId === g.id);
    const acc = g.accountId ?? accs[accs.length - 1]?.accountId;
    if (acc && b > 0) reservedByAcc.set(acc, (reservedByAcc.get(acc) ?? 0) + b);
  }
  for (const a of accountsWithBalances(data)) {
    const r = reservedByAcc.get(a.id) ?? 0;
    if (r > a.balance + 0.005)
      warn(`Reservado em metas na conta "${a.name}" é superior ao seu saldo — possível dupla reserva.`);
  }

  return {
    issues,
    checkedAt: new Date().toISOString(),
    counts: {
      accounts: data.accounts.length,
      categories: data.categories.length,
      movements: data.movements.length,
      receivables: data.receivables.length,
      people: data.people.length,
      plans: Object.keys(data.plans).length,
      creditCards: (data.creditCards ?? []).length,
      cardPurchases: (data.cardPurchases ?? []).length,
      cardPayments: (data.cardPayments ?? []).length,
      subscriptions: (data.subscriptions ?? []).length,
      subscriptionPayments: (data.subscriptionPayments ?? []).length,
      goals: (data.goals ?? []).length,
      jarMovements: (data.jarMovements ?? []).length,
      goalReservations: data.goals.reduce((sum, g) => sum + (g.reservations?.length ?? 0), 0),
    },
  };
}

/** Informação sobre o armazenamento local (só leitura). */
export function storageInfo(data: FinanceData): { bytes: number; records: number } {
  let bytes = 0;
  try {
    bytes = new Blob([JSON.stringify(data)]).size;
  } catch {
    bytes = JSON.stringify(data).length;
  }
  const records =
    data.accounts.length +
    data.categories.length +
    data.movements.length +
    data.receivables.length +
    data.people.length +
    (data.creditCards ?? []).length +
    (data.cardPurchases ?? []).length +
    (data.cardPayments ?? []).length +
    (data.subscriptions ?? []).length +
    (data.subscriptionPayments ?? []).length +
    (data.goals ?? []).length +
    data.goals.reduce((sum, g) => sum + (Array.isArray(g.reservations) ? g.reservations.length : 0), 0) +
    (data.jarMovements ?? []).length +
    Object.values(data.plans).reduce((s, p) => s + p.incomes.length + p.expenses.length, 0);
  return { bytes, records };
}

/** Utilitário de arredondamento reexportado para a UI de integridade. */
export { round2 };
