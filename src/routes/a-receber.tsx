import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  RECEIVABLE_STATUS_LABELS,
  accountsWithBalances,
  receivableViews,
  totalReceivable,
} from "@/finance/engine";
import { formatDate, formatEUR, parseAmount, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import {
  EmptyState,
  Field,
  PageHeader,
  Panel,
  fieldClass,
} from "@/components/finance/ui";

export const Route = createFileRoute("/a-receber")({
  head: () => ({
    meta: [
      { title: "A Receber — Finanças" },
      {
        name: "description",
        content:
          "Dinheiro seu que está temporariamente com outras pessoas: empréstimos concedidos, devoluções e valores em falta.",
      },
      { property: "og:title", content: "A Receber — Finanças" },
      {
        property: "og:description",
        content: "Empréstimos concedidos, devoluções parciais e valores em dívida.",
      },
    ],
  }),
  component: AReceber,
});

export default function noop() {}

function AReceber() {
  const { data, ready, today, addLoan, addRepayment, removeReceivable } = useFinance();
  const [person, setPerson] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [repayFor, setRepayFor] = useState<string | null>(null);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayDate, setRepayDate] = useState(todayISO());
  const [repayAccount, setRepayAccount] = useState("");

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const accounts = accountsWithBalances(data);
  const items = receivableViews(data, today).sort((a, b) => b.date.localeCompare(a.date));
  const total = totalReceivable(data, today);

  const submitLoan = () => {
    const value = parseAmount(amount);
    if (!person.trim()) return toast.error("Indique a pessoa.");
    if (value <= 0) return toast.error("Indique um valor maior que zero.");
    if (!accountId) return toast.error("Escolha a conta de origem.");
    addLoan({
      person: person.trim(),
      description: description.trim(),
      amount: value,
      date,
      accountId,
      dueDate: dueDate || undefined,
      notes: notes.trim() || undefined,
    });
    setPerson("");
    setDescription("");
    setAmount("");
    setDueDate("");
    setNotes("");
    toast.success("Empréstimo registado.");
  };

  const submitRepayment = (receivableId: string, remaining: number) => {
    const value = parseAmount(repayAmount);
    if (value <= 0) return toast.error("Indique um valor maior que zero.");
    if (value > remaining + 0.005) return toast.error("Valor superior ao que falta receber.");
    if (!repayAccount) return toast.error("Escolha a conta que recebeu o dinheiro.");
    addRepayment({ receivableId, amount: value, date: repayDate, accountId: repayAccount });
    setRepayFor(null);
    setRepayAmount("");
    toast.success("Devolução registada.");
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="A Receber"
        subtitle="Dinheiro que é seu mas está temporariamente com outra pessoa. Não conta como dinheiro agora e não é despesa."
      />

      <Panel>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Total a receber
        </p>
        <p className="mt-2 font-display text-3xl font-semibold tabular-nums">
          {formatEUR(total)}
        </p>
      </Panel>

      <Panel title="Registar empréstimo concedido">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pessoa">
            <input
              className={fieldClass}
              value={person}
              onChange={(e) => setPerson(e.target.value)}
            />
          </Field>
          <Field label="Descrição">
            <input
              className={fieldClass}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field label="Valor original (€)">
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
          <Field label="Conta de origem">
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
          <Field label="Data prevista de devolução (opcional)">
            <input
              type="date"
              className={fieldClass}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </Field>
          <Field label="Notas" className="sm:col-span-2">
            <input
              className={fieldClass}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>
        <button
          type="button"
          onClick={submitLoan}
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Registar empréstimo
        </button>
      </Panel>

      <Panel title="Empréstimos">
        {items.length === 0 ? (
          <EmptyState>Ainda não emprestou dinheiro a ninguém.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {items.map((r) => (
              <li key={r.id} className="rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{r.person}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.description || "Empréstimo"} · {formatDate(r.date)}
                      {r.dueDate ? ` · prevista ${formatDate(r.dueDate)}` : ""}
                    </p>
                  </div>
                  <span
                    className={
                      r.status === "atraso"
                        ? "rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive"
                        : r.status === "pago"
                          ? "rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground"
                          : "rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
                    }
                  >
                    {RECEIVABLE_STATUS_LABELS[r.status]}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Original</p>
                    <p className="tabular-nums">{formatEUR(r.amount)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Já devolvido</p>
                    <p className="tabular-nums">{formatEUR(r.repaid)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Em falta</p>
                    <p className="font-semibold tabular-nums">{formatEUR(r.remaining)}</p>
                  </div>
                </div>

                {r.repayments.length > 0 ? (
                  <ul className="mt-3 space-y-1 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                    {r.repayments.map((p) => (
                      <li key={p.id} className="flex justify-between">
                        <span>Devolução · {formatDate(p.date)}</span>
                        <span className="tabular-nums">{formatEUR(p.amount)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {r.remaining > 0.005 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRepayFor(repayFor === r.id ? null : r.id);
                        setRepayAmount(String(r.remaining));
                        setRepayDate(todayISO());
                      }}
                      className="text-sm font-medium text-primary underline"
                    >
                      Registar devolução
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      removeReceivable(r.id);
                      toast.success("Registo eliminado.");
                    }}
                    className="text-xs text-destructive underline"
                  >
                    Eliminar
                  </button>
                </div>

                {repayFor === r.id ? (
                  <div className="mt-3 grid gap-3 rounded-lg bg-muted/60 p-3 sm:grid-cols-3">
                    <Field label="Valor (€)">
                      <input
                        className={fieldClass}
                        value={repayAmount}
                        onChange={(e) => setRepayAmount(e.target.value)}
                        inputMode="decimal"
                      />
                    </Field>
                    <Field label="Data">
                      <input
                        type="date"
                        className={fieldClass}
                        value={repayDate}
                        onChange={(e) => setRepayDate(e.target.value)}
                      />
                    </Field>
                    <Field label="Conta que recebeu">
                      <select
                        className={fieldClass}
                        value={repayAccount}
                        onChange={(e) => setRepayAccount(e.target.value)}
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
                        onClick={() => submitRepayment(r.id, r.remaining)}
                        className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        Guardar devolução
                      </button>
                      <p className="mt-2 text-xs text-muted-foreground">
                        A devolução aumenta o saldo da conta escolhida e reduz o valor a
                        receber. Não é contada como receita.
                      </p>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
