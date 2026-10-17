import { describe, expect, it } from "vitest";
import { buildBackup } from "@/finance/backup";
import {
  cardView,
  consumptionRows,
  freeToSpendBreakdown,
  monthCashView,
  planSummary,
  statementsDueInMonth,
  subscriptionOccurrences,
  subscriptionPlanningLabel,
  upcomingPayments,
} from "@/finance/engine";
import { emptyData, type FinanceData, type Subscription } from "@/finance/types";

const card = { id: "c1", name: "ISIC", currency: "EUR", limit: 500, closingDay: 25, dueDay: 5, accountId: "b1", active: true, createdAt: "" };
const sub = (over: Partial<Subscription>): Subscription => ({
  id: "s", name: "Sub", amount: 10, currency: "EUR", frequency: "monthly", billingDay: 10,
  startDate: "2026-01-01", paymentMethod: "direct_debit", accountId: "b1", status: "active", createdAt: "", ...over,
});
function data(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b1", name: "CGD", type: "bank", initialBalance: 1000, createdAt: "" });
  d.creditCards.push(card);
  d.cardPurchases.push({ id: "p1", cardId: "c1", description: "Compra", amount: 130.66, currency: "EUR", date: "2026-10-01", installments: 1, createdAt: "" });
  d.subscriptions.push(
    sub({ id: "chat", name: "ChatGPT", amount: 18.7, billingDay: 20 }),
    sub({ id: "cloud", name: "iCloud", amount: 9.99, paymentMethod: "credit_card", accountId: undefined, cardId: "c1" }),
  );
  return d;
}

describe("assinaturas no cartão e faturas", () => {
  it("débito direto conta à parte; cartão entra só na fatura", () => {
    const d = data();
    const oct = planSummary(d, "2026-10", "2026-10");
    expect(oct.subscriptionForecast).toBe(18.7);
    expect(oct.cardStatementsDue).toBe(0);
    expect(oct.plannedCommitments).toBe(18.7);
    const nov = planSummary(d, "2026-11", "2026-10");
    expect(nov.cardStatementsDue).toBe(140.65);
    expect(nov.plannedCommitments).toBe(159.35);
    expect(statementsDueInMonth(d, "2026-11")[0]?.forecastAmount).toBe(9.99);
  });

  it("mantém informação visível e mostra o caminho financeiro", () => {
    const d = data();
    const list = subscriptionOccurrences(d, "2026-10-01", "2026-10-31");
    expect(list.map((o) => o.subscription.name)).toEqual(["iCloud", "ChatGPT"]);
    expect(subscriptionPlanningLabel(d, list[0]!)).toContain("Incluída na fatura ISIC");
    expect(subscriptionPlanningLabel(d, list[1]!)).toBe("Débito direto — CGD");
  });

  it("confirmação por cartão reutiliza a compra e não duplica", () => {
    const d = data();
    d.cardPurchases.push({ id: "subp", cardId: "c1", description: "Assinatura — iCloud", amount: 9.99, currency: "EUR", date: "2026-10-10", installments: 1, createdAt: "" });
    d.subscriptionPayments.push({ id: "pay", subscriptionId: "cloud", occurrenceDate: "2026-10-10", date: "2026-10-10", amount: 9.99, currency: "EUR", responsibility: "self", cardPurchaseId: "subp", createdAt: "" });
    expect(planSummary(d, "2026-11", "2026-10").cardStatementsDue).toBe(140.65);
    expect(cardView(d, card, "2026-10-16").debt).toBe(140.65);
    expect(consumptionRows(d, "2026-10-01", "2026-10-31").filter((r) => r.id === "subp")).toHaveLength(1);
    expect(monthCashView(d, "2026-10", "2026-10-16").accountsTotal).toBe(1000);
  });

  it("moeda estrangeira usa estimativa e dashboard não cria pagamento extra", () => {
    const d = data();
    d.subscriptions[1] = { ...d.subscriptions[1]!, amount: 40.9, currency: "BRL", manualRate: 0.16 };
    expect(planSummary(d, "2026-11", "2026-10").cardStatementsDue).toBe(137.20);
    const items = upcomingPayments(d, "2026-10-16", "2026-11-30", "2026-10-01");
    expect(items.filter((i) => i.description === "iCloud")).toHaveLength(0);
    expect(items.find((i) => i.kind === "card")?.amount).toBe(137.2);
    expect(freeToSpendBreakdown(d, "2026-10-16").obligations).toBe(18.7);
    expect(monthCashView(d, "2026-11", "2026-10-16").futureOut).toBe(159.10);
  });

  it("os registos existentes ficam intactos", () => {
    const d = data();
    const before = JSON.stringify(buildBackup(d));
    planSummary(d, "2026-11", "2026-10");
    upcomingPayments(d, "2026-10-16", "2026-11-30");
    expect(JSON.stringify(buildBackup(d))).toBe(before);
  });
});