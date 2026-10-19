import { GoalPlanEditor } from "@/components/finance/goal-reservations";
import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  goalViews,
  jarBalance,
  mainCurrency,
  savingsRecommendation,
  unrestrictedMoney,
  type GoalView,
} from "@/finance/engine";
import { currencyOptions } from "@/finance/currencies";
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
import { GOAL_PRIORITY_LABELS, GOAL_STATUS_LABELS, type Goal } from "@/finance/types";
import { EmptyState, Field, Money, PageHeader, Panel, fieldClass } from "@/components/finance/ui";
import { ConfirmDelete, Modal, ghostBtn, primaryBtn } from "@/components/finance/dialogs";

export const Route = createFileRoute("/metas")({
  head: () => ({
    meta: [
      { title: "Metas — Finanças" },
      {
        name: "description",
        content:
          "Metas de poupança com jarros virtuais: o dinheiro continua nas suas contas, mas fica reservado para cada objetivo.",
      },
      { property: "og:title", content: "Metas — Finanças" },
      { property: "og:description", content: "Metas de poupança e jarros virtuais." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Metas,
});

type GoalForm = {
  name: string;
  targetAmount: string;
  currency: string;
  deadline: string;
  priority: string;
  accountId: string;
  notes: string;
  startingMonth: string;
  initialReserved: string;
};

function Metas() {
  const { data, ready, today, setGoalStatus, removeGoal, removeJarMovement } = useFinance();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [jarTarget, setJarTarget] = useState<{ goal: GoalView; direction: "deposit" | "withdraw" } | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [removingJar, setRemovingJar] = useState<string | null>(null);

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const main = mainCurrency(data);
  const views = goalViews(data, today);
  const rec = savingsRecommendation(data, today);
  const unrestricted = unrestrictedMoney(data, currentMonthKey());
  const accountName = (id?: string) => data.accounts.find((a) => a.id === id)?.name ?? "—";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Metas"
        subtitle="Cada meta tem um jarro virtual: o dinheiro continua nas suas contas, mas fica reservado e deixa de contar como livre."
      >
        <button type="button" className={primaryBtn} onClick={() => { setEditing(null); setShowForm((v) => !v); }}>
          {showForm ? "Fechar" : "+ Nova meta"}
        </button>
      </PageHeader>

      <Panel
        title="Quanto pode poupar agora"
        description="Sugestão calculada a partir do dinheiro livre, das obrigações previstas até à próxima receita e da sua almofada. Nada é movido automaticamente."
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Dinheiro livre (não reservado)" value={unrestricted} />
          <Stat label="Obrigações previstas" value={-rec.obligations} />
          <Stat label="Almofada (reservado do plano)" value={-rec.buffer} />
          <Stat label="Pode reservar com segurança" value={rec.safeToSave} highlight />
        </div>
        {rec.nextIncomeDate ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Obrigações consideradas até à próxima receita esperada ({formatDate(rec.nextIncomeDate)}).
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Sem receita esperada com data no plano deste mês — foram consideradas as obrigações até ao fim do mês.
          </p>
        )}
      </Panel>

      {showForm ? (
        <Panel title={editing ? "Editar meta" : "Nova meta"}>
          <GoalFormEditor
            initial={editing}
            onDone={() => {
              setShowForm(false);
              setEditing(null);
            }}
          />
        </Panel>
      ) : null}

      {views.length === 0 ? (
        <Panel>
          <EmptyState>
            Ainda não tem metas. Crie a primeira — por exemplo, "Viagem ao Brasil" — e reserve
            dinheiro no seu jarro virtual.
          </EmptyState>
        </Panel>
      ) : (
        views.map((g) => {
          const r = rec.goals.find((x) => x.goal.id === g.id);
          const jarMovs = (data.jarMovements ?? [])
            .filter((j) => j.goalId === g.id)
            .sort((a, b) => b.date.localeCompare(a.date));
          return (
            <Panel
              key={g.id}
              id={`meta-${g.id}`}
              title={g.name}
              action={
                <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {GOAL_STATUS_LABELS[g.status]} · prioridade {GOAL_PRIORITY_LABELS[g.priority] ?? g.priority}
                </span>
              }
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="font-display text-2xl font-semibold tabular-nums">
                    {formatMoney(g.saved, g.currency)}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      de {formatMoney(g.targetAmount, g.currency)}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {g.deadline ? `Prazo: ${formatDate(g.deadline)}` : "Sem prazo"}
                    {g.accountId ? ` · jarro associado a ${accountName(g.accountId)}` : ""}
                    {g.requiredMonthly !== null
                      ? ` · precisa de ${formatMoney(g.requiredMonthly, g.currency)}/mês`
                      : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={`${primaryBtn} h-9`}
                    onClick={() => setJarTarget({ goal: g, direction: "deposit" })}
                  >
                    Reservar
                  </button>
                  <button
                    type="button"
                    className={`${ghostBtn} h-9`}
                    onClick={() => setJarTarget({ goal: g, direction: "withdraw" })}
                  >
                    Levantar
                  </button>
                </div>
              </div>

              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${g.progress}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{g.progress}% do objetivo</p>

              {r && g.status === "active" ? (
                <div className="mt-3 rounded-xl bg-muted/60 px-4 py-3 text-sm">
                  {r.recommended > 0 ? (
                    <p>
                      Sugestão: reservar <strong>{formatMoney(r.recommended, g.currency)}</strong> agora
                      {r.forecastMonth ? ` — conclui por volta de ${formatMonth(r.forecastMonth)}` : ""}.
                    </p>
                  ) : (
                    <p>Sem margem segura para esta meta este mês.</p>
                  )}
                  {r.note ? <p className="mt-1 text-xs text-muted-foreground">{r.note}</p> : null}
                </div>
              ) : null}

              <GoalPlanEditor key={`${g.id}:${g.targetAmount}:${g.deadline}`} goal={g} />

              {jarMovs.length > 0 ? (
                <ul className="mt-3 divide-y divide-border/60 text-sm">
                  {jarMovs.map((j) => (
                    <li key={j.id} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                        {formatDate(j.date)} · {j.direction === "deposit" ? "Reserva" : "Levantamento"} ·{" "}
                        {accountName(j.accountId)}
                        {j.notes ? ` · ${j.notes}` : ""}
                      </span>
                      <Money
                        value={j.direction === "deposit" ? j.amount : -j.amount}
                        signed
                        className="text-xs font-semibold"
                      />
                      <button
                        type="button"
                        className="text-[11px] text-destructive underline"
                        onClick={() => setRemovingJar(j.id)}
                      >
                        Anular
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-3 flex gap-3 text-[11px]">
                <button
                  type="button"
                  className="text-primary underline"
                  onClick={() => {
                    setEditing(g);
                    setShowForm(true);
                  }}
                >
                  Editar
                </button>
                {g.status === "active" ? (
                  <>
                    <button
                      type="button"
                      className="text-muted-foreground underline"
                      onClick={() => {
                        setGoalStatus(g.id, "completed");
                        toast.success("Meta marcada como concluída.");
                      }}
                    >
                      Concluir
                    </button>
                    <button
                      type="button"
                      className="text-muted-foreground underline"
                      onClick={() => {
                        setGoalStatus(g.id, "paused");
                        toast.success("Meta em pausa.");
                      }}
                    >
                      Pausar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="text-primary underline"
                    onClick={() => {
                      setGoalStatus(g.id, "active");
                      toast.success("Meta reativada.");
                    }}
                  >
                    Reativar
                  </button>
                )}
                <button type="button" className="text-destructive underline" onClick={() => setDeleting(g)}>
                  Eliminar
                </button>
              </div>
            </Panel>
          );
        })
      )}

      <JarDialog target={jarTarget} onClose={() => setJarTarget(null)} />
      <ConfirmDelete
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Eliminar meta?"
        description="Só é possível eliminar metas sem movimentos no jarro. O histórico financeiro nunca é apagado."
        onConfirm={() => {
          if (deleting) {
            const err = removeGoal(deleting.id);
            if (err) toast.error(err);
            else toast.success("Meta eliminada.");
          }
          setDeleting(null);
        }}
      />
      <ConfirmDelete
        open={!!removingJar}
        onOpenChange={(o) => !o && setRemovingJar(null)}
        title="Anular movimento do jarro?"
        description="O valor volta a contar como livre (ou reservado) conforme a direção do movimento."
        onConfirm={() => {
          if (removingJar) { const error = removeJarMovement(removingJar); if (error) { toast.error(error); return; } }
          setRemovingJar(null);
          toast.success("Movimento anulado.");
        }}
      />
    </div>
  );
}

function Stat({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div
      className={
        highlight
          ? "rounded-xl border border-primary/30 bg-accent/60 px-4 py-3"
          : "rounded-xl border border-border px-4 py-3"
      }
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <Money value={value} tone="neutral" className="mt-1 block text-lg font-semibold" />
    </div>
  );
}

/* ----------------------------------------------------------- formulário --- */

function GoalFormEditor({ initial, onDone }: { initial: Goal | null; onDone: () => void }) {
  const { data, saveGoalWithInitial } = useFinance();
  const main = mainCurrency(data);
  const [f, setF] = useState<GoalForm>(() =>
    initial
      ? {
          startingMonth: initial.startingMonth ?? currentMonthKey(),
          initialReserved: "",
          name: initial.name,
          targetAmount: String(initial.targetAmount).replace(".", ","),
          currency: initial.currency,
          deadline: initial.deadline ?? "",
          priority: String(initial.priority),
          accountId: initial.accountId ?? "",
          notes: initial.notes ?? "",
        }
      : { startingMonth: currentMonthKey(), initialReserved: "", name: "", targetAmount: "", currency: main, deadline: "", priority: "2", accountId: "", notes: "" },
  );
  const set = <K extends keyof GoalForm>(k: K, v: GoalForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const accounts = data.accounts.filter((a) => !a.archived);

  const submit = () => {
    const payload = {
      startingMonth: f.startingMonth || undefined,
      name: f.name.trim(),
      targetAmount: parseAmount(f.targetAmount),
      currency: f.currency,
      deadline: f.deadline || undefined,
      priority: Number.parseInt(f.priority, 10),
      accountId: f.accountId || undefined,
      notes: f.notes.trim() || undefined,
    };
    const err = saveGoalWithInitial(payload, initial?.id, !initial && parseAmount(f.initialReserved) > 0 ? { amount: parseAmount(f.initialReserved), date: todayISO(), accountId: f.accountId } : undefined);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success(initial ? "Meta atualizada. O que já está no jarro não mudou." : "Meta criada com o seu jarro virtual.");
    onDone();
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nome">
        <input className={fieldClass} value={f.name} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <Field label="Objetivo (valor)">
        <input className={fieldClass} value={f.targetAmount} onChange={(e) => set("targetAmount", e.target.value)} inputMode="decimal" placeholder="0,00" />
      </Field>
      <Field label="Moeda">
        <select className={fieldClass} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
          {currencyOptions().map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Prazo (opcional)">
        <input type="date" className={fieldClass} value={f.deadline} onChange={(e) => set("deadline", e.target.value)} />
      </Field>
      <Field label="Mês inicial das reservas"><input type="month" className={fieldClass} value={f.startingMonth} onChange={(e) => set("startingMonth", e.target.value)} /></Field>
      {!initial ? <Field label="Valor já reservado (€)"><input inputMode="decimal" className={fieldClass} value={f.initialReserved} onChange={(e) => set("initialReserved", e.target.value)} /></Field> : null}
      <Field label="Prioridade">
        <select className={fieldClass} value={f.priority} onChange={(e) => set("priority", e.target.value)}>
          <option value="1">Alta</option>
          <option value="2">Média</option>
          <option value="3">Baixa</option>
        </select>
      </Field>
      <Field label="Conta/instituição do jarro (opcional, ex.: Wise)">
        <select className={fieldClass} value={f.accountId} onChange={(e) => set("accountId", e.target.value)}>
          <option value="">Nenhuma</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Notas" className="sm:col-span-2">
        <input className={fieldClass} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
      </Field>
      <div className="flex gap-2 sm:col-span-2">
        <button type="button" className={primaryBtn} onClick={submit}>
          {initial ? "Guardar alterações" : "Criar meta"}
        </button>
        <button type="button" className={ghostBtn} onClick={onDone}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------- movimento de jarro ----- */

function JarDialog({
  target,
  onClose,
}: {
  target: { goal: GoalView; direction: "deposit" | "withdraw" } | null;
  onClose: () => void;
}) {
  const { data, addJarMovement } = useFinance();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [lastKey, setLastKey] = useState("");

  const key = target ? `${target.goal.id}:${target.direction}` : "";
  if (key !== lastKey) {
    setLastKey(key);
    if (target) {
      setAmount("");
      setDate(todayISO());
      setAccountId(target.goal.accountId ?? "");
      setNotes("");
    }
  }

  if (!target) return null;
  const { goal, direction } = target;
  const accounts = data.accounts.filter((a) => !a.archived);
  const balance = jarBalance(data, goal.id);

  const submit = () => {
    const err = addJarMovement({
      goalId: goal.id,
      direction,
      date,
      amount: parseAmount(amount),
      accountId,
      notes: notes.trim() || undefined,
    });
    if (err) {
      toast.error(err);
      return;
    }
    toast.success(direction === "deposit" ? "Dinheiro reservado no jarro." : "Dinheiro levantado do jarro.");
    onClose();
  };

  return (
    <Modal
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={direction === "deposit" ? `Reservar para ${goal.name}` : `Levantar de ${goal.name}`}
      description={
        direction === "deposit"
          ? "O dinheiro continua na sua conta, mas fica reservado e deixa de contar como livre. Não é uma despesa."
          : `O jarro tem ${formatMoney(balance, goal.currency)} reservados. O valor levantado volta a contar como livre.`
      }
    >
      <div className="grid gap-3">
        <Field label="Valor">
          <input className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0,00" />
        </Field>
        <Field label="Data">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Conta onde o dinheiro está">
          <select className={fieldClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Escolher…</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notas">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <button type="button" className={primaryBtn} onClick={submit}>
            Confirmar
          </button>
          <button type="button" className={ghostBtn} onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  );
}
