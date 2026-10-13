import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { accountsWithBalances } from "@/finance/engine";
import { formatEUR, parseAmount, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { MOVEMENT_TYPE_LABELS, type Movement } from "@/finance/types";
import { Field, fieldClass } from "./ui";

export const primaryBtn =
  "inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90";
export const ghostBtn =
  "inline-flex h-10 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-medium hover:bg-accent";

const amountStr = (n: number) => String(n).replace(".", ",");

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string | undefined;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDelete({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Eliminar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
  );
}

function AccountSelect({
  value,
  onChange,
  includeId,
}: {
  value: string;
  onChange: (v: string) => void;
  includeId?: string | undefined;
}) {
  const { data } = useFinance();
  const accounts = accountsWithBalances(data);
  const archived = includeId ? data.accounts.find((a) => a.id === includeId && a.archived) : undefined;
  return (
    <select className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Escolher…</option>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} · {formatEUR(a.balance)}
        </option>
      ))}
      {archived ? <option value={archived.id}>{archived.name} (arquivada)</option> : null}
    </select>
  );
}

/* ------------------------------------------------ editar movimento -------- */

export function EditMovementDialog({
  movement,
  onClose,
}: {
  movement: Movement | null;
  onClose: () => void;
}) {
  const { data, editMovement } = useFinance();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!movement) return;
    setDescription(movement.description);
    setAmount(amountStr(movement.amount));
    setDate(movement.date);
    setCategoryId(movement.categoryId ?? "");
    setAccountId(movement.accountId ?? "");
    setFromId(movement.fromAccountId ?? "");
    setToId(movement.toAccountId ?? "");
    setNotes(movement.notes ?? "");
    setError(null);
  }, [movement]);

  if (!movement) return null;
  const t = movement.type;
  const categories = data.categories.filter((c) => !c.archived || c.id === movement.categoryId);

  const save = () => {
    const err = editMovement(movement.id, {
      description: description.trim() || MOVEMENT_TYPE_LABELS[t],
      amount: parseAmount(amount),
      date,
      categoryId: t === "expense" || t === "income" ? categoryId || undefined : undefined,
      accountId: t === "transfer" ? undefined : accountId,
      fromAccountId: t === "transfer" ? fromId : undefined,
      toAccountId: t === "transfer" ? toId : undefined,
      notes: notes.trim() || undefined,
    });
    if (err) {
      setError(err);
      return;
    }
    toast.success("Movimento atualizado. Saldos recalculados.");
    onClose();
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Editar ${MOVEMENT_TYPE_LABELS[t].toLowerCase()}`}
      description="Os saldos das contas e os totais mensais são recalculados automaticamente."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Descrição" className="sm:col-span-2">
          <input className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Valor (€)">
          <input className={fieldClass} value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Data">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {t === "transfer" ? (
          <>
            <Field label="De">
              <AccountSelect value={fromId} onChange={setFromId} includeId={movement.fromAccountId} />
            </Field>
            <Field label="Para">
              <AccountSelect value={toId} onChange={setToId} includeId={movement.toAccountId} />
            </Field>
          </>
        ) : (
          <Field label={t === "repayment" ? "Conta que recebeu" : t === "loan" ? "Conta de origem" : "Conta"}>
            <AccountSelect value={accountId} onChange={setAccountId} includeId={movement.accountId} />
          </Field>
        )}
        {t === "expense" || t === "income" ? (
          <Field label="Categoria">
            <select className={fieldClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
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
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <ErrorBox error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={primaryBtn} onClick={save}>
          Guardar alterações
        </button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------ pessoa ------------------ */

export const RELATIONSHIP_SUGGESTIONS = ["Pai", "Mãe", "Irmã", "Irmão", "Familiar", "Amigo", "Amiga", "Colega"];

export function PersonDialog({
  open,
  onClose,
  personId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  personId?: string | undefined;
  onCreated?: ((id: string) => void) | undefined;
}) {
  const { data, addPerson, updatePerson } = useFinance();
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const p = personId ? data.people.find((x) => x.id === personId) : undefined;
    setName(p?.name ?? "");
    setRelationship(p?.relationship ?? "");
    setNotes(p?.notes ?? "");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, personId]);

  const save = () => {
    if (personId) {
      const err = updatePerson(personId, { name, relationship, notes });
      if (err) return setError(err);
      toast.success("Pessoa atualizada.");
    } else {
      const res = addPerson({ name, relationship, notes });
      if (res.error) return setError(res.error);
      toast.success("Pessoa criada.");
      if (res.id) onCreated?.(res.id);
    }
    onClose();
  };

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title={personId ? "Editar pessoa" : "Nova pessoa"}>
      <div className="grid gap-3">
        <Field label="Nome *">
          <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Relação (opcional)">
          <input
            className={fieldClass}
            value={relationship}
            list="relationship-suggestions"
            placeholder="Pai, Mãe, Amigo…"
            onChange={(e) => setRelationship(e.target.value)}
          />
          <datalist id="relationship-suggestions">
            {RELATIONSHIP_SUGGESTIONS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <Field label="Notas (opcional)">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <ErrorBox error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={primaryBtn} onClick={save}>
          Guardar
        </button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------ empréstimo -------------- */

export function LoanForm({
  loanId,
  presetPersonId,
  onDone,
  onCancel,
}: {
  loanId?: string | undefined;
  presetPersonId?: string | undefined;
  onDone: () => void;
  onCancel?: (() => void) | undefined;
}) {
  const { data, addLoan, updateLoan, addPerson } = useFinance();
  const existing = loanId ? data.receivables.find((r) => r.id === loanId) : undefined;
  const [personId, setPersonId] = useState(existing?.personId ?? presetPersonId ?? "");
  const [newName, setNewName] = useState("");
  const [newRel, setNewRel] = useState("");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [amount, setAmount] = useState(existing ? amountStr(existing.amount) : "");
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [accountId, setAccountId] = useState(existing?.accountId ?? "");
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const people = [...data.people].sort((a, b) => a.name.localeCompare(b.name, "pt-PT"));

  const save = () => {
    let pid = personId;
    if (pid === "__new") {
      const res = addPerson({ name: newName, relationship: newRel });
      if (res.error) return setError(res.error);
      pid = res.id ?? "";
    }
    if (!pid) return setError("Escolha a pessoa.");
    const input = {
      personId: pid,
      description: description.trim(),
      amount: parseAmount(amount),
      date,
      accountId,
      dueDate: dueDate || undefined,
      notes: notes.trim() || undefined,
    };
    const err = existing ? updateLoan(existing.id, input) : addLoan(input);
    if (err) return setError(err);
    toast.success(existing ? "Empréstimo atualizado." : "Empréstimo registado.");
    onDone();
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pessoa">
          <select className={fieldClass} value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">Escolher…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.relationship ? ` (${p.relationship})` : ""}
              </option>
            ))}
            {!existing ? <option value="__new">+ Nova pessoa…</option> : null}
          </select>
        </Field>
        {personId === "__new" ? (
          <>
            <Field label="Nome da nova pessoa">
              <input className={fieldClass} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </Field>
            <Field label="Relação (opcional)">
              <input className={fieldClass} value={newRel} list="relationship-suggestions-loan" onChange={(e) => setNewRel(e.target.value)} />
              <datalist id="relationship-suggestions-loan">
                {RELATIONSHIP_SUGGESTIONS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </Field>
          </>
        ) : null}
        <Field label="Descrição">
          <input className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Valor original (€)">
          <input className={fieldClass} value={amount} inputMode="decimal" placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Data">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Conta de origem">
          <AccountSelect value={accountId} onChange={setAccountId} includeId={existing?.accountId} />
        </Field>
        <Field label="Data prevista de devolução (opcional)">
          <input type="date" className={fieldClass} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Notas" className="sm:col-span-2">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <ErrorBox error={error} />
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <button type="button" className={ghostBtn} onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
        <button type="button" className={primaryBtn} onClick={save}>
          {existing ? "Guardar alterações" : "Registar empréstimo"}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Um empréstimo retira dinheiro da conta e passa a contar em A Receber. Não é despesa.
      </p>
    </div>
  );
}

/* ------------------------------------------------ devolução --------------- */

export function RepaymentDialog({
  open,
  onClose,
  receivableId,
  movementId,
}: {
  open: boolean;
  onClose: () => void;
  receivableId: string;
  movementId?: string | undefined;
}) {
  const { data, addRepayment, editMovement } = useFinance();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mov = movementId ? data.movements.find((m) => m.id === movementId) : undefined;

  useEffect(() => {
    if (!open) return;
    setAmount(mov ? amountStr(mov.amount) : "");
    setDate(mov?.date ?? todayISO());
    setAccountId(mov?.accountId ?? "");
    setNotes(mov?.notes ?? "");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, movementId]);

  const save = () => {
    const value = parseAmount(amount);
    const err = mov
      ? editMovement(mov.id, { amount: value, date, accountId, notes: notes.trim() || undefined })
      : addRepayment({ receivableId, amount: value, date, accountId, notes: notes.trim() || undefined });
    if (err) return setError(err);
    toast.success(mov ? "Devolução atualizada." : "Devolução registada.");
    onClose();
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={mov ? "Editar devolução" : "Registar devolução"}
      description="Uma devolução não é receita: é dinheiro seu que regressa."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Valor (€)">
          <input className={fieldClass} value={amount} inputMode="decimal" placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Data">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Conta que recebeu" className="sm:col-span-2">
          <AccountSelect value={accountId} onChange={setAccountId} includeId={mov?.accountId} />
        </Field>
        <Field label="Notas (opcional)" className="sm:col-span-2">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <ErrorBox error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={primaryBtn} onClick={save}>
          Guardar
        </button>
      </div>
    </Modal>
  );
}
