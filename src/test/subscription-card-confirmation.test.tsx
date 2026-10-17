import { act, renderHook, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FinanceProvider, useFinance } from "@/finance/store";
import { emptyData } from "@/finance/types";
import { monthCashView, planSummary } from "@/finance/engine";

afterEach(() => { cleanup(); localStorage.clear(); });

async function setup() {
  const d = emptyData();
  d.accounts.push({ id: "b", name: "Banco fictício", type: "bank", initialBalance: 1000, createdAt: "" });
  d.creditCards.push({ id: "c", name: "Cartão fictício", currency: "EUR", limit: 500, closingDay: 25, dueDay: 5, active: true, createdAt: "" });
  d.subscriptions.push({ id: "s", name: "Assinatura fictícia", amount: 9.99, currency: "EUR", frequency: "monthly", billingDay: 10, startDate: "2026-10-01", paymentMethod: "credit_card", cardId: "c", status: "active", createdAt: "" });
  localStorage.setItem("financas.v1", JSON.stringify(d));
  const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}
const args = { subscriptionId: "s", occurrenceDate: "2026-10-10", date: "2026-10-10", amount: 9.99, responsibility: "self" as const };

describe("confirmação existente e previsão de fatura", () => {
  it("confirma uma compra única sem tocar no banco nem mudar a previsão", async () => {
    const { result } = await setup();
    expect(planSummary(result.current.data, "2026-11", "2026-10").cardStatementsDue).toBe(9.99);
    act(() => expect(result.current.confirmSubscriptionPayment(args)).toBeNull());
    expect(result.current.data.cardPurchases).toHaveLength(1);
    expect(result.current.data.movements).toHaveLength(0);
    expect(planSummary(result.current.data, "2026-11", "2026-10").cardStatementsDue).toBe(9.99);
    expect(monthCashView(result.current.data, "2026-10", "2026-10-17").accountsTotal).toBe(1000);
    const saved = JSON.stringify(result.current.data);
    act(() => expect(result.current.confirmSubscriptionPayment(args)).toBe("Esta ocorrência já foi confirmada."));
    expect(JSON.stringify(result.current.data)).toBe(saved);
  });

  it("anulação restaura apenas previsão, sem gerar nova compra", async () => {
    const { result } = await setup();
    act(() => { result.current.confirmSubscriptionPayment(args); });
    const payment = result.current.data.subscriptionPayments[0];
    if (!payment) throw new Error("Pagamento em falta");
    act(() => expect(result.current.removeSubscriptionPayment(payment.id)).toBeNull());
    expect(result.current.data.cardPurchases).toHaveLength(0);
    expect(result.current.data.subscriptionPayments).toHaveLength(0);
    expect(planSummary(result.current.data, "2026-11", "2026-10").cardStatementsDue).toBe(9.99);
    expect(result.current.data.movements).toHaveLength(0);
  });
});