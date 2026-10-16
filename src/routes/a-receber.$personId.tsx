import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  RECEIVABLE_STATUS_LABELS,
  filterLoans,
  personViews,
  type ReceivableStatus,
  type ReceivableView,
} from "@/finance/engine";
import { formatDate, formatEUR } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { EmptyState, Field, PageHeader, Panel, fieldClass } from "@/components/finance/ui";
import {
  ConfirmDelete,
  LoanForm,
  Modal,
  PersonDialog,
  RepaymentDialog,
  ghostBtn,
  primaryBtn,
} from "@/components/finance/dialogs";

export const Route = createFileRoute("/a-receber/$personId")({
  validateSearch: (s: Record<string, unknown>): { loan?: string | undefined } => ({
    loan: typeof s["loan"] === "string" ? s["loan"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Pessoa — A Receber — Finanças" },
      { name: "description", content: "Empréstimos, devoluções e valor em dívida desta pessoa." },
      { property: "og:title", content: "Pessoa — A Receber" },
      { property: "og:description", content: "Histórico de empréstimos e devoluções." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PersonPage,
});

export function StatusBadge({ status }: { status: ReceivableStatus }) {
  const cls =
    status === "atraso"
      ? "bg-destructive/10 text-destructive"
      : status === "pago"
        ? "bg-accent text-accent-foreground"
        : status === "parcial"
          ? "bg-[var(--color-reserved)]/15 text-foreground"
          : "bg-muted text-muted-foreground";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {RECEIVABLE_STATUS_LABELS[status]}
    </span>
  );
}

function PersonPage() {
  const { personId } = Route.useParams();
  const { loan: loanParam } = Route.useSearch();
  const navigate = useNavigate();
  const { data, ready, today, removePerson } = useFinance();
  const [tab, setTab] = useState<"pending" | "done" | "all">("pending");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [newLoan, setNewLoan] = useState(false);
  const [editPerson, setEditPerson] = useState(false);
  const [delPerson, setDelPerson] = useState(false);

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const person = personViews(data, today).find((p) => p.id === personId);
  if (!person) {
    return (
      <Panel>
        <EmptyState>
          Pessoa não encontrada. <Link to="/a-receber" className="text-primary underline">Voltar a A Receber</Link>
        </EmptyState>
      </Panel>
    );
  }

  const loans = filterLoans(person.loans, {
    scope: tab,
    status: (status || undefined) as ReceivableStatus | undefined,
    from: from || undefined,
    to: to || undefined,
    text: text || undefined,
  });
  const pendingCount = person.loans.filter((l) => l.status !== "pago").length;
  const openLoan = person.loans.find((l) => l.id === loanParam);
  const setLoan = (id?: string) =>
    void navigate({ to: "/a-receber/$personId", params: { personId }, search: { loan: id }, replace: true });

  return (
    <div className="space-y-5">
      <nav className="text-xs text-muted-foreground">
        <Link to="/a-receber" className="hover:text-foreground hover:underline">
          A Receber
        </Link>{" "}
        / <span className="text-foreground">{person.name}</span>
      </nav>
      <PageHeader title={person.name} subtitle={person.relationship || undefined}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ghostBtn} onClick={() => setEditPerson(true)}>
            Editar pessoa
          </button>
          <button type="button" className={primaryBtn} onClick={() => setNewLoan(true)}>
            + Novo empréstimo
          </button>
        </div>
      </PageHeader>
      {person.notes ? <p className="-mt-3 text-sm text-muted-foreground">{person.notes}</p> : null}

      <Panel>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Total emprestado</p>
            <p className="font-display text-lg font-semibold tabular-nums">{formatEUR(person.lent)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total devolvido</p>
            <p className="font-display text-lg font-semibold tabular-nums">{formatEUR(person.repaid)}</p>
          </div>
          <div className="rounded-xl bg-accent/60 px-4 py-3">
            <p className="text-xs font-medium text-accent-foreground">Em dívida atualmente</p>
            <p className="font-display text-2xl font-semibold tabular-nums">{formatEUR(person.outstanding)}</p>
          </div>
        </div>
      </Panel>

      <Panel>
        <div className="mb-4 flex rounded-full border border-border p-1 text-sm w-fit">
          {(
            [
              ["pending", `Pendentes (${pendingCount})`],
              ["done", `Concluídos (${person.loans.length - pendingCount})`],
              ["all", `Todos (${person.loans.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={
                tab === k
                  ? "rounded-full bg-primary px-3 py-1.5 font-medium text-primary-foreground"
                  : "rounded-full px-3 py-1.5 text-muted-foreground hover:text-foreground"
              }
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <Field label="De">
            <input type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Até">
            <input type="date" className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Estado">
            <select className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos</option>
              {(Object.keys(RECEIVABLE_STATUS_LABELS) as ReceivableStatus[]).map((s) => (
                <option key={s} value={s}>
                  {RECEIVABLE_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Pesquisar descrição">
            <input className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
        {from || to || status || text ? (
          <button
            type="button"
            className="mb-3 text-xs font-medium text-primary underline"
            onClick={() => {
              setFrom("");
              setTo("");
              setStatus("");
              setText("");
            }}
          >
            Limpar filtros
          </button>
        ) : null}

        {loans.length === 0 ? (
          <EmptyState>Nenhum empréstimo corresponde.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {loans.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => setLoan(l.id)}
                  className="w-full rounded-xl border border-border p-4 text-left transition-colors hover:border-primary/50 hover:bg-accent/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{l.description || "Empréstimo"}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(l.date)}</p>
                    </div>
                    <StatusBadge status={l.status} />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Original</p>
                      <p className="tabular-nums">{formatEUR(l.amount)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Devolvido</p>
                      <p className="tabular-nums">{formatEUR(l.repaid)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Em falta</p>
                      <p className="font-semibold tabular-nums">{formatEUR(l.remaining)}</p>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {person.loans.length === 0 ? (
        <button type="button" className="text-xs text-destructive underline" onClick={() => setDelPerson(true)}>
          Eliminar pessoa
        </button>
      ) : null}

      <Modal open={newLoan} onOpenChange={setNewLoan} title={`Novo empréstimo a ${person.name}`}>
        <LoanForm presetPersonId={person.id} onDone={() => setNewLoan(false)} onCancel={() => setNewLoan(false)} />
      </Modal>
      <PersonDialog open={editPerson} onClose={() => setEditPerson(false)} personId={person.id} />
      <ConfirmDelete
        open={delPerson}
        onOpenChange={setDelPerson}
        title="Eliminar pessoa?"
        description="Esta pessoa não tem empréstimos registados."
        onConfirm={() => {
          const err = removePerson(person.id);
          if (err) toast.error(err);
          else void navigate({ to: "/a-receber" });
        }}
      />
      {openLoan ? <LoanDetail loan={openLoan} personName={person.name} onClose={() => setLoan(undefined)} /> : null}
    </div>
  );
}

function LoanDetail({
  loan,
  personName,
  onClose,
}: {
  loan: ReceivableView;
  personName: string;
  onClose: () => void;
}) {
  const { data, removeReceivable, removeMovement } = useFinance();
  const [editing, setEditing] = useState(false);
  const [repay, setRepay] = useState<{ open: boolean; id?: string | undefined }>({ open: false });
  const [delLoan, setDelLoan] = useState(false);
  const [delRepay, setDelRepay] = useState<string | null>(null);
  const acc = (id?: string) => data.accounts.find((a) => a.id === id)?.name ?? "—";
  const repayments = [...loan.repayments].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <Modal open onOpenChange={(o) => !o && onClose()} title={loan.description || "Empréstimo"}>
        {editing ? (
          <LoanForm loanId={loan.id} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Pessoa</dt>
              <dd>{personName}</dd>
              <dt className="text-muted-foreground">Data do empréstimo</dt>
              <dd>{formatDate(loan.date)}</dd>
              <dt className="text-muted-foreground">Conta de origem</dt>
              <dd>{acc(loan.accountId)}</dd>
              <dt className="text-muted-foreground">Devolução prevista</dt>
              <dd>{loan.dueDate ? formatDate(loan.dueDate) : "Sem data definida"}</dd>
              <dt className="text-muted-foreground">Valor original</dt>
              <dd className="tabular-nums">{formatEUR(loan.amount)}</dd>
              <dt className="text-muted-foreground">Total devolvido</dt>
              <dd className="tabular-nums">{formatEUR(loan.repaid)}</dd>
              <dt className="text-muted-foreground">Em falta</dt>
              <dd className="font-semibold tabular-nums">{formatEUR(loan.remaining)}</dd>
              <dt className="text-muted-foreground">Estado</dt>
              <dd>
                <StatusBadge status={loan.status} />
              </dd>
              {loan.notes ? (
                <>
                  <dt className="text-muted-foreground">Notas</dt>
                  <dd>{loan.notes}</dd>
                </>
              ) : null}
            </dl>

            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghostBtn} onClick={() => setEditing(true)}>
                Editar empréstimo
              </button>
              {loan.status !== "pago" ? (
                <button type="button" className={primaryBtn} onClick={() => setRepay({ open: true })}>
                  Registar devolução
                </button>
              ) : null}
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Histórico de devoluções
              </h3>
              {repayments.length === 0 ? (
                <EmptyState>Ainda não houve devoluções.</EmptyState>
              ) : (
                <ul className="divide-y divide-border/60 rounded-xl border border-border">
                  {repayments.map((r) => (
                    <li key={r.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p>
                          {formatDate(r.date)} · <span className="tabular-nums">{formatEUR(r.amount)}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Para {acc(r.accountId)}
                          {r.notes ? ` · ${r.notes}` : ""}
                        </p>
                      </div>
                      <button type="button" className="text-xs text-primary underline" onClick={() => setRepay({ open: true, id: r.id })}>
                        Editar devolução
                      </button>
                      <button type="button" className="text-xs text-destructive underline" onClick={() => setDelRepay(r.id)}>
                        Eliminar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button type="button" className="text-xs text-destructive underline" onClick={() => setDelLoan(true)}>
              Eliminar empréstimo
            </button>
          </div>
        )}
      </Modal>

      <RepaymentDialog
        open={repay.open}
        onClose={() => setRepay({ open: false })}
        receivableId={loan.id}
        movementId={repay.id}
      />
      <ConfirmDelete
        open={delLoan}
        onOpenChange={setDelLoan}
        title="Eliminar empréstimo?"
        description="O empréstimo e todas as devoluções associadas serão eliminados. Os saldos são recalculados."
        onConfirm={() => {
          removeReceivable(loan.id);
          toast.success("Empréstimo eliminado.");
          onClose();
        }}
      />
      <ConfirmDelete
        open={!!delRepay}
        onOpenChange={(o) => !o && setDelRepay(null)}
        title="Eliminar devolução?"
        description="O valor volta a contar como em dívida e o saldo da conta é recalculado."
        onConfirm={() => {
          if (delRepay) removeMovement(delRepay);
          setDelRepay(null);
          toast.success("Devolução eliminada.");
        }}
      />
    </>
  );
}
