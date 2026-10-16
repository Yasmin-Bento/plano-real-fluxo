import { describe, expect, it } from "vitest";
import {
  cardView,
  financialPosition,
  installmentSchedule,
  monthFlow,
  moneyNow,
  planSummary,
  statementDates,
  statementMonthFor,
  validateCardData,
} from "@/finance/engine";
import { checkIntegrity, buildBackup, validateBackup } from "@/finance/backup";
import { emptyData, type FinanceData } from "@/finance/types";

const card = {
  id: "c1", name: "Teste", currency: "EUR", limit: 1000, closingDay: 25, dueDay: 5,
  accountId: "b1", active: true, createdAt: "",
};

function base(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b1", name: "Banco", type: "bank", initialBalance: 1000, createdAt: "" });
  d.creditCards.push(card);
  return d;
}

describe("faturas", () => {
  it("atribui compras antes/depois do fecho, fevereiro e mudança de ano", () => {
    expect(statementMonthFor(card, "2026-10-25")).toBe("2026-10");
    expect(statementMonthFor(card, "2026-10-26")).toBe("2026-11");
    expect(statementMonthFor(card, "2026-12-30")).toBe("2027-01");
    const c31 = { closingDay: 31, dueDay: 10 };
    expect(statementDates(c31, "2027-02").closingDate).toBe("2027-02-28");
    expect(statementDates(c31, "2027-02").dueDate).toBe("2027-03-10");
    expect(statementDates({ closingDay: 5, dueDay: 20 }, "2026-10").dueDate).toBe("2026-10-20");
  });

  it("prestações somam o total exato e cruzam o ano", () => {
    const s = installmentSchedule(card, { id: "p", amount: 100, date: "2026-11-30", installments: 3 });
    expect(s.map((x) => x.statementMonth)).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(s.map((x) => x.amount)).toEqual([33.34, 33.33, 33.33]);
  });

  it("compra não mexe no banco; pagamento reduz banco e dívida sem novo consumo", () => {
    const d = base();
    d.cardPurchases.push({ id: "p1", cardId: "c1", description: "TV", amount: 600, currency: "EUR", date: "2026-10-10", installments: 3, createdAt: "" });
    expect(moneyNow(d).total).toBe(1000);
    let v = cardView(d, card, "2026-10-16");
    expect(v.debt).toBe(600);
    expect(v.available).toBe(400);
    expect(v.current?.total).toBe(200);
    expect(monthFlow(d, "2026-10").cardSpending).toBe(600);
    expect(monthFlow(d, "2026-10").expenses).toBe(0);

    d.cardPayments.push({ id: "x1", cardId: "c1", statementId: "c1:2026-10", date: "2026-11-04", accountId: "b1", amount: 150, createdAt: "" });
    v = cardView(d, card, "2026-11-04");
    expect(moneyNow(d).total).toBe(850);
    expect(v.debt).toBe(450);
    expect(v.statements[0]?.status).toBe("parcial");
    const nov = monthFlow(d, "2026-11");
    expect(nov.cardPaid).toBe(150);
    expect(nov.expenses).toBe(0);
    expect(nov.other).toBe(0);

    // Pagamento acima do total é rejeitado.
    d.cardPayments.push({ id: "x2", cardId: "c1", statementId: "c1:2026-10", date: "2026-11-04", accountId: "b1", amount: 100, createdAt: "" });
    expect(validateCardData(d)).not.toBeNull();
  });

  it("planeamento recebe uma obrigação por fatura e posição desconta a dívida", () => {
    const d = base();
    d.cardPurchases.push({ id: "p1", cardId: "c1", description: "A", amount: 50, currency: "EUR", date: "2026-10-01", installments: 1, createdAt: "" });
    d.cardPurchases.push({ id: "p2", cardId: "c1", description: "B", amount: 30, currency: "EUR", date: "2026-10-02", installments: 1, createdAt: "" });
    const s = planSummary(d, "2026-11", "2026-11");
    expect(s.cardStatementsDue).toBe(80);
    expect(s.pendingCommitments).toBe(80);
    expect(financialPosition(d, "2026-10-16")).toBe(920);
  });

  it("backup inclui cartões e integridade não acusa erros", () => {
    const d = base();
    d.cardPurchases.push({ id: "p1", cardId: "c1", description: "A", amount: 50, currency: "EUR", date: "2026-10-01", installments: 2, createdAt: "" });
    const v = validateBackup(JSON.stringify(buildBackup(d)));
    expect(v.ok).toBe(true);
    expect(v.data?.cardPurchases.length).toBe(1);
    expect(checkIntegrity(d, "2026-10-16").issues.filter((i) => i.severity === "erro")).toEqual([]);
  });
});
