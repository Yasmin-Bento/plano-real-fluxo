import { describe, expect, it } from "vitest";
import { emptyData, emptyPlan, type FinanceData, type Movement } from "@/finance/types";
import { freeToSpendBreakdown, moneyNow, monthCashView, planSummary } from "@/finance/engine";

const today = "2026-10-17";
function fixture(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b", name: "Banco", type: "bank", initialBalance: 1000, createdAt: "" }, { id: "w", name: "Wise", type: "bank", initialBalance: 0, createdAt: "" });
  d.plans["2026-10"] = { ...emptyPlan("2026-10"), incomes: [{ id: "salary", description: "Salário", amount: 1400, date: "2026-10-31" }], expenses: [{ id: "rent", description: "Renda", amount: 300, date: "2026-10-20" }], reserved: 100, personalBudget: 50 };
  return d;
}
function movement(d: FinanceData, type: Movement["type"], amount: number, extra: Partial<Movement> = {}) {
  d.movements.push({ id: String(d.movements.length), type, amount, accountId: "b", date: "2026-10-10", description: "Registo", createdAt: "", ...extra });
}
const summary = (d: FinanceData, month = "2026-10") => planSummary(d, month, today);

describe("resumo financeiro integrado", () => {
  it("separa entradas realizadas das ainda previstas", () => {
    const d = fixture(); movement(d, "income", 200);
    expect(summary(d).realizedIncome).toBe(200);
    expect(summary(d).expectedIncome).toBe(1400);
  });
  it("separa pagamentos reais e compromissos pendentes", () => {
    const d = fixture(); movement(d, "expense", 80);
    expect(summary(d).realizedPayments).toBe(80);
    expect(summary(d).pendingCommitments).toBe(300);
  });
  it("realizar despesa mantém o vínculo e conta apenas o valor real", () => {
    const d = fixture(); movement(d, "expense", 280, { plannedItemId: "rent" });
    expect(summary(d).pendingCommitments).toBe(0);
    expect(summary(d).realizedPayments).toBe(280);
    expect(summary(d).expectedEndingPosition).toBe(2120);
    expect(d.plans["2026-10"]?.expenses).toHaveLength(1);
  });
  it("receita recebida deixa de ser prevista sem duplicação", () => {
    const d = fixture(); movement(d, "income", 1400, { plannedItemId: "salary", date: "2026-10-31" });
    expect(summary(d).expectedIncome).toBe(0);
    expect(summary(d).realizedIncome).toBe(1400);
    expect(summary(d).expectedEndingPosition).toBe(2100);
  });
  it("empréstimos e devoluções são caixa, não consumo", () => {
    const d = fixture(); movement(d, "loan", 400); movement(d, "repayment", 150);
    expect(summary(d).realizedIncome).toBe(150);
    expect(summary(d).realizedPayments).toBe(400);
    expect(summary(d).actualCash).toBe(750);
  });
  it("transferências internas não alteram entradas nem saídas", () => {
    const d = fixture(); movement(d, "transfer", 500, { fromAccountId: "b", toAccountId: "w" });
    expect(summary(d).realizedIncome).toBe(0);
    expect(summary(d).realizedPayments).toBe(0);
    expect(summary(d).actualCash).toBe(1000);
  });
  it("compras no cartão não reduzem caixa; pagamentos parciais reduzem a obrigação", () => {
    const d = fixture();
    d.creditCards.push({ id: "c", name: "Visa", currency: "EUR", limit: 2000, closingDay: 5, dueDay: 20, accountId: "b", active: true, createdAt: "" });
    d.cardPurchases.push({ id: "p", cardId: "c", description: "Compra", amount: 100, currency: "EUR", installments: 1, date: "2026-10-02", createdAt: "" });
    expect(summary(d).actualCash).toBe(1000);
    expect(summary(d).pendingCommitments).toBe(400);
    d.cardPayments.push({ id: "pay", cardId: "c", statementId: "c:2026-10", amount: 40, date: "2026-10-15", accountId: "b", createdAt: "" });
    expect(summary(d).actualCash).toBe(960);
    expect(summary(d).realizedPayments).toBe(40);
    expect(summary(d).pendingCommitments).toBe(360);
    expect(summary(d).expectedEndingPosition).toBe(2000);
  });
  it("metas reservam dinheiro sem reduzir ativos ou fecho", () => {
    const d = fixture();
    d.goals.push({ id: "g", name: "Meta", targetAmount: 1000, currency: "EUR", priority: 1, status: "active", createdAt: "" });
    d.jarMovements.push({ id: "j", goalId: "g", direction: "deposit", amount: 200, accountId: "b", date: "2026-10-05", createdAt: "" });
    expect(summary(d).reserved).toBe(300);
    expect(summary(d).actualCash).toBe(1000);
    expect(summary(d).expectedEndingPosition).toBe(2100);
    expect(summary(d).freeToSpend).toBe(400);
    expect(summary(d).projectedFreeToSpend).toBe(1800);
  });
  it("Livre agora não inclui receitas futuras e reconcilia com Dashboard", () => {
    const d = fixture();
    expect(summary(d).freeToSpend).toBe(600);
    expect(summary(d).projectedFreeToSpend).toBe(2000);
    expect(summary(d).freeToSpend).toBe(freeToSpendBreakdown(d, today).availableNow);
    expect(summary(d).expectedEndingPosition).toBe(monthCashView(d, "2026-10", today).projectedEnd);
    expect(summary(d).actualCash).toBe(moneyNow(d).total);
  });
  it("histórico mostra só realidade e salário transita sem receita artificial", () => {
    const d = fixture(); movement(d, "income", 900, { date: "2026-09-30" });
    d.plans["2026-09"] = { ...emptyPlan("2026-09"), incomes: [{ id: "old", description: "Não recebido", amount: 800 }], expenses: [{ id: "old-e", description: "Não pago", amount: 40 }] };
    expect(summary(d, "2026-09").expectedIncome).toBe(0);
    expect(summary(d, "2026-09").pendingCommitments).toBe(0);
    expect(summary(d).openingPosition).toBe(1900);
    expect(summary(d).realizedIncome).toBe(0);
  });
  it("futuro abre com fecho previsto anterior, sem repetir atrasos", () => {
    const d = fixture();
    d.plans["2026-11"] = { ...emptyPlan("2026-11"), expenses: [{ id: "nov", description: "Novembro", amount: 100 }] };
    expect(summary(d, "2026-11").openingPosition).toBe(2100);
    expect(summary(d, "2026-11").expectedEndingPosition).toBe(2000);
    expect(monthCashView(d, "2026-11", today).projectedEnd).toBe(2000);
    movement(d, "expense", 70, { date: "2026-09-20" });
    expect(summary(d, "2026-11").openingPosition).toBe(2030);
  });
  it("obrigações vencidas continuam pendentes, não são pagas pela data", () => {
    const d = fixture(); const plan = d.plans["2026-10"]; if (!plan) throw new Error("Plano em falta");
    plan.expenses = [{ id: "rent", description: "Renda", amount: 300, date: "2026-10-01" }];
    expect(summary(d).pendingCommitments).toBe(300);
    expect(summary(d).realizedPayments).toBe(0);
  });
  it("cálculos não alteram os registos existentes", () => {
    const d = fixture(); const before = JSON.stringify(d);
    summary(d); summary(d, "2026-11"); freeToSpendBreakdown(d, today);
    expect(JSON.stringify(d)).toBe(before);
  });
});