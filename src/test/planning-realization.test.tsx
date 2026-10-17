import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinanceProvider, useFinance } from "@/finance/store";
import { emptyData, emptyPlan } from "@/finance/types";
import { accountsWithBalances, freeToSpendBreakdown, monthCashView, movementTotals, pendingPlannedIncome, plannedDifference, plannedMovement, planSummary } from "@/finance/engine";
import { buildBackup, validateBackup } from "@/finance/backup";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-10-17T12:00:00Z")); });
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });
it("confirmar e anular o plano mantém uma única saída ligada", async () => {
  const d = emptyData();
  d.accounts.push({ id: "b", name: "Banco fictício", type: "bank", initialBalance: 1000, createdAt: "" });
  d.plans["2026-10"] = { ...emptyPlan("2026-10"), expenses: [{ id: "e", description: "Despesa fictícia", amount: 100 }] };
  localStorage.setItem("financas.v1", JSON.stringify(d));
  const { result } = renderHook(() => useFinance(), { wrapper: FinanceProvider });
  await waitFor(() => expect(result.current.ready).toBe(true));
  const args = { accountId: "b", amount: 90, date: "2026-10-10" };
  act(() => result.current.markPlannedExpenseDone("2026-10", "e", args));
  expect(planSummary(result.current.data, "2026-10", "2026-10-17").realizedPayments).toBe(90);
  expect(planSummary(result.current.data, "2026-10", "2026-10-17").pendingCommitments).toBe(0);
  act(() => result.current.markPlannedExpenseDone("2026-10", "e", args));
  expect(result.current.data.movements).toHaveLength(1);
  act(() => result.current.unmarkPlannedExpense("2026-10", "e"));
  expect(result.current.data.movements).toHaveLength(0);
  expect(planSummary(result.current.data, "2026-10", "2026-10-17").pendingCommitments).toBe(100);
  expect(result.current.data.plans["2026-10"]?.expenses).toHaveLength(1);
});

async function setup() {
  const d = emptyData();
  d.accounts.push({ id: "b", name: "Banco fictício", type: "bank", initialBalance: 500, createdAt: "" }, { id: "w", name: "Conta fictícia", type: "bank", initialBalance: 0, createdAt: "" });
  d.categories.push({ id: "cat", name: "Categoria fictícia" });
  d.movements.push({ id: "old", type: "income", description: "Anterior", amount: 20, date: "2026-09-01", accountId: "b", createdAt: "" });
  d.plans["2026-10"] = { ...emptyPlan("2026-10"), incomes: [{ id: "i", description: "Ordenado", amount: 100, date: "2026-10-30" }], expenses: [{ id: "e", description: "Despesa", amount: 50, date: "2026-10-20", categoryId: "cat" }] };
  localStorage.setItem("financas.v1", JSON.stringify(d));
  const hook = renderHook(() => useFinance(), { wrapper: FinanceProvider });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return { ...hook, original: d };
}
const actual = { amount: 95, date: "2026-10-16", accountId: "w", categoryId: "cat", description: "Ordenado recebido", notes: "Valor confirmado" };
const monthly = (d: ReturnType<typeof emptyData>) => planSummary(d, "2026-10", "2026-10-17");
const balance = (d: ReturnType<typeof emptyData>, id: string) => accountsWithBalances(d).find((a) => a.id === id)?.balance;

describe("realização integrada de planos", () => {
  it("cria receita real com IDs recíprocos", async () => {
    const { result } = await setup();
    act(() => expect(result.current.markPlannedIncomeDone("2026-10", "i", actual)).toBeNull());
    const item = result.current.data.plans["2026-10"]?.incomes[0];
    if (!item) throw new Error("Plano em falta");
    expect(plannedMovement(result.current.data, item, "income")).toMatchObject({ id: item.movementId, type: "income", plannedItemId: "i", description: "Ordenado recebido", notes: "Valor confirmado", categoryId: "cat" });
  });
  it("realiza integralmente 100 por 95 sem criar 5 a receber", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(result.current.data.movements.find((m) => m.plannedItemId === "i")?.amount).toBe(95);
    expect(plannedDifference(100, 95)).toBe(-5);
    expect(result.current.data.receivables).toHaveLength(0);
    expect(monthly(result.current.data).expectedIncome).toBe(0);
  });
  it("preserva data prevista e permite data real diferente", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(result.current.data.plans["2026-10"]?.incomes[0]?.date).toBe("2026-10-30");
    expect(result.current.data.movements.find((m) => m.plannedItemId === "i")?.date).toBe("2026-10-16");
  });
  it("credita apenas a conta escolhida", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(balance(result.current.data, "w")).toBe(95);
    expect(balance(result.current.data, "b")).toBe(520);
  });
  it("entra no histórico comum de Movimentações", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(movementTotals(result.current.data.movements.filter((m) => m.date.startsWith("2026-10"))).income).toBe(95);
  });
  it("mantém valor original e histórico planeado", async () => {
    const { result, original } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(result.current.data.plans["2026-10"]?.incomes).toHaveLength(1);
    expect(result.current.data.plans["2026-10"]?.incomes[0]).toMatchObject(original.plans["2026-10"]?.incomes[0] ?? {});
  });
  it("retira previsão original e usa apenas valor real no fecho", async () => {
    const { result } = await setup();
    expect(monthly(result.current.data).expectedEndingPosition).toBe(570);
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(pendingPlannedIncome(result.current.data, "2026-10", "2026-10-17")).toBe(0);
    expect(monthly(result.current.data).expectedEndingPosition).toBe(565);
  });
  it("Dashboard, livre e Planeamento partilham os valores reais", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(monthCashView(result.current.data, "2026-10", "2026-10-17").accountsTotal).toBe(615);
    expect(freeToSpendBreakdown(result.current.data, "2026-10-17").expectedIncome).toBe(0);
    expect(monthly(result.current.data).actualCash).toBe(615);
  });
  it("Relatórios inclui a receita real e não o valor planeado", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(movementTotals(result.current.data.movements).income).toBe(115);
    expect(monthly(result.current.data).realizedIncome).toBe(95);
  });
  it("bloqueia confirmação repetida incluindo chamadas no mesmo render", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(result.current.data.movements.filter((m) => m.plannedItemId === "i")).toHaveLength(1);
    act(() => expect(result.current.markPlannedIncomeDone("2026-10", "i", actual)).toBe("Este item já foi realizado."));
  });
  it("paga despesa ordinária com valor real e elimina compromisso", async () => {
    const { result } = await setup();
    act(() => expect(result.current.markPlannedExpenseDone("2026-10", "e", { ...actual, amount: 45, accountId: "b" })).toBeNull());
    expect(balance(result.current.data, "b")).toBe(475);
    expect(monthly(result.current.data).pendingCommitments).toBe(0);
    expect(monthly(result.current.data).realizedPayments).toBe(45);
    expect(result.current.data.plans["2026-10"]?.expenses[0]?.amount).toBe(50);
  });
  it("faturas não são itens realizáveis como despesa ordinária", async () => {
    const { result } = await setup();
    act(() => expect(result.current.markPlannedExpenseDone("2026-10", "c:2026-10", actual)).toBe("Item planeado não encontrado."));
    expect(result.current.data.cardPayments).toHaveLength(0);
    expect(result.current.data.movements).toHaveLength(1);
  });
  it("ocorrências de assinaturas não usam confirmação de plano", async () => {
    const { result } = await setup();
    act(() => expect(result.current.markPlannedExpenseDone("2026-10", "s:2026-10-10", actual)).toBe("Item planeado não encontrado."));
    expect(result.current.data.subscriptionPayments).toHaveLength(0);
    expect(result.current.data.movements).toHaveLength(1);
  });
  it("anula apenas movimento ligado e reabre previsão uma vez", async () => {
    const { result, original } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    act(() => expect(result.current.unmarkPlannedIncome("2026-10", "i")).toBeNull());
    act(() => { result.current.unmarkPlannedIncome("2026-10", "i"); });
    expect(result.current.data.movements).toEqual(original.movements);
    expect(monthly(result.current.data).expectedIncome).toBe(100);
    expect(balance(result.current.data, "w")).toBe(0);
  });
  it("preserva registos existentes e recarrega ligação persistida", async () => {
    const { result, original, unmount } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(result.current.data.movements[0]).toEqual(original.movements[0]);
    expect(result.current.data.accounts).toEqual(original.accounts);
    unmount();
    const next = renderHook(() => useFinance(), { wrapper: FinanceProvider });
    await waitFor(() => expect(next.result.current.ready).toBe(true));
    expect(monthly(next.result.current.data).expectedIncome).toBe(0);
    expect(next.result.current.data.movements).toHaveLength(2);
  });
  it("editar movimento recalcula real, diferença e saldo sem perder ligação", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    const mov = result.current.data.movements.find((m) => m.plannedItemId === "i");
    if (!mov) throw new Error("Movimento em falta");
    act(() => expect(result.current.editMovement(mov.id, { amount: 90, date: "2026-10-15", accountId: "b" })).toBeNull());
    expect(balance(result.current.data, "b")).toBe(610);
    expect(balance(result.current.data, "w")).toBe(0);
    expect(monthly(result.current.data).expectedIncome).toBe(0);
    expect(result.current.data.movements.find((m) => m.id === mov.id)).toMatchObject({ plannedItemId: "i", amount: 90, date: "2026-10-15" });
  });
  it("eliminar movimento reabre plano sem deixar falso realizado", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    const id = result.current.data.plans["2026-10"]?.incomes[0]?.movementId;
    if (!id) throw new Error("Ligação em falta");
    act(() => { result.current.removeMovement(id); });
    expect(result.current.data.plans["2026-10"]?.incomes[0]?.movementId).toBeUndefined();
    expect(monthly(result.current.data).expectedIncome).toBe(100);
  });
  it("não permite remover plano realizado e apagar histórico silenciosamente", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); result.current.markPlannedExpenseDone("2026-10", "e", actual); });
    act(() => { result.current.removePlannedIncome("2026-10", "i"); result.current.removePlannedExpense("2026-10", "e"); });
    expect(result.current.data.movements).toHaveLength(3);
    expect(result.current.data.plans["2026-10"]?.incomes).toHaveLength(1);
    expect(result.current.data.plans["2026-10"]?.expenses).toHaveLength(1);
  });
  it("valor, data e conta inválidos não são guardados", async () => {
    const { result, original } = await setup();
    for (const patch of [{ amount: 0 }, { amount: NaN }, { amount: Infinity }, { date: "2026-02-30" }, { date: "2026-10-30" }, { accountId: "missing" }, { categoryId: "missing" }]) {
      act(() => expect(result.current.markPlannedIncomeDone("2026-10", "i", { ...actual, ...patch })).toBeTypeOf("string"));
    }
    expect(result.current.data).toEqual(original);
  });
  it("backup conserva ligação e aceita receita realizada", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    const check = validateBackup(JSON.stringify(buildBackup(result.current.data)));
    expect(check.ok).toBe(true);
    expect(check.data?.plans["2026-10"]?.incomes[0]?.movementId).toBe(result.current.data.plans["2026-10"]?.incomes[0]?.movementId);
  });
  it("realização altera saldo trazido seguinte usando só o recebido", async () => {
    const { result } = await setup();
    act(() => { result.current.markPlannedIncomeDone("2026-10", "i", actual); });
    expect(monthCashView(result.current.data, "2026-11", "2026-10-17").carriedIn).toBe(565);
  });
});