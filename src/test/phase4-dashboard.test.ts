import { describe, expect, it } from "vitest";
import {
  accountsWithBalances,
  consumptionByCategory,
  freeToSpendBreakdown,
  monthCarryover,
  moneyNow,
  totalJarReserved,
  upcomingPayments,
} from "@/finance/engine";
import { buildBackup, checkIntegrity, validateBackup } from "@/finance/backup";
import { emptyData, type FinanceData, type Movement } from "@/finance/types";

// Dados fictícios isolados — nunca tocam no localStorage real.
const mov = (o: Partial<Movement> & Pick<Movement, "id" | "type" | "amount" | "date">): Movement => ({
  description: o.id,
  createdAt: "",
  ...o,
});

function scenario(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b", name: "Banco", type: "bank", initialBalance: 0, createdAt: "" });
  d.accounts.push({ id: "w", name: "Wise", type: "bank", initialBalance: 0, createdAt: "" });
  d.categories.push({ id: "food", name: "Alimentação" }, { id: "fun", name: "Lazer" });
  // Salário recebido no último dia de agosto.
  d.movements.push(mov({ id: "sal-ago", type: "income", amount: 1100, date: "2026-08-31", accountId: "b" }));
  d.movements.push(mov({ id: "exp-ago", type: "expense", amount: 300, date: "2026-08-10", accountId: "b", categoryId: "food" }));
  // Setembro: salário 1500 no último dia, despesas 300 → fecho 800+1200=2000.
  d.movements.push(mov({ id: "sal-set", type: "income", amount: 1500, date: "2026-09-30", accountId: "b" }));
  d.movements.push(mov({ id: "exp-set", type: "expense", amount: 300, date: "2026-09-12", accountId: "b", categoryId: "food" }));
  return d;
}

describe("continuidade mensal", () => {
  it("saldo do último dia do mês transita para o mês seguinte", () => {
    const d = scenario();
    expect(monthCarryover(d, "2026-08").closing).toBe(800);
    expect(monthCarryover(d, "2026-09").carriedIn).toBe(800);
    expect(monthCarryover(d, "2026-09").closing).toBe(2000);
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(2000);
  });

  it("abrir a app meses depois deriva o mesmo saldo sem criar receitas", () => {
    const d = scenario();
    const before = d.movements.length;
    expect(monthCarryover(d, "2027-01").carriedIn).toBe(2000);
    expect(d.movements.length).toBe(before);
    expect(moneyNow(d).total).toBe(2000);
  });

  it("exemplo de outubro: trazido 1200 + 100 − 850 = 450", () => {
    const d = emptyData();
    d.accounts.push({ id: "b", name: "B", type: "bank", initialBalance: 0, createdAt: "" });
    d.movements.push(mov({ id: "s", type: "income", amount: 1500, date: "2026-09-30", accountId: "b" }));
    d.movements.push(mov({ id: "e", type: "expense", amount: 300, date: "2026-09-05", accountId: "b" }));
    d.movements.push(mov({ id: "i", type: "income", amount: 100, date: "2026-10-10", accountId: "b" }));
    d.movements.push(mov({ id: "o", type: "expense", amount: 850, date: "2026-10-15", accountId: "b" }));
    const oct = monthCarryover(d, "2026-10");
    expect(oct.carriedIn).toBe(1200);
    expect(oct.operatingResult).toBe(-750);
    expect(oct.closing).toBe(450);
  });

  it("editar despesa antiga propaga para todos os meses seguintes", () => {
    const d = scenario();
    d.movements = d.movements.map((m) => (m.id === "exp-ago" ? { ...m, amount: 200 } : m));
    expect(monthCarryover(d, "2026-08").closing).toBe(900);
    expect(monthCarryover(d, "2026-09").carriedIn).toBe(900);
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(2100);
  });

  it("adicionar receita histórica e apagar movimento recalculam", () => {
    const d = scenario();
    d.movements.push(mov({ id: "x", type: "income", amount: 50, date: "2026-08-15", accountId: "b" }));
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(2050);
    d.movements = d.movements.filter((m) => m.id !== "exp-set");
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(2350);
  });

  it("transferências internas entre meses não alteram o total", () => {
    const d = scenario();
    d.movements.push(mov({ id: "t", type: "transfer", amount: 500, date: "2026-09-30", fromAccountId: "b", toAccountId: "w" }));
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(2000);
    const accs = accountsWithBalances(d);
    expect(accs.find((a) => a.id === "w")?.balance).toBe(500);
    expect(accs.find((a) => a.id === "b")?.balance).toBe(1500);
  });

  it("jarros persistem entre meses e não são somados duas vezes", () => {
    const d = emptyData();
    d.accounts.push({ id: "w", name: "Wise", type: "bank", initialBalance: 1500, createdAt: "" });
    d.goals.push({ id: "g", name: "Viagem", targetAmount: 2000, currency: "EUR", priority: 1, status: "active", createdAt: "" });
    d.jarMovements.push({ id: "j", goalId: "g", direction: "deposit", amount: 500, date: "2026-09-20", accountId: "w", createdAt: "" });
    expect(moneyNow(d).total).toBe(1500);
    expect(totalJarReserved(d)).toBe(500);
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(1500);
    expect(monthCarryover(d, "2026-11").carriedIn).toBe(1500);
    expect(freeToSpendBreakdown(d, "2026-10-16").availableNow).toBe(1000);
  });
});

describe("cartões de crédito", () => {
  function withCard(): FinanceData {
    const d = scenario();
    d.creditCards.push({ id: "c", name: "Visa", currency: "EUR", limit: 2000, closingDay: 25, dueDay: 5, accountId: "b", active: true, createdAt: "" });
    // Compra em 3 prestações a 10/09: consumo total na data da compra.
    d.cardPurchases.push({ id: "p", cardId: "c", description: "TV", amount: 300, currency: "EUR", date: "2026-09-10", categoryId: "fun", installments: 3, createdAt: "" });
    return d;
  }

  it("compra no cartão não reduz o banco; pagamento de fatura reduz", () => {
    const d = withCard();
    expect(monthCarryover(d, "2026-10").carriedIn).toBe(2000);
    d.cardPayments.push({ id: "pay", cardId: "c", statementId: "c:2026-09", date: "2026-10-05", accountId: "b", amount: 100, createdAt: "" });
    expect(monthCarryover(d, "2026-10").cashOut).toBe(100);
    expect(monthCarryover(d, "2026-11").carriedIn).toBe(1900);
  });

  it("consumo: compra conta pelo valor total na data; pagamento não conta", () => {
    const d = withCard();
    d.cardPayments.push({ id: "pay", cardId: "c", statementId: "c:2026-09", date: "2026-09-28", accountId: "b", amount: 100, createdAt: "" });
    const sep = consumptionByCategory(d, "2026-09-01", "2026-10-01");
    expect(sep.total).toBe(600); // 300 alimentação + 300 TV; pagamento excluído
    expect(sep.slices.find((s) => s.categoryId === "fun")?.share).toBe(50);
    const oct = consumptionByCategory(d, "2026-10-01", "2026-11-01");
    expect(oct.total).toBe(0); // prestações não são novo consumo
  });

  it("fatura por pagar aparece uma vez nos próximos pagamentos e não desaparece na mudança de mês", () => {
    const d = withCard();
    const items = upcomingPayments(d, "2026-11-20", "2026-12-31").filter((i) => i.kind === "card");
    // Faturas de set (vence 05/10, em atraso), out e nov.
    expect(items.map((i) => i.statementId)).toEqual(["c:2026-09", "c:2026-10", "c:2026-11"]);
    expect(items[0]?.status).toBe("atraso");
  });
});

describe("assinaturas e livre para gastar", () => {
  it("assinatura em cartão não é subtraída do banco; débito é", () => {
    const d = scenario();
    d.creditCards.push({ id: "c", name: "Visa", currency: "EUR", limit: 2000, closingDay: 25, dueDay: 5, active: true, createdAt: "" });
    const common = { amount: 10, currency: "EUR", frequency: "monthly" as const, billingDay: 20, startDate: "2026-01-01", status: "active" as const, createdAt: "" };
    d.subscriptions.push({ ...common, id: "card", name: "Música", paymentMethod: "credit_card", cardId: "c" });
    d.subscriptions.push({ ...common, id: "deb", name: "Ginásio", paymentMethod: "debit", accountId: "b", amount: 30 });
    const f = freeToSpendBreakdown(d, "2026-10-16");
    expect(f.subscriptionObligations).toBe(30);
    // Setembro no cartão vence em outubro: reserva-se a fatura, não a
    // cobrança de outubro (que vence em novembro). O banco continua intacto.
    expect(f.cardObligations).toBe(10);
    expect(f.availableNow).toBe(2000 - 30 - 10);
    expect(moneyNow(d).total).toBe(2000);
  });

  it("assinatura confirmada não volta a aparecer nem é contada duas vezes no consumo", () => {
    const d = scenario();
    d.subscriptions.push({ id: "s", name: "Ginásio", amount: 30, currency: "EUR", frequency: "monthly", billingDay: 20, startDate: "2026-01-01", paymentMethod: "debit", accountId: "b", status: "active", createdAt: "" });
    d.movements.push(mov({ id: "m", type: "expense", amount: 30, date: "2026-10-20", accountId: "b", categoryId: "fun" }));
    d.subscriptionPayments.push({ id: "sp", subscriptionId: "s", occurrenceDate: "2026-10-20", date: "2026-10-20", amount: 30, currency: "EUR", responsibility: "self", movementId: "m", createdAt: "" });
    expect(upcomingPayments(d, "2026-10-16", "2026-10-31").filter((i) => i.kind === "subscription")).toHaveLength(0);
    expect(consumptionByCategory(d, "2026-10-01", "2026-11-01").total).toBe(30);
  });

  it("receitas futuras só entram no disponível previsto e défice é sinalizado", () => {
    const d = scenario();
    d.plans["2026-10"] = {
      month: "2026-10",
      incomes: [{ id: "i", description: "Salário", amount: 1500, date: "2026-10-31" }],
      expenses: [{ id: "e", description: "Renda", amount: 2500, date: "2026-10-25" }],
      reserved: 100,
      personalBudget: 0,
    };
    const f = freeToSpendBreakdown(d, "2026-10-16");
    expect(f.availableNow).toBe(2000 - 2500 - 100);
    expect(f.availableForecast).toBe(2000 - 2500 - 100 + 1500);
    expect(f.shortfall).toBe(true);
    expect(f.sharePercent).toBe(0);
  });
});

describe("backup e integridade", () => {
  it("backup/restauro mantêm a continuidade e a verificação não encontra erros", () => {
    const d = scenario();
    const restored = validateBackup(JSON.stringify(buildBackup(d)));
    expect(restored.ok).toBe(true);
    if (restored.ok && restored.data) {
      expect(monthCarryover(restored.data, "2026-10").carriedIn).toBe(2000);
    }
    const report = checkIntegrity(d, "2026-10-16");
    expect(report.issues.filter((i) => i.severity === "erro")).toHaveLength(0);
  });

  it("deteta jarros acima do saldo e pagamentos de fatura duplicados", () => {
    const d = scenario();
    d.goals.push({ id: "g", name: "X", targetAmount: 9000, currency: "EUR", priority: 1, accountId: "w", status: "active", createdAt: "" });
    d.jarMovements.push({ id: "j", goalId: "g", direction: "deposit", amount: 100, date: "2026-09-01", accountId: "w", createdAt: "" });
    d.creditCards.push({ id: "c", name: "Visa", currency: "EUR", limit: 2000, closingDay: 25, dueDay: 5, active: true, createdAt: "" });
    const pay = { cardId: "c", statementId: "c:2026-09", date: "2026-10-05", accountId: "b", amount: 50, createdAt: "" };
    d.cardPayments.push({ id: "p1", ...pay }, { id: "p2", ...pay });
    const msgs = checkIntegrity(d, "2026-10-16").issues.map((i) => i.message).join("\n");
    expect(msgs).toMatch(/possível dupla reserva/);
    expect(msgs).toMatch(/pagamento de fatura duplicado/);
  });
});
