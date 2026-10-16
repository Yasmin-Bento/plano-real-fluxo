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
import { accountBalance, receivableViews } from "./engine";
import { round2, todayISO } from "./format";
import type { FinanceData } from "./types";
import { emptyData } from "./types";

export const BACKUP_FORMAT = "financas-backup";
export const BACKUP_VERSION = 1;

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
    },
    data,
  };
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
  const issues: IntegrityIssue[] = [];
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
        p.expenses.some((e) => e.id === m.plannedItemId),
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
    if (!hasLoanMov)
      warn(`O empréstimo "${r.description}" não tem um movimento de saída associado.`);
  }

  // Planeamento.
  for (const plan of Object.values(data.plans)) {
    for (const e of plan.expenses) {
      if (e.movementId && !movIds.has(e.movementId))
        warn(`O item planeado "${e.description}" (${plan.month}) refere um movimento inexistente.`);
      if (e.categoryId && !data.categories.some((c) => c.id === e.categoryId))
        warn(`O item planeado "${e.description}" (${plan.month}) refere uma categoria inexistente.`);
    }
    if (plan.reserved < 0) warn(`O valor reservado de ${plan.month} é negativo.`);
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
    Object.values(data.plans).reduce((s, p) => s + p.incomes.length + p.expenses.length, 0);
  return { bytes, records };
}

/** Utilitário de arredondamento reexportado para a UI de integridade. */
export { round2 };
