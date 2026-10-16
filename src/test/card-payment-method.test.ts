import { describe, expect, it } from "vitest";
import {
  cardView,
  consumptionRows,
  monthCashView,
  moneyNow,
  planSummary,
} from "@/finance/engine";
import { emptyData, type FinanceData } from "@/finance/types";

const card = {
  id: "c1", name: "ISIC", currency: "EUR", limit: 500, closingDay: 25, dueDay: 5,
  accountId: "b1", active: true, createdAt: "",
};

function base(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b1", name: "Banco", type: "bank", initialBalance: 1000, createdAt: "" });
  d.creditCards.push(card);
  return d;
}

describe("despesa paga com cartão de crédito (Movimentações)", () => {
  it("compra no cartão não reduz o banco, aumenta a dívida e conta consumo uma vez", () => {
    const d = base();
    d.cardPurchases.push({
      id: "p1", cardId: "c1", description: "Livros", amount: 80, currency: "EUR",
      date: "2026-10-10", installments: 1, createdAt: "",
    });
    // Banco intocado; dívida e limite atualizados.
    expect(moneyNow(d).total).toBe(1000);
    const v = cardView(d, card, "2026-10-16");
    expect(v.debt).toBe(80);
    expect(v.available).toBe(420);
    expect(v.current?.total).toBe(80);
    // Consumo exatamente uma vez, na data da compra.
    const cons = consumptionRows(d, "2026-10-01", "2026-10-31");
    expect(cons.filter((r) => r.id === "p1")).toHaveLength(1);
    expect(cons.reduce((s, r) => s + r.amount, 0)).toBe(80);
    // Não é saída de caixa do mês.
    expect(monthCashView(d, "2026-10", "2026-10-16").expenses).toBe(0);
  });

  it("fatura aparece no planeamento como uma só obrigação consolidada", () => {
    const d = base();
    d.cardPurchases.push({ id: "p1", cardId: "c1", description: "A", amount: 200, currency: "EUR", date: "2026-10-01", installments: 1, createdAt: "" });
    d.cardPurchases.push({ id: "p2", cardId: "c1", description: "B", amount: 80, currency: "EUR", date: "2026-10-02", installments: 1, createdAt: "" });
    const s = planSummary(d, "2026-11", "2026-11");
    expect(s.cardStatementsDue).toBe(280);
    expect(s.pendingCommitments).toBe(280);
  });

  it("pagar a fatura reduz o banco uma vez e não é novo consumo; parcial funciona", () => {
    const d = base();
    d.cardPurchases.push({ id: "p1", cardId: "c1", description: "A", amount: 200, currency: "EUR", date: "2026-10-01", installments: 1, createdAt: "" });
    d.cardPayments.push({ id: "x1", cardId: "c1", statementId: "c1:2026-10", date: "2026-11-04", accountId: "b1", amount: 120, createdAt: "" });
    expect(moneyNow(d).total).toBe(880);
    const v = cardView(d, card, "2026-11-04");
    expect(v.debt).toBe(80);
    expect(v.statements[0]?.status).toBe("parcial");
    const nov = monthCashView(d, "2026-11", "2026-11-04");
    expect(nov.cardPaid).toBe(120);
    expect(nov.expenses).toBe(0);
    const cons = consumptionRows(d, "2026-11-01", "2026-11-30");
    expect(cons).toHaveLength(0);
  });
});
