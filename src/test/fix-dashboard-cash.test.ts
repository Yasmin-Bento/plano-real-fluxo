import { describe, expect, it } from "vitest";
import { emptyData, type FinanceData } from "@/finance/types";
import { monthCashView, moneyNow, receivablesOverview } from "@/finance/engine";

const T = "2026-01-01T00:00:00Z";
function base(): FinanceData {
  const d = emptyData();
  d.accounts = [
    { id: "b", name: "Banco", type: "bank", initialBalance: 0, createdAt: T },
    { id: "p", name: "Cofre", type: "pocket", initialBalance: 0, createdAt: T, parentId: "b" },
  ];
  d.movements = [
    { id: "m0", type: "income", description: "x", amount: 709.81, date: "2026-09-10", accountId: "b", createdAt: T },
    { id: "m1", type: "income", description: "x", amount: 2959.7, date: "2026-10-05", accountId: "b", createdAt: T },
    { id: "m2", type: "expense", description: "x", amount: 3196.55, date: "2026-10-06", accountId: "b", createdAt: T },
  ];
  return d;
}
const TODAY = "2026-10-16";

describe("Balanço real (caixa do mês)", () => {
  it("inclui saldo trazido nos recursos e reconcilia com contas", () => {
    const v = monthCashView(base(), "2026-10", TODAY);
    expect(v.carriedIn).toBe(709.81);
    expect(v.available).toBe(3669.51);
    expect(v.remaining).toBe(472.96);
    expect(v.accountsTotal).toBe(472.96);
    expect(v.difference).toBe(0);
  });
  it("sem previsões, fim do mês = dinheiro atual", () => {
    expect(monthCashView(base(), "2026-10", TODAY).projectedEnd).toBe(472.96);
  });
  it("edição histórica recalcula meses seguintes", () => {
    const d = base();
    d.movements[0]!.amount = 800;
    expect(monthCashView(d, "2026-10", TODAY).carriedIn).toBe(800);
  });
  it("transferência interna não altera dinheiro consolidado", () => {
    const d = base();
    d.movements.push({ id: "t", type: "transfer", description: "x", amount: 100, date: "2026-10-07", fromAccountId: "b", toAccountId: "p", createdAt: T });
    const v = monthCashView(d, "2026-10", TODAY);
    expect(v.remaining).toBe(472.96);
    expect(v.difference).toBe(0);
  });
  it("compra no cartão não reduz caixa; pagamento de fatura reduz uma vez", () => {
    const d = base();
    d.creditCards = [{ id: "c", name: "C", currency: "EUR", limit: 1000, closingDay: 5, dueDay: 15, active: true, createdAt: T }];
    d.cardPurchases = [{ id: "cp", cardId: "c", description: "x", amount: 50, currency: "EUR", date: "2026-10-02", installments: 1, createdAt: T }];
    expect(monthCashView(d, "2026-10", TODAY).remaining).toBe(472.96);
    d.cardPayments = [{ id: "pay", cardId: "c", statementId: "c:2026-10", date: "2026-10-12", accountId: "b", amount: 50, createdAt: T }];
    const v = monthCashView(d, "2026-10", TODAY);
    expect(v.cashOut).toBe(3246.55);
    expect(v.remaining).toBe(422.96);
    expect(v.accountsTotal).toBe(422.96);
  });
});

describe("A Receber no Dashboard", () => {
  it("fora do dinheiro agora; devolução mantém total hipotético", () => {
    const d = base();
    d.people = [{ id: "pe", name: "Ana", createdAt: T }];
    d.receivables = [{ id: "r", person: "Ana", personId: "pe", description: "x", amount: 450, date: "2026-10-08", accountId: "b", createdAt: T }];
    d.movements.push({ id: "l", type: "loan", description: "x", amount: 450, date: "2026-10-08", accountId: "b", receivableId: "r", createdAt: T });
    let o = receivablesOverview(d, TODAY);
    expect(o.outstanding).toBe(450);
    expect(o.cashNow).toBe(22.96);
    expect(o.ifAllReceived).toBe(472.96);
    expect(o.topPeople[0]?.name).toBe("Ana");
    d.movements.push({ id: "rp", type: "repayment", description: "x", amount: 200, date: "2026-10-10", accountId: "b", receivableId: "r", createdAt: T });
    o = receivablesOverview(d, TODAY);
    expect(o.outstanding).toBe(250);
    expect(o.cashNow).toBe(222.96);
    expect(o.ifAllReceived).toBe(472.96);
    expect(moneyNow(d).total).toBe(222.96);
    const v = monthCashView(d, "2026-10", TODAY);
    expect(v.income).toBe(2959.7);
    expect(v.difference).toBe(0);
  });
});
