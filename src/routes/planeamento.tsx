import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { accountsWithBalances, getPlan, planSummary } from "@/finance/engine";
import {
  currentMonthKey,
  formatDate,
  formatEUR,
  formatMonth,
  parseAmount,
  todayISO,
} from "@/finance/format";
import { useFinance } from "@/finance/store";
import {
  EmptyState,
  Field,
  Money,
  MonthNav,
  PageHeader,
  Panel,
  StatRow,
  fieldClass,
} from "@/components/finance/ui";

export const Route = createFileRoute("/planeamento")({
  head: () => ({
    meta: [
      { title: "Planeamento — Finanças" },
      {
        name: "description",
        content:
          "Organize o mês: receitas previstas, compromissos planeados, dinheiro reservado e orçamento pessoal.",
      },
      { property: "og:title", content: "Planeamento — Finanças" },
      {
        property: "og:description",
        content: "O plano mensal do seu dinheiro, com livre para gastar calculado.",
      },
    ],
  }),
  component: Planeamento,
});

function Planeamento() {
  const {
    data,
    ready,
    addPlannedIncome,
    removePlannedIncome,
    addPlannedExpense,
    removePlannedExpense,
    markPlannedExpenseDone,
    unmarkPlannedExpense,
    updatePlan,
  } = useFinance();

  const [month, setMonth] = useState(currentMonthKey());
  const [incDesc, setIncDesc] = useState("");
  const [incAmount, setIncAmount] = useState("");
  const [incDate, setIncDate] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expDate, setExpDate] = useState("");
  const [expCategory, setExpCategory] = useState("");
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const [doneAmount, setDoneAmount] = useState("");
  const [doneDate, setDoneDate] = useState(todayISO());
  const [doneAccount, setDoneAccount] = useState("");

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const plan = getPlan(data, month);
  const summary = planSummary(data, month, currentMonthKey());
  const accounts = accountsWithBalances(data);
  const categories = data.categories.filter((c) => !c.archived);
  const categoryName = (id?: string) =>
    data.categories.find((c) => c.id === id)?.name ?? "";

  const movementOf = (id?: string) => data.movements.find((m) => m.id === id);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Planeamento"
        subtitle="Como organizou o seu dinheiro para este mês. O plano nunca altera os saldos reais."
      >
        <MonthNav month={month} onChange={setMonth} />
      </PageHeader>

      {/* RESUMO */}
      <Panel title={`Resumo do plano · ${formatMonth(month)}`}>
        <div className="divide-y divide-border/60">
          <StatRow
            label="Posição inicial"
            value={summary.openingPosition}
            hint="dinheiro acessível no início do mês"
          />
          <StatRow label="+ Receitas previstas" value={summary.expectedIncome} tone="positive" />
          <StatRow
            label="− Compromissos planeados"
            value={-summary.plannedCommitments}
            tone="negative"
          />
          <StatRow
            label="− Orçamento pessoal"
            value={-summary.personalBudget}
            tone="negative"
          />
          <StatRow
            label="= Posição final prevista"
            value={summary.expectedEndingPosition}
            strong
          />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border px-4 py-3">
            <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
              Reservado
            </p>
            <p className="mt-1 font-display text-xl font-semibold tabular-nums">
              {formatEUR(summary.reserved)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Continua a ser dinheiro seu — só não está disponível para gastar.
            </p>
          </div>
          <div className="rounded-xl border border-primary/30 bg-accent/60 px-4 py-3">
            <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
              Livre para gastar
            </p>
            <p className="mt-1 font-display text-xl font-semibold tabular-nums">
              {formatEUR(summary.freeToSpend)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Dinheiro agora − reservado − compromissos ainda não pagos.
            </p>
          </div>
        </div>
      </Panel>

      {/* RESERVADO E ORÇAMENTO */}
      <Panel title="Reserva e orçamento pessoal">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Dinheiro reservado (€)">
            <input
              className={fieldClass}
              defaultValue={String(plan.reserved)}
              key={`res-${month}`}
              inputMode="decimal"
              onBlur={(e) => updatePlan(month, { reserved: parseAmount(e.target.value) })}
            />
          </Field>
          <Field label="Orçamento pessoal do mês (€)">
            <input
              className={fieldClass}
              defaultValue={String(plan.personalBudget)}
              key={`bud-${month}`}
              inputMode="decimal"
              onBlur={(e) =>
                updatePlan(month, { personalBudget: parseAmount(e.target.value) })
              }
            />
          </Field>
        </div>
      </Panel>

      {/* RECEITAS PREVISTAS */}
      <Panel title="Receitas previstas">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Descrição" className="sm:col-span-2">
            <input
              className={fieldClass}
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
            />
          </Field>
          <Field label="Valor (€)">
            <input
              className={fieldClass}
              value={incAmount}
              onChange={(e) => setIncAmount(e.target.value)}
              inputMode="decimal"
            />
          </Field>
          <Field label="Data prevista">
            <input
              type="date"
              className={fieldClass}
              value={incDate}
              onChange={(e) => setIncDate(e.target.value)}
            />
          </Field>
        </div>
        <button
          type="button"
          onClick={() => {
            const v = parseAmount(incAmount);
            if (!incDesc.trim() || v <= 0) { toast.error("Preencha descrição e valor."); return; }
            addPlannedIncome(month, {
              description: incDesc.trim(),
              amount: v,
              date: incDate || undefined,
            });
            setIncDesc("");
            setIncAmount("");
            setIncDate("");
          }}
          className="mt-3 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Adicionar receita prevista
        </button>

        {plan.incomes.length === 0 ? (
          <div className="mt-4">
            <EmptyState>Sem receitas previstas para este mês.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-border/60">
            {plan.incomes.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{i.description}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(i.date)}</p>
                </div>
                <Money value={i.amount} tone="neutral" className="text-sm" />
                <button
                  type="button"
                  onClick={() => removePlannedIncome(month, i.id)}
                  className="text-xs text-destructive underline"
                >
                  Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* COMPROMISSOS */}
      <Panel title="Compromissos / despesas planeadas">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Descrição">
            <input
              className={fieldClass}
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
            />
          </Field>
          <Field label="Valor (€)">
            <input
              className={fieldClass}
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              inputMode="decimal"
            />
          </Field>
          <Field label="Data prevista">
            <input
              type="date"
              className={fieldClass}
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
            />
          </Field>
          <Field label="Categoria">
            <select
              className={fieldClass}
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <button
          type="button"
          onClick={() => {
            const v = parseAmount(expAmount);
            if (!expDesc.trim() || v <= 0) { toast.error("Preencha descrição e valor."); return; }
            addPlannedExpense(month, {
              description: expDesc.trim(),
              amount: v,
              date: expDate || undefined,
              categoryId: expCategory || undefined,
            });
            setExpDesc("");
            setExpAmount("");
            setExpDate("");
          }}
          className="mt-3 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Adicionar compromisso
        </button>

        {plan.expenses.length === 0 ? (
          <div className="mt-4">
            <EmptyState>Sem compromissos planeados para este mês.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {plan.expenses.map((e) => {
              const mov = movementOf(e.movementId);
              return (
                <li key={e.id} className="rounded-xl border border-border p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{e.description}</p>
                      <p className="text-xs text-muted-foreground">
                        Planeado {formatEUR(e.amount)} · {formatDate(e.date)}
                        {e.categoryId ? ` · ${categoryName(e.categoryId)}` : ""}
                      </p>
                    </div>
                    {mov ? (
                      <div className="text-right text-xs">
                        <p className="text-muted-foreground">
                          Real {formatEUR(mov.amount)} · {formatDate(mov.date)}
                        </p>
                        <p>
                          Diferença <Money value={mov.amount - e.amount} signed />
                        </p>
                        <button
                          type="button"
                          onClick={() => unmarkPlannedExpense(month, e.id)}
                          className="text-destructive underline"
                        >
                          Anular realização
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDoneFor(doneFor === e.id ? null : e.id);
                          setDoneAmount(String(e.amount));
                          setDoneDate(todayISO());
                        }}
                        className="text-sm font-medium text-primary underline"
                      >
                        Marcar como realizado
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removePlannedExpense(month, e.id)}
                      className="text-xs text-destructive underline"
                    >
                      Remover
                    </button>
                  </div>

                  {doneFor === e.id && !mov ? (
                    <div className="mt-3 grid gap-3 rounded-lg bg-muted/60 p-3 sm:grid-cols-3">
                      <Field label="Valor real (€)">
                        <input
                          className={fieldClass}
                          value={doneAmount}
                          onChange={(ev) => setDoneAmount(ev.target.value)}
                          inputMode="decimal"
                        />
                      </Field>
                      <Field label="Data real">
                        <input
                          type="date"
                          className={fieldClass}
                          value={doneDate}
                          onChange={(ev) => setDoneDate(ev.target.value)}
                        />
                      </Field>
                      <Field label="Conta de pagamento">
                        <select
                          className={fieldClass}
                          value={doneAccount}
                          onChange={(ev) => setDoneAccount(ev.target.value)}
                        >
                          <option value="">Escolher…</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          onClick={() => {
                            const v = parseAmount(doneAmount);
                            if (v <= 0) { toast.error("Indique o valor real."); return; }
                            if (!doneAccount) { toast.error("Escolha a conta."); return; }
                            markPlannedExpenseDone(month, e.id, {
                              amount: v,
                              date: doneDate,
                              accountId: doneAccount,
                              categoryId: e.categoryId,
                            });
                            setDoneFor(null);
                            toast.success("Despesa registada nas movimentações.");
                          }}
                          className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          Confirmar
                        </button>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Cria um único movimento real ligado a este compromisso — sem
                          duplicar valores.
                        </p>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
