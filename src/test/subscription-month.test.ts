import { describe, expect, it } from "vitest";
import { subscriptionMonthCharges } from "@/finance/engine";
import { emptyData, type Subscription } from "@/finance/types";

const spotify = (startDate: string): Subscription => ({
  id: "sp", name: "Spotify", amount: 40.9, currency: "BRL", frequency: "monthly",
  billingDay: 11, startDate, paymentMethod: "debit", accountId: "b1", status: "active", createdAt: "2026-10-16",
});

function data(startDate: string) {
  const d = emptyData();
  d.accounts.push({ id: "b1", name: "Banco", type: "bank", initialBalance: 100, createdAt: "" });
  d.subscriptions.push(spotify(startDate));
  return d;
}

describe("cobranças do mês", () => {
  it("início antes do dia 11: outubro aparece como vencida a 16/10", () => {
    const c = subscriptionMonthCharges(data("2026-10-01"), "2026-10", "2026-10-16");
    expect(c).toHaveLength(1);
    expect(c[0]!.date).toBe("2026-10-11");
    expect(c[0]!.status).toBe("vencida");
  });

  it("início depois do dia 11: nenhuma cobrança inventada em outubro", () => {
    const d = data("2026-10-16");
    expect(subscriptionMonthCharges(d, "2026-10", "2026-10-16")).toHaveLength(0);
    const nov = subscriptionMonthCharges(d, "2026-11", "2026-10-16");
    expect(nov.map((x) => [x.date, x.status])).toEqual([["2026-11-11", "pendente"]]);
  });

  it("paga com data histórica continua visível no mês, sem duplicar", () => {
    const d = data("2026-09-01");
    d.subscriptionPayments.push({
      id: "p1", subscriptionId: "sp", occurrenceDate: "2026-10-11", date: "2026-10-14",
      amount: 40.9, currency: "BRL", responsibility: "self", createdAt: "",
    });
    const c = subscriptionMonthCharges(d, "2026-10", "2026-10-16");
    expect(c).toHaveLength(1);
    expect(c[0]!.status).toBe("paga");
    expect(subscriptionMonthCharges(d, "2026-09", "2026-10-16")[0]!.status).toBe("vencida");
    expect(d.movements).toHaveLength(0);
  });
});
