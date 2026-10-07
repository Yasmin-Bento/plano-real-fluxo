import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { accountsWithBalances, monthFlow, monthOf } from "@/finance/engine";
import {
  currentMonthKey,
  formatDate,
  formatEUR,
  formatMonth,
  parseAmount,
  todayISO,
} from "@/finance/format";
import { useFinance } from "@/finance/store";
import { MOVEMENT_TYPE_LABELS, type MovementType } from "@/finance/types";
import {
  EmptyState,
  Field,
  Money,
  MonthNav,
  PageHeader,
  Panel,
  fieldClass,
} from "@/components/finance/ui";

export const Route = createFileRoute("/movimentacoes")({
  head: () => ({
    meta: [
      { title: "Movimentações — Finanças" },
      {
        name: "description",
        content:
          "Registe despesas, receitas, transferências internas, empréstimos e devoluções com atualização automática dos saldos.",
      },
      { property: "og:title", content: "Movimentações — Finanças" },
      {
        property: "og:description",
        content: "O histórico real do seu dinheiro, mês a mês.",
      },
    ],
  }),
  component: Movimentacoes,
});

function Movimentacoes() {
  const { data, ready, addMovement, removeMovement } = useFinance();
  const [month, setMonth] = useState(currentMonthKey());
  const [type, setType] = useState<MovementType>("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [notes, setNotes] = useState("");

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const accounts = accountsWithBalances(data);
  const categories = data.categories.filter((c) => !c.archived);
  const flow = monthFlow(data, month);
  const movements = data.movements
    .filter((m) => monthOf(m.date) === month)
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));

  const accountName = (id?: string) =>
    data.accounts.find((a) => a.id === id)?.name ?? "—";

  const submit = () => {
    const value = parseAmount(amount);
    if (value <= 0) {
      toast.error("Indique um valor maior que zero.");
      return;
    }
    if (type === "transfer") {
      if (!fromAccountId || !toAccountId || fromAccountId === toAccountId) {
        toast.error("Escolha duas contas diferentes para a transferência.");
        return;
      }
    } else if (!accountId) {
      toast.error("Escolha a conta.");
      return;
    }
    addMovement({
      type,
      description: description.trim() || MOVEMENT_TYPE_LABELS[type],
      amount: value,
      date,
      categoryId: type === "expense" || type === "income" ? categoryId || undefined : undefined,
      accountId: type === "transfer" ? undefined : accountId,
      fromAccountId: type === "transfer" ? fromAccountId : undefined,
      toAccountId: type === "transfer" ? toAccountId : undefined,
      notes: notes.trim() || undefined,
    });
    setDescription("");
    setAmount("");
    setNotes("");
    toast.success("Movimento registado.");
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Movimentações"
        subtitle="O que realmente aconteceu ao seu dinheiro. Os saldos atualizam automaticamente."
      >
        <MonthNav month={month} onChange={setMonth} />
      </PageHeader>

      {accounts.length === 0 ? (
        <Panel>
          <EmptyState>Crie primeiro as suas contas em Configurações.</EmptyState>
        </Panel>
      ) : (
        <Panel title="Registar movimento">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">
              <select
                className={fieldClass}
                value={type}
                onChange={(e) => setType(e.target.value as MovementType)}
              >
                {(
                  ["expense", "income", "transfer", "loan", "repayment"] as MovementType[]
                ).map((t) => (
                  <option key={t} value={t}>
                    {MOVEMENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Descrição">
              <input
                className={fieldClass}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <Field label="Valor (€)">
              <input
                className={fieldClass}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                placeholder="0,00"
              />
            </Field>
            <Field label="Data">
              <input
                type="date"
                className={fieldClass}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>

            {type === "transfer" ? (
              <>
                <Field label="De">
                  <select
                    className={fieldClass}
                    value={fromAccountId}
                    onChange={(e) => setFromAccountId(e.target.value)}
                  >
                    <option value="">Escolher…</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Para">
                  <select
                    className={fieldClass}
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                  >
                    <option value="">Escolher…</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            ) : (
              <Field label="Conta">
                <select
                  className={fieldClass}
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  <option value="">Escolher…</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {formatEUR(a.balance)}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {type === "expense" || type === "income" ? (
              <Field label="Categoria">
                <select
                  className={fieldClass}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">Sem categoria</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}

            <Field label="Notas" className="sm:col-span-2">
              <input
                className={fieldClass}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </div>

          {type === "transfer" ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Transferências internas não são receita nem despesa e não alteram o total de
              dinheiro que tem.
            </p>
          ) : null}
          {type === "loan" || type === "repayment" ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Para empréstimos e devoluções com acompanhamento por pessoa, use a página A
              Receber.
            </p>
          ) : null}

          <button
            type="button"
            onClick={submit}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Registar
          </button>
        </Panel>
      )}

      <Panel title={`Resumo de ${formatMonth(month)}`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <SmallStat label="Entradas" value={flow.income} tone="positive" />
          <SmallStat label="Saídas" value={flow.expenses} tone="negative" />
          <SmallStat label="Balanço" value={flow.balance} tone="auto" />
        </div>
      </Panel>

      <Panel title="Histórico do mês">
        {movements.length === 0 ? (
          <EmptyState>Sem movimentos neste mês.</EmptyState>
        ) : (
          <ul className="divide-y divide-border/60">
            {movements.map((m) => {
              const sign =
                m.type === "income" || m.type === "repayment"
                  ? 1
                  : m.type === "transfer"
                    ? 0
                    : -1;
              return (
                <li key={m.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(m.date)} · {MOVEMENT_TYPE_LABELS[m.type]}
                      {m.type === "transfer"
                        ? ` · ${accountName(m.fromAccountId)} → ${accountName(m.toAccountId)}`
                        : ` · ${accountName(m.accountId)}`}
                      {m.categoryId
                        ? ` · ${data.categories.find((c) => c.id === m.categoryId)?.name ?? ""}`
                        : ""}
                      {m.plannedItemId ? " · do plano" : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    {sign === 0 ? (
                      <span className="font-display text-sm tabular-nums text-muted-foreground">
                        {formatEUR(m.amount)}
                      </span>
                    ) : (
                      <Money value={sign * m.amount} signed className="text-sm" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        removeMovement(m.id);
                        toast.success("Movimento eliminado.");
                      }}
                      className="block w-full text-right text-[11px] text-destructive underline"
                    >
                      Eliminar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function SmallStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "positive" | "negative" | "auto";
}) {
  return (
    <div className="rounded-xl border border-border px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <Money value={value} tone={tone} className="mt-1 block text-lg font-semibold" />
    </div>
  );
}
