import { describe, expect, it } from "vitest";
import { emptyData, type FinanceData } from "@/finance/types";
import { addMonths, monthFirstDay, monthOf, upcomingPayments } from "@/finance/engine";

const T = "2026-01-01T00:00:00Z";
const TODAY = "2026-10-16";

function base(): FinanceData {
  const d = emptyData();
  d.accounts = [{ id: "b", name: "Banco", type: "bank", initialBalance: 1000, createdAt: T }];
  d.plans = {
    "2026-09": {
      month: "2026-09",
      expenses: [{ id: "e0", description: "Renda set", amount: 300, date: "2026-09-05" }],
      incomes: [],
      createdAt: T,
    } as never,
    "2026-10": {
      month: "2026-10",
      expenses: [{ id: "e1", description: "Renda out", amount: 300, date: "2026-10-05" }],
      incomes: [],
      createdAt: T,
    } as never,
    "2026-11": {
      month: "2026-11",
      expenses: [{ id: "e2", description: "Renda nov", amount: 300, date: "2026-11-05" }],
      incomes: [],
      createdAt: T,
    } as never,
  };
  d.subscriptions = [
    {
      id: "s1",
      name: "SubOut",
      amount: 10,
      currency: "EUR",
      frequency: "monthly",
      billingDay: 20,
      startDate: "2026-01-01",
      status: "active",
      paymentMethod: "direct_debit",
      accountId: "b",
      createdAt: T,
    } as never,
  ];
  return d;
}

// Mesma regra do cartão "Próximos pagamentos" no Dashboard.
function dashboardUpcoming(d: FinanceData, month: string, today: string) {
  const monthEnd = (() => {
    const dt = new Date(`${monthFirstDay(addMonths(month, 1))}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - 1);
    return dt.toISOString().slice(0, 10);
  })();
  const currentMonth = today.slice(0, 7);
  const subsFrom = monthFirstDay(addMonths(currentMonth, -1));
  return upcomingPayments(d, today, monthEnd, subsFrom).filter(
    (i) =>
      monthOf(i.date) === month ||
      (month >= currentMonth && i.date < today && monthOf(i.date) < month),
  );
}

describe("Próximos pagamentos — filtro por mês do Dashboard", () => {
  it("mês atual: inclui pendências do mês e atrasos de meses anteriores", () => {
    const items = dashboardUpcoming(base(), "2026-10", TODAY);
    const desc = items.map((i) => i.description);
    expect(desc).toContain("Renda out");
    expect(desc).toContain("Renda set"); // em atraso
    expect(desc).toContain("SubOut"); // 20/10
    expect(desc).not.toContain("Renda nov"); // mês seguinte excluído
  });

  it("mês futuro: inclui atrasos reais, mas não marca atrasos relativos ao futuro", () => {
    const items = dashboardUpcoming(base(), "2026-11", TODAY);
    const desc = items.map((i) => i.description);
    expect(desc).toContain("Renda nov");
    expect(desc).toContain("SubOut"); // 20/11
    // Atrasos reais (anteriores a hoje) continuam visíveis em meses futuros.
    expect(desc).toContain("Renda out");
    // Estado de atraso usa a data real de hoje, não o mês selecionado.
    const nov = items.find((i) => i.description === "Renda nov");
    expect(nov?.status).not.toBe("atraso");
  });

  it("mês passado: mostra só as obrigações desse mês", () => {
    const items = dashboardUpcoming(base(), "2026-09", TODAY);
    const desc = items.map((i) => i.description);
    expect(desc).toContain("Renda set");
    expect(desc).toContain("SubOut"); // 20/09
    expect(desc).not.toContain("Renda out");
  });

  it("assinatura paga não aparece como pendente", () => {
    const d = base();
    d.subscriptionPayments = [
      {
        id: "sp1",
        subscriptionId: "s1",
        occurrenceDate: "2026-10-20",
        date: "2026-10-21",
        amount: 10,
        currency: "EUR",
        method: "direct_debit",
        accountId: "b",
        responsibility: "self",
        createdAt: T,
      } as never,
    ];
    const items = dashboardUpcoming(d, "2026-10", TODAY);
    const subs = items.filter((i) => i.description === "SubOut");
    // A ocorrência paga de 20/10 desaparece; a de 20/09 (por pagar) fica.
    expect(subs).toHaveLength(1);
    expect(subs[0]?.date).toBe("2026-09-20");
  });
});
