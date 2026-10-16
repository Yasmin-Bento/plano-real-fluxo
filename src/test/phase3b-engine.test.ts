import { describe, expect, it } from "vitest";
import {
  convertToMain,
  goalViews,
  jarBalance,
  moneyNow,
  planSummary,
  savingsRecommendation,
  subscriptionChargeDates,
  subscriptionForecastForMonth,
  subscriptionMonthlyEquivalent,
  subscriptionOccurrences,
  totalJarReserved,
  unrestrictedMoney,
} from "@/finance/engine";
import { buildBackup, checkIntegrity, validateBackup } from "@/finance/backup";
import { emptyData, type FinanceData, type Subscription } from "@/finance/types";

function base(): FinanceData {
  const d = emptyData();
  d.accounts.push({ id: "b1", name: "Banco", type: "bank", initialBalance: 1500, createdAt: "" });
  return d;
}

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: "s1",
  name: "Netflix",
  amount: 10,
  currency: "EUR",
  frequency: "monthly",
  billingDay: 15,
  startDate: "2026-01-15",
  paymentMethod: "direct_debit",
  accountId: "b1",
  status: "active",
  createdAt: "",
  ...over,
});

describe("assinaturas — ocorrências", () => {
  it("gera datas mensais, trimestrais e anuais com dia ajustado", () => {
    expect(subscriptionChargeDates(sub(), "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-15",
      "2026-02-15",
      "2026-03-15",
      "2026-04-15",
    ]);
    // Trimestral: de 3 em 3 meses a partir do início.
    expect(
      subscriptionChargeDates(sub({ frequency: "quarterly" }), "2026-01-01", "2026-12-31"),
    ).toEqual(["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]);
    // Anual.
    expect(subscriptionChargeDates(sub({ frequency: "yearly" }), "2026-01-01", "2028-12-31")).toEqual([
      "2026-01-15",
      "2027-01-15",
      "2028-01-15",
    ]);
    // Dia 31 em fevereiro ajusta para o último dia.
    expect(subscriptionChargeDates(sub({ billingDay: 31 }), "2026-02-01", "2026-02-28")).toEqual([
      "2026-02-28",
    ]);
    // Em pausa não gera previsões.
    expect(subscriptionChargeDates(sub({ status: "paused" }), "2026-01-01", "2026-12-31")).toEqual([]);
    // Respeita o fim.
    expect(
      subscriptionChargeDates(sub({ endDate: "2026-02-20" }), "2026-01-01", "2026-06-30"),
    ).toEqual(["2026-01-15", "2026-02-15"]);
  });

  it("ocorrências confirmadas deixam de ser previsão (nunca duplicam)", () => {
    const d = base();
    d.subscriptions.push(sub());
    const before = subscriptionOccurrences(d, "2026-03-01", "2026-03-31");
    expect(before).toHaveLength(1);
    d.subscriptionPayments.push({
      id: "sp1",
      subscriptionId: "s1",
      occurrenceDate: "2026-03-15",
      date: "2026-03-15",
      amount: 10,
      currency: "EUR",
      responsibility: "self",
      movementId: "m1",
      createdAt: "",
    });
    expect(subscriptionOccurrences(d, "2026-03-01", "2026-03-31")).toHaveLength(0);
  });

  it("equivalentes mensal/anual e previsão do mês", () => {
    expect(subscriptionMonthlyEquivalent(sub({ amount: 90, frequency: "quarterly" }))).toBe(30);
    expect(subscriptionMonthlyEquivalent(sub({ amount: 120, frequency: "yearly" }))).toBe(10);
    const d = base();
    d.subscriptions.push(sub({ amount: 12 }));
    expect(subscriptionForecastForMonth(d, "2026-03")).toBe(12);
  });

  it("a previsão entra nos compromissos do plano sem contar duas vezes", () => {
    const d = base();
    d.subscriptions.push(sub({ amount: 25 }));
    const s = planSummary(d, "2026-03", "2026-03");
    expect(s.subscriptionForecast).toBe(25);
    expect(s.pendingCommitments).toBe(25);
    // Depois de confirmada, deixa de ser previsão.
    d.subscriptionPayments.push({
      id: "sp1",
      subscriptionId: "s1",
      occurrenceDate: "2026-03-15",
      date: "2026-03-15",
      amount: 25,
      currency: "EUR",
      responsibility: "self",
      createdAt: "",
    });
    expect(planSummary(d, "2026-03", "2026-03").subscriptionForecast).toBe(0);
  });
});

describe("moedas", () => {
  it("converte com taxa manual, taxa de referência e inversa", () => {
    const d = base();
    expect(convertToMain(d, 100, "EUR")).toEqual({ value: 100, source: "mesma moeda" });
    expect(convertToMain(d, 100, "USD", 0.9)).toEqual({ value: 90, source: "taxa manual" });
    d.settings = { mainCurrency: "EUR", rates: { USD_EUR: { rate: 0.85, source: "ref", updatedAt: "" } } };
    expect(convertToMain(d, 100, "USD")?.value).toBe(85);
    d.settings = { mainCurrency: "EUR", rates: { EUR_USD: { rate: 1.2, source: "ref", updatedAt: "" } } };
    expect(convertToMain(d, 120, "USD")?.value).toBe(100);
    expect(convertToMain(d, 100, "JPY")).toBeNull();
  });
});

describe("metas e jarros virtuais", () => {
  function withGoal(): FinanceData {
    const d = base();
    d.goals.push({
      id: "g1",
      name: "Viagem",
      targetAmount: 1000,
      currency: "EUR",
      priority: 1,
      status: "active",
      createdAt: "",
    });
    return d;
  }

  it("o jarro não altera o dinheiro total; só o livre", () => {
    const d = withGoal();
    d.jarMovements.push(
      { id: "j1", goalId: "g1", direction: "deposit", date: "2026-03-01", amount: 300, accountId: "b1", createdAt: "" },
      { id: "j2", goalId: "g1", direction: "withdraw", date: "2026-03-05", amount: 50, accountId: "b1", createdAt: "" },
    );
    expect(jarBalance(d, "g1")).toBe(250);
    expect(totalJarReserved(d)).toBe(250);
    // Dinheiro agora continua 1500 — o jarro não é uma conta nova.
    expect(moneyNow(d).total).toBe(1500);
    expect(unrestrictedMoney(d, "2026-03")).toBe(1250);
  });

  it("goalViews calcula progresso e poupança mensal necessária", () => {
    const d = withGoal();
    d.jarMovements.push({
      id: "j1", goalId: "g1", direction: "deposit", date: "2026-03-01", amount: 400, accountId: "b1", createdAt: "",
    });
    d.goals[0]!.deadline = "2026-09-15";
    const v = goalViews(d, "2026-03-10")[0]!;
    expect(v.saved).toBe(400);
    expect(v.remaining).toBe(600);
    expect(v.progress).toBe(40);
    expect(v.monthsLeft).toBe(6);
    expect(v.requiredMonthly).toBe(100);
  });

  it("editar o objetivo não muda o que está no jarro", () => {
    const d = withGoal();
    d.jarMovements.push({
      id: "j1", goalId: "g1", direction: "deposit", date: "2026-03-01", amount: 400, accountId: "b1", createdAt: "",
    });
    d.goals[0]!.targetAmount = 2000;
    expect(jarBalance(d, "g1")).toBe(400);
    expect(goalViews(d, "2026-03-10")[0]!.progress).toBe(20);
  });
});

describe("recomendação de poupança", () => {
  it("seguro = livre − obrigações − almofada; distribui por prioridade", () => {
    const d = base(); // 1500 no banco
    d.plans["2026-03"] = {
      month: "2026-03",
      incomes: [{ id: "i1", description: "Salário", amount: 2000, date: "2026-03-25" }],
      expenses: [{ id: "e1", description: "Renda", amount: 600, date: "2026-03-10" }],
      reserved: 200,
      personalBudget: 0,
    };
    d.goals.push(
      { id: "g1", name: "Alta", targetAmount: 300, currency: "EUR", priority: 1, status: "active", createdAt: "" },
      { id: "g2", name: "Baixa", targetAmount: 500, currency: "EUR", priority: 3, status: "active", createdAt: "" },
    );
    const rec = savingsRecommendation(d, "2026-03-05");
    // livre 1500 − obrigações 600 − almofada 200 = 700
    expect(rec.safeToSave).toBe(700);
    const alta = rec.goals.find((g) => g.goal.id === "g1")!;
    const baixa = rec.goals.find((g) => g.goal.id === "g2")!;
    expect(alta.recommended).toBe(300); // prioridade alta fica completa
    expect(baixa.recommended).toBe(400); // resto vai para a seguinte
    expect(alta.recommended + baixa.recommended).toBe(700);
  });

  it("sem margem, recomenda zero e nunca valores negativos", () => {
    const d = base();
    d.accounts[0]!.initialBalance = 100;
    d.plans["2026-03"] = {
      month: "2026-03",
      incomes: [],
      expenses: [{ id: "e1", description: "Renda", amount: 600 }],
      reserved: 0,
      personalBudget: 0,
    };
    d.goals.push({ id: "g1", name: "Meta", targetAmount: 300, currency: "EUR", priority: 1, status: "active", createdAt: "" });
    const rec = savingsRecommendation(d, "2026-03-05");
    expect(rec.safeToSave).toBe(0);
    expect(rec.goals[0]!.recommended).toBe(0);
    expect(rec.goals[0]!.note).toBeTruthy();
  });
});

describe("backup e integridade com as novas entidades", () => {
  it("backup v3 inclui assinaturas, metas e jarros e valida referências", () => {
    const d = base();
    d.subscriptions.push(sub());
    d.goals.push({ id: "g1", name: "Meta", targetAmount: 100, currency: "EUR", priority: 2, status: "active", createdAt: "" });
    d.jarMovements.push({ id: "j1", goalId: "g1", direction: "deposit", date: "2026-03-01", amount: 50, accountId: "b1", createdAt: "" });
    const backup = buildBackup(d);
    expect(backup.backupVersion).toBe(3);
    expect(backup.counts.subscriptions).toBe(1);
    const v = validateBackup(JSON.stringify(backup));
    expect(v.ok).toBe(true);
    expect(v.summary?.goals).toBe(1);
  });

  it("integridade deteta ocorrências duplicadas e jarros negativos", () => {
    const d = base();
    d.subscriptions.push(sub());
    const pay = {
      id: "sp1", subscriptionId: "s1", occurrenceDate: "2026-03-15", date: "2026-03-15",
      amount: 10, currency: "EUR", responsibility: "self" as const, createdAt: "",
    };
    d.subscriptionPayments.push(pay, { ...pay, id: "sp2" });
    d.goals.push({ id: "g1", name: "Meta", targetAmount: 100, currency: "EUR", priority: 2, status: "active", createdAt: "" });
    d.jarMovements.push({ id: "j1", goalId: "g1", direction: "withdraw", date: "2026-03-01", amount: 50, accountId: "b1", createdAt: "" });
    const report = checkIntegrity(d, "2026-03-20");
    const msgs = report.issues.map((i) => i.message).join("\n");
    expect(msgs).toContain("pagamentos duplicados");
    expect(msgs).toContain("saldo negativo");
  });
});
