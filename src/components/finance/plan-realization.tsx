import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { accountsWithBalances, plannedDifference, plannedMovement, goalExpenseCoverage, goalPaymentFunding, jarBalance, mainCurrency } from "@/finance/engine";
import { formatDate, formatEUR, parseAmount, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import type { PlannedIncome, PlannedExpense } from "@/finance/types";
import { Modal } from "./dialogs";
import { EmptyState, Field, Money, fieldClass } from "./ui";

type Kind = "income" | "expense";

export function PlannedItems({ month, kind, items, onEdit, onRemove }: {
  month: string; kind: Kind; items: (PlannedIncome | PlannedExpense)[];
  onEdit: (id: string) => void; onRemove: (id: string) => void;
}) {
  const { data, unmarkPlannedIncome, unmarkPlannedExpense } = useFinance();
  const [realizing, setRealizing] = useState<PlannedIncome | PlannedExpense | null>(null);
  const [reversing, setReversing] = useState<PlannedIncome | PlannedExpense | null>(null);
  const pending = items.filter((i) => !plannedMovement(data, i, kind));
  const completed = items.filter((i) => plannedMovement(data, i, kind));
  const coverage = kind === "expense" ? goalExpenseCoverage(data, todayISO()) : [];
  return <div className="mt-4 space-y-3">
    {pending.length === 0 ? <EmptyState>Sem {kind === "income" ? "receitas" : "compromissos"} pendentes para este mês.</EmptyState> : (
      <ul className="divide-y divide-border/60">
        {pending.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-medium">{i.description}</p>
            <p className="text-xs text-muted-foreground">Pendente · {formatDate(i.date)} · {formatEUR(i.amount)}</p>
            {coverage.filter((c) => c.expenseId === i.id).map((c) => <div key={c.expenseId} className="mt-1 space-y-1 text-xs text-muted-foreground">
              <p>Reserva de uma meta: {data.goals.find((g) => g.id === c.goalId)?.name}</p>
              <p>Disponível reservado: {formatEUR(c.actualAvailable)} · Cobertura real: {formatEUR(c.covered)} · Por financiar: {formatEUR(c.uncovered)}</p>
              <p>Reservas ainda previstas: {formatEUR(c.plannedFuture)} · Cobertura prevista: {formatEUR(c.expectedCovered)} · Falta prevista: {formatEUR(c.expectedUncovered)}</p>
            </div>)}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="link" size="sm" onClick={() => setRealizing(i)}>{kind === "income" ? "Marcar como realizado" : "Marcar como pago"}</Button>
            <Button variant="ghost" size="sm" onClick={() => onEdit(i.id)}>Editar</Button>
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => onRemove(i.id)}>Remover</Button>
          </div>
        </li>)}
      </ul>
    )}
    {completed.length > 0 ? <>
      <h3 className="pt-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{kind === "income" ? "Receitas realizadas" : "Pagamentos realizados"}</h3>
      <ul className="divide-y divide-border/60">
        {completed.map((i) => {
          const mov = plannedMovement(data, i, kind);
          if (!mov) return null;
          return <li key={i.id} className="space-y-2 py-3">
            <div className="flex flex-wrap justify-between gap-2"><p className="break-words text-sm font-medium">{i.description}</p><span className="text-xs font-medium text-primary">{kind === "income" ? "Realizado" : "Pago"}</span></div>
            <div className="grid gap-1 text-xs sm:grid-cols-2">
              <p className="text-muted-foreground">Planeado: {formatEUR(i.amount)} · {formatDate(i.date)}</p>
              <p>Real: {formatEUR(mov.amount)} · {formatDate(mov.date)}</p>
              <p>Diferença: <Money value={plannedDifference(i.amount, mov.amount)} signed tone="neutral" /></p>
              <p className="text-muted-foreground">{data.accounts.find((a) => a.id === mov.accountId)?.name ?? "—"}{mov.categoryId ? ` · ${data.categories.find((c) => c.id === mov.categoryId)?.name ?? "—"}` : ""}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="link" size="sm"><Link to="/movimentacoes" search={{ movementId: mov.id, from: mov.date, to: mov.date }}>Ver movimento</Link></Button>
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setReversing(i)}>Anular realização</Button>
            </div>
          </li>;
        })}
      </ul>
    </> : null}
    {realizing ? <RealizationDialog key={`${month}:${realizing.id}`} month={month} kind={kind} item={realizing} onClose={() => setRealizing(null)} /> : null}
    {reversing ? <Modal open onOpenChange={(open) => !open && setReversing(null)} title="Anular realização?" description={`O movimento ligado a «${reversing.description}» será removido e o plano voltará a ficar pendente. Os restantes movimentos mantêm-se.`}>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setReversing(null)}>Cancelar</Button>
        <Button variant="destructive" onClick={() => {
          const err = kind === "income" ? unmarkPlannedIncome(month, reversing.id) : unmarkPlannedExpense(month, reversing.id);
          if (err) { toast.error(err); return; }
          setReversing(null);
          toast.success("Realização anulada. Saldos e previsões recalculados.");
        }}>Confirmar anulação</Button>
      </div>
    </Modal> : null}
  </div>;
}

function RealizationDialog({ month, kind, item, onClose }: { month: string; kind: Kind; item: PlannedIncome | PlannedExpense; onClose: () => void }) {
  const { data, markPlannedIncomeDone, markPlannedExpenseDone } = useFinance();
  const goalId = kind === "expense" && "goalId" in item ? item.goalId : undefined;
  const goal = data.goals.find((g) => g.id === goalId);
  const preferredAccount = item.accountId ?? goal?.accountId ?? "";
  const availableReservation = goalId && goal?.currency === mainCurrency(data) ? goalPaymentFunding(data, goalId, preferredAccount, item.amount, 0, todayISO()).available : 0;
  const [goalUse, setGoalUse] = useState(String(Math.min(item.amount, availableReservation)));
  const [description, setDescription] = useState(item.description);
  const [amount, setAmount] = useState(String(item.amount));
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState(preferredAccount);
  const [categoryId, setCategoryId] = useState(item.categoryId ?? "");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const accounts = accountsWithBalances(data);
  return <Modal open onOpenChange={(open) => !open && onClose()} title={kind === "income" ? "Realizar receita prevista" : "Pagar despesa planeada"}>
    <p className="text-sm text-muted-foreground">Planeado: {formatEUR(item.amount)} · {formatDate(item.date)}</p>
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const args = { description, amount: parseAmount(amount), date, accountId, categoryId: categoryId || undefined, notes, goalReservationUse: goalId ? parseAmount(goalUse) : undefined };
      const err = kind === "income" ? markPlannedIncomeDone(month, item.id, args) : markPlannedExpenseDone(month, item.id, args);
      if (err) { setError(err); return; }
      toast.success(kind === "income" ? "Receita registada nas Movimentações." : "Despesa registada nas Movimentações.");
      onClose();
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Descrição" className="sm:col-span-2"><input required className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label={kind === "income" ? "Valor recebido (€)" : "Valor pago (€)"}><input required inputMode="decimal" className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={kind === "income" ? "Data de recebimento" : "Data de pagamento"}><input required type="date" max={todayISO()} className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={kind === "income" ? "Conta de destino" : "Conta de pagamento"}><select required className={fieldClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Escolher…</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {formatEUR(a.balance)}</option>)}</select></Field>
        <Field label="Categoria"><select className={fieldClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Sem categoria</option>{data.categories.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Notas (opcional)" className="sm:col-span-2"><textarea className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      {goal ? <div className="space-y-3 border-t border-border pt-3">
        <p className="text-sm">Meta associada: <strong>{goal.name}</strong></p>
        <Field label="Valor da reserva a usar (€)"><input inputMode="decimal" className={fieldClass} value={goalUse} onChange={(e) => setGoalUse(e.target.value)} /></Field>
        <p className="text-xs text-muted-foreground">Reserva disponível nesta conta e data: {formatEUR(goalPaymentFunding(data, goal.id, accountId, parseAmount(amount), parseAmount(goalUse), date).available)}</p>
        <p className="text-sm">Parte paga com dinheiro livre: {formatEUR(goalPaymentFunding(data, goal.id, accountId, parseAmount(amount), parseAmount(goalUse), date).uncovered)}</p>
        <p className="text-xs text-muted-foreground">Diferença face ao planeado: {formatEUR(plannedDifference(item.amount, parseAmount(amount)))}</p>
      </div> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit">{kind === "income" ? "Confirmar recebimento" : "Confirmar pagamento"}</Button></div>
    </form>
  </Modal>;
}