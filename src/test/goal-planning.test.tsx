import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FinanceProvider, useFinance } from "@/finance/store";
import { emptyData, emptyPlan, type FinanceData } from "@/finance/types";
import { freeToSpendBreakdown, goalExpenseCoverage, goalPlanProgress, goalReservationRows, jarBalance, moneyNow, monthCashView, planSummary, suggestedGoalReservations, suggestedGoalRevision, unrestrictedMoney } from "@/finance/engine";
import { buildBackup, checkIntegrity, validateBackup } from "@/finance/backup";
const TODAY = "2026-10-19";
const T = "2026-10-01T00:00:00Z";
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(TODAY + "T12:00:00Z")); });
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });
function base(): FinanceData {
  const d = emptyData();
  d.accounts = [{ id: "b", name: "Banco fictício", type: "bank", initialBalance: 1400, createdAt: T }];
  d.goals = [{ id: "g", name: "Faculdade fictícia", targetAmount: 900, currency: "EUR", deadline: "2027-02-01", startingMonth: "2026-10", accountId: "b", priority: 1, status: "active", createdAt: T, reservations: [{ id: "r", month: "2026-10", amount: 300 }, { id: "n", month: "2026-11", amount: 200 }, { id: "d", month: "2026-12", amount: 200 }, { id: "j", month: "2027-01", amount: 200 }] }];
  return d;
}
async function setup(d = base()) {
  localStorage.setItem("financas.v1", JSON.stringify(d));
  const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook.result;
}
function funded(d = base(), reserved = 900, amount = 900) {
  const goal = d.goals[0]; if (!goal) throw Error("missing fixture goal");
  goal.reservations = [];
  d.jarMovements = [{ id: "saved", goalId: "g", direction: "deposit", amount: reserved, date: "2026-10-01", accountId: "b", createdAt: T }];
  d.plans["2026-10"] = { ...emptyPlan("2026-10"), expenses: [{ id: "e", description: "Prestação fictícia", amount, date: TODAY, goalId: "g" }] };
  return d;
}
const actual = { amount: 900, accountId: "b", date: TODAY, goalReservationUse: 900 };
it("1 sugere 900 em quatro reservas de 225 antes de fevereiro", () => {
  expect(suggestedGoalReservations(900, 0, "2026-10", "2027-02-01")).toEqual(["2026-10", "2026-11", "2026-12", "2027-01"].map((month) => ({ month, amount: 225 })));
  expect(suggestedGoalReservations(900, 300, "2026-10", "2027-02-01").map((r) => r.amount)).toEqual([150,150,150,150]);
});
it("2 aprova valores personalizados sem criar movimentos", async () => {
  const r = await setup();
  act(() => expect(r.current.saveGoalPlan("g", [{ month: "2026-10", amount: 300 }, { month: "2026-11", amount: 200 }, { month: "2026-12", amount: 200 }, { month: "2027-01", amount: 200 }])).toBeNull());
  expect(r.current.data.goals[0]?.reservations?.map((e) => e.amount)).toEqual([300,200,200,200]);
  expect(r.current.data.movements).toHaveLength(0); expect(r.current.data.jarMovements).toHaveLength(0);
});
it("3 aprovação aparece automaticamente apenas no mês canónico", async () => {
  const r = await setup();
  act(() => r.current.saveGoalPlan("g", [{ month: "2026-11", amount: 210 }]));
  expect(goalReservationRows(r.current.data, "2026-11")[0]?.entry).toMatchObject({ id: "n", amount: 210 });
  expect(goalReservationRows(r.current.data, "2026-10")).toHaveLength(1);
});
it("4 editar em Metas atualiza o mesmo ID no Planeamento", async () => {
  const r = await setup(); act(() => r.current.saveGoalPlan("g", [{ month: "2026-11", amount: 250 }]));
  expect(goalReservationRows(r.current.data, "2026-11")[0]?.entry).toMatchObject({ id: "n", amount: 250 });
});
it("5 editar em Planeamento atualiza a meta sem copiar registos", async () => {
  const r = await setup(); act(() => r.current.updateGoalReservation("g", "n", 175));
  expect(r.current.data.goals[0]?.reservations?.find((e) => e.id === "n")?.amount).toBe(175);
  expect(r.current.data.plans).toEqual({});
});
it("6 efetivar reserva não reduz banco nem cria consumo", async () => {
  const r = await setup(); act(() => expect(r.current.realizeGoalReservation("g", "r", { amount: 150, date: TODAY, accountId: "b" })).toBeNull());
  expect(moneyNow(r.current.data).total).toBe(1400); expect(jarBalance(r.current.data, "g")).toBe(150); expect(r.current.data.movements).toHaveLength(0); expect(monthCashView(r.current.data, "2026-10", TODAY).cashOut).toBe(0);
});
it("7 reserva efetivada reduz dinheiro não reservado", async () => {
  const r = await setup(); const before = unrestrictedMoney(r.current.data, "2026-10");
  act(() => r.current.realizeGoalReservation("g", "r", { amount: 150, date: TODAY, accountId: "b" }));
  expect(unrestrictedMoney(r.current.data, "2026-10")).toBe(before - 150);
});
it("8 realização parcial conserva 300 planeados, 150 reais e diferença 150", async () => {
  const r = await setup(); act(() => r.current.realizeGoalReservation("g", "r", { amount: 150, date: TODAY, accountId: "b" }));
  expect(goalReservationRows(r.current.data, "2026-10")[0]).toMatchObject({ entry: { amount: 300 }, actual: { amount: 150 }, difference: 150 });
  const goal = r.current.data.goals[0]; if (!goal) throw Error("Missing goal");
  expect(goalPlanProgress(r.current.data, goal, TODAY).shortfall).toBe(150);
});
it("9 realização parcial não altera novembro/dezembro/janeiro", async () => {
  const r = await setup(); const future = JSON.stringify(r.current.data.goals[0]?.reservations?.slice(1));
  act(() => r.current.realizeGoalReservation("g", "r", { amount: 150, date: TODAY, accountId: "b" }));
  expect(JSON.stringify(r.current.data.goals[0]?.reservations?.slice(1))).toBe(future);
});
it("10 despesa fica explicitamente ligada à meta sem criação automática", async () => {
  const r = await setup(); act(() => r.current.addPlannedExpense("2027-02", { description: "Prestação", amount: 900, goalId: "g", date: "2027-02-01" }));
  expect(r.current.data.plans["2027-02"]?.expenses[0]?.goalId).toBe("g"); expect(r.current.data.movements).toHaveLength(0);
});
it("11 pagamento consome exatamente a reserva ligada e anulação restaura-a", async () => {
  const r = await setup(funded()); act(() => expect(r.current.markPlannedExpenseDone("2026-10", "e", actual)).toBeNull());
  expect(jarBalance(r.current.data, "g")).toBe(0); expect(r.current.data.jarMovements.find((j) => j.expenseMovementId)?.expenseMovementId).toBe(r.current.data.movements[0]?.id);
  act(() => r.current.unmarkPlannedExpense("2026-10", "e")); expect(jarBalance(r.current.data, "g")).toBe(900); expect(moneyNow(r.current.data).total).toBe(1400);
});
it("12 pagamento cria uma única saída de caixa de 900", async () => {
  const r = await setup(funded()); act(() => r.current.markPlannedExpenseDone("2026-10", "e", actual));
  expect(r.current.data.movements).toHaveLength(1); expect(monthCashView(r.current.data, "2026-10", TODAY).cashOut).toBe(900); expect(moneyNow(r.current.data).total).toBe(500);
});
it("13 dinheiro livre mantém 500 antes e depois de pagamento coberto", async () => {
  const r = await setup(funded()); expect(freeToSpendBreakdown(r.current.data, TODAY).availableNow).toBe(500);
  act(() => r.current.markPlannedExpenseDone("2026-10", "e", actual)); expect(freeToSpendBreakdown(r.current.data, TODAY).availableNow).toBe(500); expect(unrestrictedMoney(r.current.data, "2026-10")).toBe(500);
});
it("14 reserva insuficiente: rejeita excesso atomicamente e permite 700 + 200 livres", async () => {
  const r = await setup(funded(base(), 700)); const before = JSON.stringify(r.current.data);
  act(() => expect(r.current.markPlannedExpenseDone("2026-10", "e", actual)).toMatch(/insuficiente/)); expect(JSON.stringify(r.current.data)).toBe(before);
  expect(goalExpenseCoverage(r.current.data, TODAY)[0]).toMatchObject({ covered: 700, uncovered: 200 });
  act(() => expect(r.current.markPlannedExpenseDone("2026-10", "e", { ...actual, goalReservationUse: 700 })).toBeNull());
  expect(jarBalance(r.current.data, "g")).toBe(0); expect(freeToSpendBreakdown(r.current.data, TODAY).availableNow).toBe(500);
});
it("15 Dashboard e resumo reconciliam e novembro não desconta outubro", () => {
  const d = base(); const g = d.goals[0]; if (!g) throw Error(); g.reservations = [{ id: "n", month: "2026-11", amount: 200 }];
  expect(freeToSpendBreakdown(d, TODAY, "2026-10").availableNow).toBe(1400); expect(freeToSpendBreakdown(d, TODAY, "2026-11").availableForecast).toBe(1200);
  expect(planSummary(d, "2026-11", TODAY).projectedFreeToSpend).toBe(1200); expect(monthCashView(d, "2026-11", TODAY).projectedEnd).toBe(1400);
});
it("16 saldo transita e reserva existente persiste sem novo evento", () => {
  const d = funded(); expect(monthCashView(d, "2026-11", TODAY).carriedIn).toBe(500);
  expect(freeToSpendBreakdown(d, TODAY, "2026-11").availableForecast).toBe(500);
  const noExpense = funded(); noExpense.plans = {}; expect(monthCashView(noExpense, "2026-11", TODAY).carriedIn).toBe(1400); expect(freeToSpendBreakdown(noExpense, TODAY, "2026-11").availableForecast).toBe(500); expect(noExpense.jarMovements).toHaveLength(1);
});
it("17 confirmações repetidas no mesmo render não duplicam reserva nem pagamento", async () => {
  const r = await setup(); act(() => { r.current.realizeGoalReservation("g", "r", { amount: 150, accountId: "b", date: TODAY }); expect(r.current.realizeGoalReservation("g", "r", { amount: 150, accountId: "b", date: TODAY })).toMatch(/já/); }); expect(r.current.data.jarMovements).toHaveLength(1);
  act(() => r.current.addPlannedExpense("2026-10", { description: "x", amount: 150, goalId: "g" })); const id = r.current.data.plans["2026-10"]?.expenses[0]?.id; if (!id) throw Error();
  act(() => { r.current.markPlannedExpenseDone("2026-10", id, { ...actual, amount: 150, goalReservationUse: 150 }); expect(r.current.markPlannedExpenseDone("2026-10", id, { ...actual, amount: 150, goalReservationUse: 150 })).toMatch(/já/); }); expect(r.current.data.movements).toHaveLength(1);
});
it("18 registos antigos preservados, migração aditiva e backup completo", async () => {
  const d = base(); d.movements = [{ id: "old", type: "income", amount: 10, description: "Histórico fictício", date: "2026-09-30", accountId: "b", createdAt: T }];
  const g = d.goals[0]; if (!g) throw Error(); delete g.reservations;
  const r = await setup(d); expect(r.current.data.movements).toEqual(d.movements); expect(localStorage.getItem("financas.v1.backup-pre-goal-plans")).toBe(JSON.stringify(d));
  act(() => r.current.saveGoalPlan("g", [{ month: "2026-10", amount: 200 }])); expect(validateBackup(JSON.stringify(buildBackup(r.current.data))).data).toEqual(r.current.data);
});
it("coverage allocates 700 once across two 900 expenses; expected 200 is not actual", () => {
  const d = funded(base(), 700); const g = d.goals[0]; if (!g) throw Error(); g.reservations = [{ id: "r", month: "2026-10", amount: 200 }];
  d.plans["2026-11"] = { ...emptyPlan("2026-11"), expenses: [{ id: "e2", amount: 900, description: "x", goalId: "g", date: "2026-11-01" }] };
  expect(goalExpenseCoverage(d, TODAY).map((c) => [c.covered, c.expectedCovered])).toEqual([[700,900],[0,0]]);
});
it("linked payment edits validate used funds and deletion restores jar and plan", async () => {
  const r = await setup(funded()); act(() => r.current.markPlannedExpenseDone("2026-10", "e", actual)); const id = r.current.data.movements[0]?.id; if (!id) throw Error();
  act(() => expect(r.current.editMovement(id, { amount: 800 })).toMatch(/inferior/));
  act(() => expect(r.current.editMovement(id, { amount: 950 })).toBeNull()); expect(jarBalance(r.current.data, "g")).toBe(0); expect(moneyNow(r.current.data).total).toBe(450);
  expect(validateBackup(JSON.stringify(buildBackup(r.current.data))).ok).toBe(true);
  act(() => r.current.removeMovement(id)); expect(jarBalance(r.current.data, "g")).toBe(900); expect(r.current.data.plans["2026-10"]?.expenses[0]?.movementId).toBeUndefined();
});
it("consumed reservation cannot be reversed and completed plan keeps its history", async () => {
  const d = funded(); const g = d.goals[0]; if (!g) throw Error(); g.reservations = [{ id: "r", month: "2026-10", amount: 900, jarMovementId: "saved" }]; const j = d.jarMovements[0]; if (!j) throw Error(); j.reservationId = "r";
  const r = await setup(d); act(() => r.current.markPlannedExpenseDone("2026-10", "e", actual));
  act(() => expect(r.current.reverseGoalReservation("g", "r")).toMatch(/utilizada/)); act(() => expect(r.current.updateGoalReservation("g", "r", 800)).toMatch(/histórico/));
  expect(checkIntegrity(r.current.data, TODAY).issues.filter((i) => i.severity === "erro")).toEqual([]);
});
it("restore rejects orphan/duplicate funding links and malformed schedules", () => {
  const d = funded(); d.jarMovements.push({ id: "bad", goalId: "g", direction: "withdraw", amount: 5, date: TODAY, accountId: "b", createdAt: T, expenseMovementId: "missing" });
  expect(validateBackup(JSON.stringify(buildBackup(d))).ok).toBe(false);
  const backup = buildBackup(base()); const raw = JSON.parse(JSON.stringify(backup)); raw.data.goals[0].reservations = "invalid";
  expect(validateBackup(JSON.stringify(raw)).ok).toBe(false);
});

it("partial shortfall redistribution is a suggestion of 250 each, preserving 300 history", async () => {
  const r = await setup(); act(() => r.current.realizeGoalReservation("g", "r", { amount: 150, date: TODAY, accountId: "b" }));
  const goal = r.current.data.goals[0]; if (!goal) throw Error();
  expect(suggestedGoalRevision(r.current.data, goal, "2026-10", "2027-02-01").map((e) => e.amount)).toEqual([300,250,250,250]);
  expect(goal.reservations?.map((e) => e.amount)).toEqual([300,200,200,200]);
});
it("historical funded payment cannot consume a later payment's existing reserve", async () => {
  const d = funded(); d.jarMovements.push({ id: "withdraw", goalId: "g", direction: "withdraw", amount: 900, date: TODAY, accountId: "b", createdAt: T });
  const r = await setup(d); const before = JSON.stringify(r.current.data);
  act(() => expect(r.current.markPlannedExpenseDone("2026-10", "e", { ...actual, date: "2026-10-10" })).toMatch(/utilizada/));
  expect(JSON.stringify(r.current.data)).toBe(before);
});
