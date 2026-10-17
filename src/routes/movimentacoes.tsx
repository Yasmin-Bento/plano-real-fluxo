import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  accountsWithBalances,
  cardActivityTotals,
  cardView,
  filterCardActivity,
  filterMovements,
  installmentSchedule,
  movementTotals,
  statementDates,
} from "@/finance/engine";
import { EditMovementDialog, ConfirmDelete } from "@/components/finance/dialogs";
import { MovementFilterBar, useMovementFilter } from "@/components/finance/movement-filters";
import { useNavigate } from "@tanstack/react-router";
import type { Movement } from "@/finance/types";
import {
  formatDate,
  formatEUR,
  formatMoney,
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
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "O histórico real do seu dinheiro, mês a mês.",
      },
    ],
  }),
  validateSearch: (raw: Record<string, unknown>): MovSearch => {
    const s = raw as { categoryId?: unknown; accountId?: unknown; from?: unknown; to?: unknown; cards?: unknown; movementId?: unknown };
    return {
    movementId: typeof s.movementId === "string" ? s.movementId : undefined,
    categoryId: typeof s.categoryId === "string" ? s.categoryId : undefined,
    accountId: typeof s.accountId === "string" ? s.accountId : undefined,
    from: typeof s.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.from) ? s.from : undefined,
    to: typeof s.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.to) ? s.to : undefined,
    cards: s.cards === true || s.cards === "1" ? true : undefined,
  };
  },
  component: Movimentacoes,
});

interface MovSearch {
  movementId?: string | undefined;
  categoryId?: string | undefined;
  accountId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  cards?: boolean | undefined;
}

function Movimentacoes() {
  const { data, ready, today, addMovement, removeMovement, saveCardPurchase } = useFinance();
  const search = Route.useSearch();
  const { state: fState, setState: setFState, filter, reset } = useMovementFilter({
    ...(search.from || search.to
      ? { preset: "custom" as const, from: search.from ?? "", to: search.to ?? "" }
      : {}),
    categoryId: search.categoryId ?? "",
    accountId: search.accountId ?? "",
  });
  const [editing, setEditing] = useState<Movement | null>(null);
  const [deleting, setDeleting] = useState<Movement | null>(null);
  const navigate = useNavigate();
  const [type, setType] = useState<MovementType>("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [payMethod, setPayMethod] = useState<"account" | "card">("account");
  const [cardId, setCardId] = useState("");
  const [installments, setInstallments] = useState("1");
  const [showCards, setShowCards] = useState(search.cards === true);

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const accounts = accountsWithBalances(data);
  const categories = data.categories.filter((c) => !c.archived);
  const movements = search.movementId ? data.movements.filter((m) => m.id === search.movementId) : filterMovements(data, filter);
  const totals = movementTotals(movements);
  const hasCards = (data.creditCards ?? []).length > 0;
  const cardRows = showCards && hasCards ? filterCardActivity(data, filter) : [];
  const cardTotals = cardActivityTotals(cardRows);
  const categoryName = (id?: string) => data.categories.find((c) => c.id === id)?.name;
  const openEdit = (m: Movement) => {
    // Empréstimos ligados a A Receber editam-se no perfil da pessoa (mantém tudo sincronizado).
    if (m.type === "loan" && m.receivableId) {
      const rec = data.receivables.find((r) => r.id === m.receivableId);
      if (rec?.personId) {
        void navigate({ to: "/a-receber/$personId", params: { personId: rec.personId }, search: { loan: rec.id } });
        return;
      }
    }
    setEditing(m);
  };

  const accountName = (id?: string) =>
    data.accounts.find((a) => a.id === id)?.name ?? "—";

  const activeCards = (data.creditCards ?? []).filter((c) => c.active);
  const selectedCard = activeCards.find((c) => c.id === cardId);
  const isCardExpense = type === "expense" && payMethod === "card";
  const cardValue = parseAmount(amount);
  const cardN = Math.max(1, Math.floor(Number(installments) || 1));
  const cardSchedule =
    isCardExpense && selectedCard && cardValue > 0 && date
      ? installmentSchedule(selectedCard, { id: "x", amount: cardValue, date, installments: cardN })
      : [];
  const cardAvailable = selectedCard ? cardView(data, selectedCard, today).available : 0;

  const submit = () => {
    const value = parseAmount(amount);
    if (value <= 0) {
      toast.error("Indique um valor maior que zero.");
      return;
    }
    if (isCardExpense) {
      if (!selectedCard) {
        toast.error("Escolha o cartão de crédito.");
        return;
      }
      if (value > cardAvailable + 0.005) {
        toast.error(
          `Esta compra excede o crédito disponível (${formatMoney(cardAvailable, selectedCard.currency)}). Registe-a na página do cartão se foi mesmo aprovada pelo banco.`,
        );
        return;
      }
      const res = saveCardPurchase({
        cardId: selectedCard.id,
        description: description.trim() || "Compra no cartão",
        amount: value,
        currency: selectedCard.currency,
        date,
        categoryId: categoryId || undefined,
        installments: cardN,
        notes: notes.trim() || undefined,
      }, {});
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setDescription("");
      setAmount("");
      setNotes("");
      setInstallments("1");
      toast.success("Compra registada no cartão. Não sai dinheiro da conta até pagar a fatura.");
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
      />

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

            {type === "expense" && activeCards.length > 0 ? (
              <Field label="Método de pagamento">
                <select
                  className={fieldClass}
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as "account" | "card")}
                >
                  <option value="account">Conta / Dinheiro</option>
                  <option value="card">Cartão de crédito</option>
                </select>
              </Field>
            ) : null}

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
            ) : isCardExpense ? (
              <>
                <Field label="Cartão de crédito">
                  <select
                    className={fieldClass}
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value)}
                  >
                    <option value="">Escolher…</option>
                    {activeCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · disponível {formatMoney(cardView(data, c, today).available, c.currency)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Prestações">
                  <input
                    className={fieldClass}
                    inputMode="numeric"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value)}
                  />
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
          {isCardExpense ? (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted-foreground">
                A compra conta como consumo na data da compra e aumenta a dívida do cartão; não
                sai dinheiro da conta até pagar a fatura.
              </p>
              {selectedCard && cardSchedule.length > 0 ? (
                <div className="rounded-lg bg-muted/50 p-3 text-xs">
                  <p className="mb-1 font-medium">Distribuição pelas faturas</p>
                  <ul className="space-y-0.5">
                    {cardSchedule.slice(0, 12).map((s) => (
                      <li key={s.index} className="flex justify-between">
                        <span>
                          {s.count > 1 ? `${s.index}/${s.count} · ` : ""}Fatura{" "}
                          {formatMonth(s.statementMonth)} (vence{" "}
                          {formatDate(statementDates(selectedCard, s.statementMonth).dueDate)})
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(s.amount, selectedCard.currency)}
                        </span>
                      </li>
                    ))}
                    {cardSchedule.length > 12 ? (
                      <li>… mais {cardSchedule.length - 12} prestações</li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
            </div>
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

      <Panel title="Filtros">
        {search.movementId ? <Link to="/movimentacoes" search={{ from: search.from, to: search.to }} className="mb-3 block text-sm text-primary underline">Ver todos os movimentos deste período</Link> : null}
        <MovementFilterBar state={fState} setState={setFState} reset={reset} />
        {hasCards ? (
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showCards}
              onChange={(e) => setShowCards(e.target.checked)}
            />
            Incluir atividade de cartões de crédito (compras e pagamentos de faturas)
          </label>
        ) : null}
      </Panel>

      <Panel title="Resultado dos filtros">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">Movimentos</p>
            <p className="mt-1 font-display text-lg font-semibold tabular-nums">{totals.count}</p>
          </div>
          <SmallStat label="Entradas (receitas)" value={totals.income} tone="positive" />
          <SmallStat label="Saídas (despesas)" value={totals.expenses} tone="negative" />
          <SmallStat label="Resultado" value={totals.net} tone="auto" />
        </div>
        {totals.loansOut > 0 || totals.repaymentsIn > 0 || totals.transfers > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Não contam como entradas/saídas: empréstimos concedidos {formatEUR(totals.loansOut)} ·
            devoluções recebidas {formatEUR(totals.repaymentsIn)} · transferências internas{" "}
            {formatEUR(totals.transfers)}.
          </p>
        ) : null}
        {showCards && cardTotals.count > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Cartões de crédito: compras (consumo na data da compra) {formatEUR(cardTotals.spending)} ·
            pagamentos de faturas (liquidação de dívida, não é novo consumo) {formatEUR(cardTotals.paid)}.
          </p>
        ) : null}
      </Panel>

      <Panel title="Histórico">
        {movements.length === 0 ? (
          <EmptyState>Nenhum movimento corresponde aos filtros.</EmptyState>
        ) : (
          <ul className="divide-y divide-border/60">
            {movements.map((m) => {
              const sign =
                m.type === "income" || m.type === "repayment" ? 1 : m.type === "transfer" ? 0 : -1;
              const cat = categoryName(m.categoryId);
              return (
                <li key={m.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(m.date)} · {MOVEMENT_TYPE_LABELS[m.type]}
                      {m.type === "transfer"
                        ? ` · ${accountName(m.fromAccountId)} → ${accountName(m.toAccountId)}`
                        : ` · ${accountName(m.accountId)}`}
                      {cat ? ` · ${cat}` : ""}
                    </p>
                    {m.notes ? <p className="text-xs text-muted-foreground/80">{m.notes}</p> : null}
                  </div>
                  <div className="shrink-0 space-y-1 text-right">
                    <Money
                      value={sign === 0 ? m.amount : sign * m.amount}
                      tone={sign === 0 ? "neutral" : "auto"}
                      signed={sign !== 0}
                      className="text-sm font-semibold"
                    />
                    <div className="flex justify-end gap-3 text-[11px]">
                      <button type="button" onClick={() => openEdit(m)} className="text-primary underline">
                        Editar
                      </button>
                      <button type="button" onClick={() => setDeleting(m)} className="text-destructive underline">
                        Eliminar
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {showCards && cardRows.length > 0 ? (
          <>
            <p className="mt-4 border-t border-border pt-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Cartões de crédito
            </p>
            <ul className="divide-y divide-border/60">
              {cardRows.map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(r.date)} ·{" "}
                      {r.kind === "purchase" ? "Compra no cartão" : "Pagamento de fatura"} ·{" "}
                      {r.cardName}
                      {r.categoryId ? ` · ${categoryName(r.categoryId) ?? ""}` : ""}
                    </p>
                    {r.notes ? <p className="text-xs text-muted-foreground/80">{r.notes}</p> : null}
                  </div>
                  <div className="shrink-0 space-y-1 text-right">
                    <Money
                      value={-r.amount}
                      tone="negative"
                      signed
                      className="text-sm font-semibold"
                    />
                    <div className="flex justify-end text-[11px]">
                      <Link
                        to="/cartoes/$cardId"
                        params={{ cardId: r.cardId }}
                        className="text-primary underline"
                      >
                        Ver no cartão
                      </Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Panel>

      <EditMovementDialog movement={editing} onClose={() => setEditing(null)} />
      <ConfirmDelete
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Eliminar movimento?"
        description={
          deleting?.type === "loan" && deleting.receivableId
            ? "Este empréstimo e todas as suas devoluções serão eliminados. Os saldos são recalculados."
            : "Os saldos das contas serão recalculados."
        }
        onConfirm={() => {
          if (deleting) removeMovement(deleting.id);
          setDeleting(null);
          toast.success("Movimento eliminado.");
        }}
      />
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
