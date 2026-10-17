import { describe, expect, it } from "vitest";
import { freeToSpendBreakdown, monthCashView, pendingPlannedIncome } from "@/finance/engine";
import { emptyData, type FinanceData } from "@/finance/types";

function data(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b", name: "B", type: "bank", initialBalance: 0, createdAt: "" });
  d.accounts.push({ id: "w", name: "W", type: "bank", initialBalance: 0, createdAt: "" });
  // Receita real anterior no mês + transferência interna.
  d.movements.push({ id: "r", type: "income", description: "Extra", amount: 2000, date: "2026-10-02", accountId: "b", createdAt: "" });
  d.movements.push({ id: "t", type: "transfer", description: "T", amount: 500, date: "2026-10-03", fromAccountId: "b", toAccountId: "w", createdAt: "" });
  d.plans["2026-10"] = { month: "2026-10", incomes: [{ id: "sal", description: "Salário", amount: 1400, date: "2026-10-31" }], expenses: [], reserved: 0, personalBudget: 0 };
  d.plans["2026-11"] = { month: "2026-11", incomes: [{ id: "nov", description: "Salário", amount: 1500, date: "2026-11-30" }], expenses: [], reserved: 0, personalBudget: 0 };
  return d;
}

describe("entradas futuras partilhadas", () => {
  it("Previsões reconhece a mesma receita que Livre para gastar", () => {
    const d = data();
    const v = monthCashView(d, "2026-10", "2026-10-17");
    expect(freeToSpendBreakdown(d, "2026-10-17").expectedIncome).toBe(1400);
    expect(v.futureIn).toBe(1400);
    expect(v.accountsTotal).toBe(2000);
    expect(v.projectedEnd).toBe(3400);
  });

  it("meses posteriores e receitas confirmadas não são contadas", () => {
    const d = data();
    expect(pendingPlannedIncome(d, "2026-11", "2026-10-17")).toBe(1500);
    d.movements.push({ id: "c", type: "income", description: "Salário", amount: 1400, date: "2026-10-31", accountId: "b", plannedItemId: "sal", createdAt: "" });
    expect(monthCashView(d, "2026-10", "2026-10-17").futureIn).toBe(0);
  });
});
