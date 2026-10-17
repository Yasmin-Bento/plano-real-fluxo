import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Modal, ghostBtn, primaryBtn } from "@/components/finance/dialogs";
import { toast } from "sonner";
import { accountsWithBalances, addMonths, getPlan, planSummary, statementsDueInMonth, subscriptionOccurrences, subscriptionPlanningLabel } from "@/finance/engine";
import {
  currentMonthKey,
  formatDate,
  formatEUR,
  formatMoney,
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
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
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
    updatePlannedIncome,
    updatePlannedExpense,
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
  const [editItem, setEditItem] = useState<{ kind: "income" | "expense"; id: string } | null>(null);
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const [doneAmount, setDoneAmount] = useState("");
  const [doneDate, setDoneDate] = useState(todayISO());
  const [doneAccount, setDoneAccount] = useState("");

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const plan = getPlan(data, month);
  const summary = planSummary(data, month, todayISO());
  const cardDue = statementsDueInMonth(data, month);
  const subOccurrences = subscriptionOccurrences(data, `${month}-01`, addMonths(month, 1) + "-01").filter(
    (o) => o.date.slice(0, 7) === month,
  );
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
          <StatRow label="+ Receitas realizadas" value={summary.realizedIncome} tone="positive" hint="inclui devoluções recebidas" />
          <StatRow label="+ Receitas ainda previstas" value={summary.expectedIncome} tone="positive" />
          <StatRow label="− Pagamentos realizados" value={-summary.realizedPayments} tone="negative" hint="inclui empréstimos e faturas pagas" />
          <StatRow
            label="− Compromissos ainda pendentes"
            value={-summary.pendingCommitments}
            tone="negative"
            hint={
              [
                summary.cardStatementsDue > 0.005 ? "inclui faturas de cartão" : "",
                summary.subscriptionForecast > 0.005 ? "inclui assinaturas previstas" : "",
              ]
                .filter(Boolean)
                .join(" · ") || undefined
            }
          />
          <StatRow
            label="= Posição final prevista"
            value={summary.expectedEndingPosition}
            strong
          />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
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
              Livre para gastar agora
            </p>
            <p className="mt-1 font-display text-xl font-semibold tabular-nums">
              {formatEUR(summary.freeToSpend)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Dinheiro agora − reservado − compromissos ainda não pagos.
            </p>
          </div>
          <div className="rounded-xl border border-border px-4 py-3">
            <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Livre para gastar previsto</p>
            <p className="mt-1 font-display text-xl font-semibold tabular-nums">{formatEUR(summary.projectedFreeToSpend)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Posição final prevista − reservado.</p>
          </div>
        </div>
      </Panel>

      {cardDue.length > 0 ? (
        <Panel
          title="Faturas de cartão a pagar"
          description="Uma obrigação por fatura, incluindo compras e assinaturas previstas. Confirme as cobranças antes de pagar a fatura na página do cartão."
        >
          <ul className="divide-y divide-border/60 text-sm">
            {cardDue.map((st) => (
              <li key={st.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link to="/cartoes/$cardId" params={{ cardId: st.cardId }} className="underline">
                  Fatura {st.cardName} — {formatMonth(st.month)}
                </Link>
                <span className="text-xs text-muted-foreground">vence {formatDate(st.dueDate)}</span>
                <span className="tabular-nums">
                  {formatEUR(st.total)}
                  {st.missingRate ? <span className="ml-1 text-xs text-destructive">Sem taxa de câmbio — previsão incompleta</span> : null}
                  {st.paid > 0.005 ? <span className="text-xs text-muted-foreground"> · falta {formatEUR(st.remaining)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {subOccurrences.length > 0 ? (
        <Panel
          title="Assinaturas previstas"
          description="Cobranças ainda não confirmadas deste mês. Confirme cada pagamento na página Assinaturas — só aí é que o custo passa a ser real."
          action={
            <Link to="/assinaturas" className="text-sm font-medium text-primary underline">
              Ver assinaturas
            </Link>
          }
        >
          <ul className="divide-y divide-border/60 text-sm">
            {subOccurrences.map((o) => (
              <li key={o.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span>{o.subscription.name}</span>
                  <p className="mt-1 text-xs text-muted-foreground">{subscriptionPlanningLabel(data, o)}</p>
                </div>
                <span className="text-xs text-muted-foreground">prevista para {formatDate(o.date)}</span>
                <span className="tabular-nums">
                  {formatMoney(o.subscription.amount, o.subscription.currency)}
                  {o.estimatedMain !== null && o.subscription.currency !== (data.settings?.mainCurrency ?? "EUR") ? (
                    <span className="text-xs text-muted-foreground"> · ≈ {formatEUR(o.estimatedMain)}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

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
                  onClick={() => setEditItem({ kind: "income", id: i.id })}
                  className="text-xs text-primary underline"
                >
                  Editar
                </button>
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
                      onClick={() => setEditItem({ kind: "expense", id: e.id })}
                      className="text-xs text-primary underline"
                    >
                      Editar
                    </button>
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
      {editItem ? (
        <PlannedEditDialog
          kind={editItem.kind}
          item={
            editItem.kind === "income"
              ? plan.incomes.find((i) => i.id === editItem.id)
              : plan.expenses.find((x) => x.id === editItem.id)
          }
          categories={categories}
          onClose={() => setEditItem(null)}
          onSave={(patch) => {
            if (editItem.kind === "income") updatePlannedIncome(month, editItem.id, patch);
            else updatePlannedExpense(month, editItem.id, patch);
            toast.success("Item planeado atualizado.");
            setEditItem(null);
          }}
        />
      ) : null}
    </div>
  );
}

function PlannedEditDialog({
  kind,
  item,
  categories,
  onClose,
  onSave,
}: {
  kind: "income" | "expense";
  item: { description: string; amount: number; date?: string | undefined; categoryId?: string | undefined } | undefined;
  categories: { id: string; name: string }[];
  onClose: () => void;
  onSave: (p: { description: string; amount: number; date: string | undefined; categoryId?: string | undefined }) => void;
}) {
  const [description, setDescription] = useState(item?.description ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount).replace(".", ",") : "");
  const [date, setDate] = useState(item?.date ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? "");
  const [error, setError] = useState<string | null>(null);
  if (!item) return null;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={kind === "income" ? "Editar receita prevista" : "Editar compromisso"} description="Alterar o plano nunca altera os saldos reais.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Descrição" className="sm:col-span-2">
          <input className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Valor planeado (€)">
          <input className={fieldClass} value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Data prevista">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {kind === "expense" ? (
          <Field label="Categoria">
            <select className={fieldClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
      {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={onClose}>Cancelar</button>
        <button
          type="button"
          className={primaryBtn}
          onClick={() => {
            const v = parseAmount(amount);
            if (!description.trim() || v <= 0) { setError("Preencha descrição e um valor maior que zero."); return; }
            onSave({
              description: description.trim(),
              amount: v,
              date: date || undefined,
              ...(kind === "expense" ? { categoryId: categoryId || undefined } : {}),
            });
          }}
        >
          Guardar
        </button>
      </div>
      {kind === "expense" ? <p className="text-xs text-muted-foreground">Se já foi realizado, o valor real edita-se em Movimentações.</p> : null}
    </Modal>
  );
}