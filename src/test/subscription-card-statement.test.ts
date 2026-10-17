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
  startDate: "2026-10-01", paymentMethod: "direct_debit", accountId: "b1", status: "active", createdAt: "", ...over,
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
    const [cloud, chat] = list;
    if (!cloud || !chat) throw new Error("Ocorrências em falta");
    expect(subscriptionPlanningLabel(d, cloud)).toContain("Incluída na fatura ISIC");
    expect(subscriptionPlanningLabel(d, chat)).toBe("Débito direto — CGD");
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
    const cloud = d.subscriptions[1];
    if (!cloud) throw new Error("Assinatura em falta");
    d.subscriptions[1] = { ...cloud, amount: 40.9, currency: "BRL", manualRate: 0.16 };
    expect(planSummary(d, "2026-11", "2026-10").cardStatementsDue).toBe(137.20);
    const items = upcomingPayments(d, "2026-10-16", "2026-11-30", "2026-10-01");
    expect(items.filter((i) => i.description === "iCloud")).toHaveLength(0);
    expect(items.find((i) => i.kind === "card")?.amount).toBe(137.2);
    expect(freeToSpendBreakdown(d, "2026-10-16").obligations).toBe(18.7);
    expect(monthCashView(d, "2026-11", "2026-10-16").futureOut).toBe(159.10);
  });

  it("os registos existentes ficam intactos", () => {
    const d = data();
    const before = JSON.stringify(buildBackup(d).data);
    planSummary(d, "2026-11", "2026-10");
    upcomingPayments(d, "2026-10-16", "2026-11-30");
    expect(JSON.stringify(buildBackup(d).data)).toBe(before);
  });

  it("compras depois do fecho vão para a fatura seguinte", () => {
    const d = data();
    const cloud = d.subscriptions[1];
    if (!cloud) throw new Error("Assinatura em falta");
    d.subscriptions[1] = { ...cloud, billingDay: 28 };
    expect(planSummary(d, "2026-11", "2026-10").cardStatementsDue).toBe(130.66);
    expect(planSummary(d, "2026-12", "2026-10").cardStatementsDue).toBe(9.99);
  });

  it("pagamentos parciais reduzem apenas a obrigação restante", () => {
    const d = data();
    d.cardPayments.push({ id: "cp", cardId: "c1", statementId: "c1:2026-10", accountId: "b1", amount: 100, date: "2026-11-04", createdAt: "" });
    const nov = planSummary(d, "2026-11", "2026-11");
    expect(nov.cardStatementsDue).toBe(140.65);
    expect(nov.pendingCommitments).toBe(59.35);
    expect(monthCashView(d, "2026-11", "2026-11-04").accountsTotal).toBe(900);
    expect(freeToSpendBreakdown(d, "2026-11-04").cardObligations).toBe(40.65);
  });

  it("pausa remove previsões mas mantém compras confirmadas", () => {
    const d = data();
    const cloud = d.subscriptions[1];
    if (!cloud) throw new Error("Assinatura em falta");
    d.subscriptions[1] = { ...cloud, status: "paused" };
    expect(planSummary(d, "2026-11", "2026-10").cardStatementsDue).toBe(130.66);
    expect(d.cardPurchases).toHaveLength(1);
  });

  it("cada cartão usa o seu próprio ciclo e moeda", () => {
    const d = data();
    d.creditCards.push({ ...card, id: "c2", name: "Outro", currency: "USD", closingDay: 5, dueDay: 20 });
    d.settings.rates = { USD_EUR: { rate: 0.9, source: "manual", updatedAt: "" } };
    d.subscriptions.push(sub({ id: "usd", paymentMethod: "credit_card", cardId: "c2", amount: 10, currency: "USD", billingDay: 1 }));
    expect(statementsDueInMonth(d, "2026-10").find((s) => s.cardId === "c2")?.total).toBe(9);
    expect(planSummary(d, "2026-10", "2026-10").plannedCommitments).toBe(27.7);
  });

  it("valor real confirmado ganha à taxa estimada e ao método atual", () => {
    const d = data();
    d.cardPurchases.push({ id: "subp", cardId: "c1", description: "Assinatura", amount: 40.9, currency: "BRL", date: "2026-10-10", installments: 1, createdAt: "" });
    d.subscriptionPayments.push({ id: "pay", subscriptionId: "cloud", occurrenceDate: "2026-10-10", date: "2026-10-10", amount: 40.9, currency: "BRL", amountMain: 7, responsibility: "self", cardPurchaseId: "subp", createdAt: "" });
    const cloud = d.subscriptions[1];
    if (!cloud) throw new Error("Assinatura em falta");
    d.subscriptions[1] = { ...cloud, paymentMethod: "direct_debit", accountId: "b1" };
    expect(planSummary(d, "2026-11", "2026-10").cardStatementsDue).toBe(137.66);
    expect(planSummary(d, "2026-10", "2026-10").subscriptionForecast).toBe(18.7);
    expect(planSummary(d, "2026-11", "2026-10").subscriptionForecast).toBe(28.69);
  });
});