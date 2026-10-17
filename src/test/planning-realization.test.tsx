import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { FinanceProvider, useFinance } from "@/finance/store";
import { emptyData, emptyPlan } from "@/finance/types";
import { planSummary } from "@/finance/engine";

afterEach(() => { cleanup(); localStorage.clear(); });
it("confirmation et annulation du plan conservent une seule sortie liée", async () => {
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