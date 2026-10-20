import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { goalPlanProgress, goalReservationRows, jarBalance, reservationActual, suggestedGoalReservations } from "@/finance/engine";
import { currentMonthKey, formatDate, formatEUR, formatMonth, parseAmount, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import type { Goal, GoalReservation } from "@/finance/types";
import { Modal } from "./dialogs";
import { EmptyState, Field, fieldClass } from "./ui";

export function GoalReservationList({ month, goalId }: { month?: string; goalId?: string }) {
  const { data, updateGoalReservation, reverseGoalReservation } = useFinance();
  const [editing, setEditing] = useState<{ goal: Goal; entry: GoalReservation } | null>(null);
  const [amount, setAmount] = useState("");
  const [realizing, setRealizing] = useState<{ goal: Goal; entry: GoalReservation } | null>(null);
  const [reversing, setReversing] = useState<{ goal: Goal; entry: GoalReservation } | null>(null);
  const rows = goalReservationRows(data, month).filter((r) => !goalId || r.goal.id === goalId);
  return <>
    {!rows.length ? <EmptyState>Sem reservas planeadas{month ? " neste mês" : " para esta meta"}.</EmptyState> : <ul className="divide-y divide-border/60">
      {rows.map(({ goal, entry, actual, difference }) => <li key={entry.id} className="space-y-2 py-3">
        <div className="flex flex-wrap justify-between gap-2"><p className="break-words text-sm font-medium">{goal.name}</p><span className="text-xs text-muted-foreground">Reserva para meta · {formatMonth(entry.month)}</span></div>
        <p className="text-xs text-muted-foreground">Planeado: {formatEUR(entry.amount)} · {actual ? "Efetivada" : "Pendente"}</p>
        {actual ? <p className="text-xs">Reservado: {formatEUR(actual.amount)} · {formatDate(actual.date)} · Diferença por reservar: {formatEUR(difference)}</p> : null}
        <div className="flex flex-wrap gap-2">
          {actual ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setReversing({ goal, entry })}>Anular reserva</Button> : <>
            <Button size="sm" variant="link" onClick={() => setRealizing({ goal, entry })}>Efetivar reserva</Button>
            <Button size="sm" variant="ghost" onClick={() => { setEditing({ goal, entry }); setAmount(String(entry.amount)); }}>Editar reserva</Button>
          </>}
        </div>
      </li>)}
    </ul>}
    {editing ? <Modal open onOpenChange={(o) => !o && setEditing(null)} title="Editar reserva planeada" description={`${editing.goal.name} · ${formatMonth(editing.entry.month)}`}>
      <Field label="Valor planeado (€)"><input inputMode="decimal" className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button><Button onClick={() => {
        const error = updateGoalReservation(editing.goal.id, editing.entry.id, parseAmount(amount));
        if (error) { toast.error(error); return; }
        setEditing(null); toast.success("Reserva atualizada em Metas e Planeamento.");
      }}>Guardar reserva</Button></div>
    </Modal> : null}
    {realizing ? <ReserveDialog goal={realizing.goal} entry={realizing.entry} onClose={() => setRealizing(null)} /> : null}
    {reversing ? <Modal open onOpenChange={(o) => !o && setReversing(null)} title="Anular reserva?" description="A reserva ligada volta a ficar pendente. Uma reserva já utilizada não pode ser anulada antes do pagamento correspondente.">
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setReversing(null)}>Cancelar</Button><Button variant="destructive" onClick={() => {
        const error = reverseGoalReservation(reversing.goal.id, reversing.entry.id);
        if (error) { toast.error(error); return; }
        setReversing(null); toast.success("Reserva anulada.");
      }}>Confirmar anulação</Button></div>
    </Modal> : null}
  </>;
}

function ReserveDialog({ goal, entry, onClose }: { goal: Goal; entry: GoalReservation; onClose: () => void }) {
  const { data, realizeGoalReservation } = useFinance();
  const [amount, setAmount] = useState(String(entry.amount));
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState(goal.accountId ?? "");
  const [error, setError] = useState<string | null>(null);
  return <Modal open onOpenChange={(o) => !o && onClose()} title="Efetivar reserva" description={`${goal.name} · planeado ${formatEUR(entry.amount)}`}>
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const error = realizeGoalReservation(goal.id, entry.id, { amount: parseAmount(amount), date, accountId });
      if (error) return setError(error);
      toast.success("Reserva efetivada. O saldo total da conta mantém-se."); onClose();
    }}>
      <Field label="Valor real a reservar (€)"><input required inputMode="decimal" className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Data da reserva"><input required type="date" max={todayISO()} className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Conta de origem"><select required className={fieldClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Escolher…</option>{data.accounts.filter((a) => !a.archived && a.type !== "restricted").map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit">Confirmar reserva</Button></div>
    </form>
  </Modal>;
}

export function GoalPlanEditor({ goal }: { goal: Goal }) {
  const { data, today, saveGoalPlan } = useFinance();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(goal.startingMonth ?? currentMonthKey());
  const [deadline, setDeadline] = useState(goal.deadline ?? "");
  const [entries, setEntries] = useState<{ month: string; amount: string }[]>([]);
  const progress = goalPlanProgress(data, goal, today);
  const suggest = () => {
    const suggestion = suggestedGoalReservations(goal.targetAmount, jarBalance(data, goal.id), start, deadline);
    if (!suggestion.length) { toast.error("Escolha um mês inicial anterior ao mês do prazo."); return; }
    // Preserve completed history, propose changes only in the unsaved editor.
    setEntries(suggestion.map((r) => { const done = goal.reservations?.find((e) => e.month === r.month && reservationActual(data, e)); return { month: r.month, amount: String(done?.amount ?? r.amount) }; }));
  };
  return <div className="mt-4 space-y-3 border-t border-border pt-3">
    <p className="text-xs text-muted-foreground">Reservas ainda previstas: {formatEUR(progress.planned)} · Conclusão prevista: {progress.complete ? "Objetivo coberto" : `Faltam ${formatEUR(progress.shortfall)}`}</p>
    <GoalReservationList goalId={goal.id} />
    <Button variant="outline" size="sm" onClick={() => {
      setEntries((goal.reservations ?? []).map((r) => ({ month: r.month, amount: String(r.amount) })));
      setOpen(true);
    }}>Planear reservas</Button>
    {open ? <Modal open onOpenChange={setOpen} title={`Plano de reservas · ${goal.name}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mês inicial"><input type="month" className={fieldClass} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Prazo da meta"><input type="date" className={fieldClass} value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
      </div>
      <Button variant="outline" onClick={suggest}>Sugerir distribuição mensal</Button>
      <div className="max-h-72 space-y-3 overflow-y-auto">{entries.map((entry, index) => {
        const old = goal.reservations?.find((r) => r.month === entry.month);
        const done = old && reservationActual(data, old);
        return <Field key={entry.month} label={`${formatMonth(entry.month)}${done ? " · Efetivada" : ""}`}><input disabled={!!done} inputMode="decimal" className={fieldClass} value={entry.amount} onChange={(e) => setEntries((rows) => rows.map((r, i) => i === index ? { ...r, amount: e.target.value } : r))} /></Field>;
      })}</div>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={!entries.length} onClick={() => {
        const error = saveGoalPlan(goal.id, entries.map((r) => ({ month: r.month, amount: parseAmount(r.amount) })));
        if (error) { toast.error(error); return; }
        setOpen(false); toast.success("Plano aprovado. Reservas disponíveis no Planeamento.");
      }}>Aprovar plano de reservas</Button></div>
    </Modal> : null}
  </div>;
}