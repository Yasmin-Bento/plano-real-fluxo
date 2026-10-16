import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  addMonths,
  convertToMain,
  mainCurrency,
  subscriptionAnnualEquivalent,
  subscriptionMonthCharges,
  subscriptionMonthlyEquivalent,
} from "@/finance/engine";
import { currencyOptions } from "@/finance/currencies";
import { formatDate, formatEUR, formatMoney, formatMonth, parseAmount, round2, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import {
  COST_RESPONSIBILITY_LABELS,
  SUBSCRIPTION_FREQUENCY_LABELS,
  SUBSCRIPTION_METHOD_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  type CostResponsibility,
  type Subscription,
  type SubscriptionFrequency,
  type SubscriptionPaymentMethod,
} from "@/finance/types";
import { EmptyState, Field, Money, PageHeader, Panel, fieldClass } from "@/components/finance/ui";
import { ConfirmDelete, Modal, ghostBtn, primaryBtn } from "@/components/finance/dialogs";

export const Route = createFileRoute("/assinaturas")({
  head: () => ({
    meta: [
      { title: "Assinaturas — Finanças" },
      {
        name: "description",
        content:
          "Assinaturas recorrentes com previsão de cobranças, confirmação de pagamentos e apoio a várias moedas.",
      },
      { property: "og:title", content: "Assinaturas — Finanças" },
      { property: "og:description", content: "Previsão e confirmação de assinaturas recorrentes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Assinaturas,
});

type SubForm = {
  name: string;
  amount: string;
  currency: string;
  frequency: SubscriptionFrequency;
  billingDay: string;
  startDate: string;
  endDate: string;
  categoryId: string;
  paymentMethod: SubscriptionPaymentMethod;
  accountId: string;
  cardId: string;
  rateProvider: string;
  manualRate: string;
  notes: string;
};

const emptyForm = (main: string): SubForm => ({
  name: "",
  amount: "",
  currency: main,
  frequency: "monthly",
  billingDay: "1",
  startDate: todayISO(),
  endDate: "",
  categoryId: "",
  paymentMethod: "direct_debit",
  accountId: "",
  cardId: "",
  rateProvider: "",
  manualRate: "",
  notes: "",
});

function Assinaturas() {
  const { data, ready, today, setSubscriptionStatus, removeSubscription } = useFinance();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [confirming, setConfirming] = useState<{ sub: Subscription; date: string } | null>(null);
  const [deleting, setDeleting] = useState<Subscription | null>(null);
  const [month, setMonth] = useState<string | null>(null);

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const main = mainCurrency(data);
  const subs = [...(data.subscriptions ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-PT"));
  const active = subs.filter((s) => s.status === "active");
  const viewMonth = month ?? today.slice(0, 7);
  const charges = subscriptionMonthCharges(data, viewMonth, today);
  const unpaid = charges.filter((o) => o.status !== "paga");
  const paid = charges.filter((o) => o.status === "paga");

  const monthlyTotal = round2(
    active.reduce((s, sub) => {
      const eq = subscriptionMonthlyEquivalent(sub);
      const conv = convertToMain(data, eq, sub.currency, sub.manualRate);
      return s + (conv?.value ?? 0);
    }, 0),
  );
  const annualTotal = round2(
    active.reduce((s, sub) => {
      const eq = subscriptionAnnualEquivalent(sub);
      const conv = convertToMain(data, eq, sub.currency, sub.manualRate);
      return s + (conv?.value ?? 0);
    }, 0),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Assinaturas"
        subtitle="Despesas recorrentes com previsão de cobranças. O custo só conta quando confirma o pagamento."
      >
        <button type="button" className={primaryBtn} onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Fechar" : "+ Nova assinatura"}
        </button>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Assinaturas ativas" text={String(active.length)} />
        <Stat label="Custo mensal equivalente" value={monthlyTotal} />
        <Stat label="Custo anual equivalente" value={annualTotal} />
      </div>

      {showForm ? (
        <Panel title={editing ? "Editar assinatura" : "Nova assinatura"}>
          <SubscriptionForm
            initial={editing}
            onDone={() => {
              setShowForm(false);
              setEditing(null);
            }}
          />
        </Panel>
      ) : null}

      <Panel title="As suas assinaturas">
        {subs.length === 0 ? (
          <EmptyState>Ainda não tem assinaturas registadas.</EmptyState>
        ) : (
          <ul className="divide-y divide-border/60">
            {subs.map((s) => {
              const conv = convertToMain(data, s.amount, s.currency, s.manualRate);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {s.name}{" "}
                      <span className="ml-1 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {SUBSCRIPTION_STATUS_LABELS[s.status]}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {SUBSCRIPTION_FREQUENCY_LABELS[s.frequency]} · dia {s.billingDay} ·{" "}
                      {SUBSCRIPTION_METHOD_LABELS[s.paymentMethod]}
                      {s.endDate ? ` · termina ${formatDate(s.endDate)}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">
                      {formatMoney(s.amount, s.currency)}
                    </p>
                    {s.currency !== main && conv ? (
                      <p className="text-xs text-muted-foreground">
                        ≈ {formatEUR(conv.value)} ({conv.source})
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-3 text-[11px]">
                    <button
                      type="button"
                      className="text-primary underline"
                      onClick={() => {
                        setEditing(s);
                        setShowForm(true);
                      }}
                    >
                      Editar
                    </button>
                    {s.status === "active" ? (
                      <button
                        type="button"
                        className="text-muted-foreground underline"
                        onClick={() => {
                          setSubscriptionStatus(s.id, "paused");
                          toast.success("Assinatura em pausa.");
                        }}
                      >
                        Pausar
                      </button>
                    ) : s.status === "paused" ? (
                      <button
                        type="button"
                        className="text-primary underline"
                        onClick={() => {
                          setSubscriptionStatus(s.id, "active");
                          toast.success("Assinatura retomada.");
                        }}
                      >
                        Retomar
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="text-destructive underline"
                      onClick={() => setDeleting(s)}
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

      <div>
        <div className="mb-3 flex items-center justify-center gap-2 text-sm">
          <button
            type="button"
            className={`${ghostBtn} h-8 px-2 text-xs`}
            aria-label="Mês anterior"
            onClick={() => setMonth(addMonths(viewMonth, -1))}
          >
            ‹
          </button>
          <span className="min-w-[8rem] text-center font-medium">{formatMonth(viewMonth)}</span>
          <button
            type="button"
            className={`${ghostBtn} h-8 px-2 text-xs`}
            aria-label="Mês seguinte"
            onClick={() => setMonth(addMonths(viewMonth, 1))}
          >
            ›
          </button>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel
            title="Cobranças do mês"
            description="Cobranças por pagar neste mês. Confirme cada pagamento quando acontecer — só aí é que o dinheiro sai."
          >
            {unpaid.length === 0 ? (
              <EmptyState>Sem cobranças por pagar neste mês.</EmptyState>
            ) : (
              <ul className="divide-y divide-border/60">
                {unpaid.map((o) => (
                  <li key={o.key} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {o.subscription?.name ?? "Assinatura"}{" "}
                        <span
                          className={`ml-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            o.status === "vencida"
                              ? "border-destructive/40 text-destructive"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          {o.status === "vencida" ? "Vencida" : "Pendente"}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Vence a {formatDate(o.date)}
                        {o.subscription ? ` · ${SUBSCRIPTION_METHOD_LABELS[o.subscription.paymentMethod]}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums">{formatMoney(o.amount, o.currency)}</p>
                      {o.estimatedMain !== null && o.currency !== main ? (
                        <p className="text-xs text-muted-foreground">
                          ≈ {formatEUR(o.estimatedMain)} ({o.estimateSource})
                        </p>
                      ) : null}
                      {o.estimatedMain === null && o.currency !== main ? (
                        <p className="text-xs text-muted-foreground">Sem taxa de câmbio disponível</p>
                      ) : null}
                    </div>
                    {o.subscription ? (
                      <button
                        type="button"
                        className={`${ghostBtn} h-8 px-3 text-xs`}
                        onClick={() => setConfirming({ sub: o.subscription!, date: o.date })}
                      >
                        Confirmar pagamento
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Pagamentos confirmados"
            description="Pagamentos confirmados de cobranças deste mês (mês da cobrança, não do pagamento)."
          >
            {paid.length === 0 ? (
              <EmptyState>Sem pagamentos confirmados neste mês.</EmptyState>
            ) : (
              <ul className="divide-y divide-border/60">
                {paid.map((o) => (
                  <li key={o.key} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {o.subscription?.name ?? "Assinatura"}{" "}
                        <span className="ml-1 rounded-full border border-primary/40 px-2 py-0.5 text-[10px] font-medium text-primary">
                          Paga
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Vencia a {formatDate(o.date)}
                        {o.payment ? ` · paga em ${formatDate(o.payment.date)}` : ""}
                        {o.payment ? ` · ${COST_RESPONSIBILITY_LABELS[o.payment.responsibility]}` : ""}
                        {o.payment?.receivableId ? " · reembolso em A Receber" : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums">{formatMoney(o.amount, o.currency)}</p>
                      {o.estimatedMain !== null && o.currency !== main ? (
                        <p className="text-xs text-muted-foreground">
                          {o.payment?.amountMain ? "" : "≈ "}
                          {formatEUR(o.estimatedMain)}
                          {o.estimateSource ? ` (${o.estimateSource})` : ""}
                        </p>
                      ) : null}
                    </div>
                    {o.payment ? <UndoPaymentButton paymentId={o.payment.id} /> : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <ConfirmPaymentDialog target={confirming} onClose={() => setConfirming(null)} />
      <ConfirmDelete
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Eliminar assinatura?"
        description="Se já tiver pagamentos confirmados, a assinatura fica cancelada e o histórico é mantido. Caso contrário, é eliminada."
        onConfirm={() => {
          if (deleting) {
            const result = removeSubscription(deleting.id);
            toast.success(result === "canceled" ? "Assinatura cancelada (histórico mantido)." : "Assinatura eliminada.");
          }
          setDeleting(null);
        }}
      />
    </div>
  );
}

function UndoPaymentButton({ paymentId }: { paymentId: string }) {
  const { removeSubscriptionPayment } = useFinance();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="text-[11px] text-destructive underline"
        onClick={() => setOpen(true)}
      >
        Anular
      </button>
      <ConfirmDelete
        open={open}
        onOpenChange={setOpen}
        title="Anular este pagamento?"
        description="O movimento de despesa, a compra no cartão ou o reembolso criados por esta confirmação serão removidos. A ocorrência volta a aparecer como prevista."
        onConfirm={() => {
          const err = removeSubscriptionPayment(paymentId);
          if (err) toast.error(err);
          else toast.success("Pagamento anulado.");
          setOpen(false);
        }}
      />
    </>
  );
}

function Stat({ label, value, text }: { label: string; value?: number; text?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-[var(--shadow-soft)]">
      <p className="text-xs text-muted-foreground">{label}</p>
      {text !== undefined ? (
        <p className="mt-1 font-display text-lg font-semibold tabular-nums">{text}</p>
      ) : (
        <Money value={value ?? 0} tone="neutral" className="mt-1 block text-lg font-semibold" />
      )}
    </div>
  );
}

function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ----------------------------------------------------------- formulário --- */

function SubscriptionForm({ initial, onDone }: { initial: Subscription | null; onDone: () => void }) {
  const { data, addSubscription, updateSubscription } = useFinance();
  const main = mainCurrency(data);
  const [f, setF] = useState<SubForm>(() =>
    initial
      ? {
          name: initial.name,
          amount: String(initial.amount).replace(".", ","),
          currency: initial.currency,
          frequency: initial.frequency,
          billingDay: String(initial.billingDay),
          startDate: initial.startDate,
          endDate: initial.endDate ?? "",
          categoryId: initial.categoryId ?? "",
          paymentMethod: initial.paymentMethod,
          accountId: initial.accountId ?? "",
          cardId: initial.cardId ?? "",
          rateProvider: initial.rateProvider ?? "",
          manualRate: initial.manualRate ? String(initial.manualRate).replace(".", ",") : "",
          notes: initial.notes ?? "",
        }
      : emptyForm(main),
  );
  const set = <K extends keyof SubForm>(k: K, v: SubForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const accounts = data.accounts.filter((a) => !a.archived);
  const cards = (data.creditCards ?? []).filter((c) => c.active);
  const categories = data.categories.filter((c) => !c.archived);
  const currencies = currencyOptions();
  const isCard = f.paymentMethod === "credit_card";
  const foreign = f.currency !== main;

  const submit = () => {
    const payload = {
      name: f.name.trim(),
      amount: parseAmount(f.amount),
      currency: f.currency,
      frequency: f.frequency,
      billingDay: Number.parseInt(f.billingDay, 10),
      startDate: f.startDate,
      endDate: f.endDate || undefined,
      categoryId: f.categoryId || undefined,
      paymentMethod: f.paymentMethod,
      accountId: isCard ? undefined : f.accountId || undefined,
      cardId: isCard ? f.cardId || undefined : undefined,
      rateProvider: f.rateProvider.trim() || undefined,
      manualRate: f.manualRate ? parseAmount(f.manualRate) : undefined,
      notes: f.notes.trim() || undefined,
    };
    const err = initial ? updateSubscription(initial.id, payload) : addSubscription(payload);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success(initial ? "Assinatura atualizada." : "Assinatura criada.");
    onDone();
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nome">
        <input className={fieldClass} value={f.name} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <Field label="Valor">
        <input
          className={fieldClass}
          value={f.amount}
          onChange={(e) => set("amount", e.target.value)}
          inputMode="decimal"
          placeholder="0,00"
        />
      </Field>
      <Field label="Moeda">
        <select className={fieldClass} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Frequência">
        <select
          className={fieldClass}
          value={f.frequency}
          onChange={(e) => set("frequency", e.target.value as SubscriptionFrequency)}
        >
          {(Object.keys(SUBSCRIPTION_FREQUENCY_LABELS) as SubscriptionFrequency[]).map((k) => (
            <option key={k} value={k}>
              {SUBSCRIPTION_FREQUENCY_LABELS[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Dia de cobrança">
        <input
          className={fieldClass}
          value={f.billingDay}
          onChange={(e) => set("billingDay", e.target.value)}
          inputMode="numeric"
        />
      </Field>
      <Field label="Início da cobrança (1.ª cobrança possível a partir desta data)">
        <input type="date" className={fieldClass} value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
      </Field>
      <Field label="Fim (opcional)">
        <input type="date" className={fieldClass} value={f.endDate} onChange={(e) => set("endDate", e.target.value)} />
      </Field>
      <Field label="Categoria">
        <select className={fieldClass} value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
          <option value="">Sem categoria</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Método de pagamento">
        <select
          className={fieldClass}
          value={f.paymentMethod}
          onChange={(e) => set("paymentMethod", e.target.value as SubscriptionPaymentMethod)}
        >
          {(Object.keys(SUBSCRIPTION_METHOD_LABELS) as SubscriptionPaymentMethod[]).map((k) => (
            <option key={k} value={k}>
              {SUBSCRIPTION_METHOD_LABELS[k]}
            </option>
          ))}
        </select>
      </Field>
      {isCard ? (
        <Field label="Cartão de crédito">
          <select className={fieldClass} value={f.cardId} onChange={(e) => set("cardId", e.target.value)}>
            <option value="">Escolher…</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <Field label="Conta de pagamento">
          <select className={fieldClass} value={f.accountId} onChange={(e) => set("accountId", e.target.value)}>
            <option value="">Escolher…</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {foreign ? (
        <>
          <Field label="Instituição da taxa (ex.: Wise) — opcional">
            <input className={fieldClass} value={f.rateProvider} onChange={(e) => set("rateProvider", e.target.value)} />
          </Field>
          <Field label={`Taxa manual: 1 ${f.currency} = ? ${main} (opcional)`}>
            <input
              className={fieldClass}
              value={f.manualRate}
              onChange={(e) => set("manualRate", e.target.value)}
              inputMode="decimal"
              placeholder="Usa a taxa de referência se vazio"
            />
          </Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            A taxa de referência é apenas indicativa e nunca altera os valores que registar.
          </p>
        </>
      ) : null}
      <Field label="Notas" className="sm:col-span-2">
        <input className={fieldClass} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
      </Field>
      <div className="flex gap-2 sm:col-span-2">
        <button type="button" className={primaryBtn} onClick={submit}>
          {initial ? "Guardar alterações" : "Criar assinatura"}
        </button>
        <button type="button" className={ghostBtn} onClick={onDone}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------- confirmar pagamento ---------- */

function ConfirmPaymentDialog({
  target,
  onClose,
}: {
  target: { sub: Subscription; date: string } | null;
  onClose: () => void;
}) {
  const { data, confirmSubscriptionPayment } = useFinance();
  const main = mainCurrency(data);
  const sub = target?.sub;
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [amountMain, setAmountMain] = useState("");
  const [responsibility, setResponsibility] = useState<CostResponsibility>("self");
  const [personId, setPersonId] = useState("");
  const [notes, setNotes] = useState("");
  const [lastKey, setLastKey] = useState("");

  // Reinicia o formulário quando muda a ocorrência alvo.
  const key = target ? `${target.sub.id}:${target.date}` : "";
  if (key !== lastKey) {
    setLastKey(key);
    if (target) {
      setDate(todayISO());
      setAmount(String(target.sub.amount).replace(".", ","));
      setAmountMain("");
      setResponsibility("self");
      setPersonId("");
      setNotes("");
    }
  }

  if (!target || !sub) return null;
  const foreign = sub.currency !== main;
  const conv = convertToMain(data, parseAmount(amount) || sub.amount, sub.currency, sub.manualRate);

  const submit = () => {
    const err = confirmSubscriptionPayment({
      subscriptionId: sub.id,
      occurrenceDate: target.date,
      date,
      amount: parseAmount(amount),
      amountMain: foreign && amountMain ? parseAmount(amountMain) : undefined,
      responsibility,
      personId: responsibility === "reimbursable" ? personId || undefined : undefined,
      notes: notes.trim() || undefined,
    });
    if (err) {
      toast.error(err);
      return;
    }
    toast.success("Pagamento confirmado.");
    onClose();
  };

  return (
    <Modal
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={`Confirmar pagamento — ${sub.name}`}
      description={`Ocorrência prevista para ${formatDate(target.date)}. Só agora é que o custo passa a contar como real.`}
    >
      <div className="grid gap-3">
        <Field label="Data do pagamento">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={`Valor pago (${sub.currency})`}>
          <input className={fieldClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        {foreign ? (
          <>
            <Field label={`Valor real em ${main} (o que saiu da conta)`}>
              <input
                className={fieldClass}
                value={amountMain}
                onChange={(e) => setAmountMain(e.target.value)}
                inputMode="decimal"
                placeholder={conv ? `≈ ${formatEUR(conv.value)} (${conv.source})` : "Sem taxa disponível — indique o valor"}
              />
            </Field>
            <p className="text-xs text-muted-foreground">
              Se deixar vazio, usa a taxa disponível como estimativa. O valor real que indicar tem
              sempre prioridade sobre taxas de referência.
            </p>
          </>
        ) : null}
        <Field label="Quem suporta este custo?">
          <select
            className={fieldClass}
            value={responsibility}
            onChange={(e) => setResponsibility(e.target.value as CostResponsibility)}
          >
            {(Object.keys(COST_RESPONSIBILITY_LABELS) as CostResponsibility[]).map((k) => (
              <option key={k} value={k}>
                {COST_RESPONSIBILITY_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
        {responsibility === "other" ? (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Não sai dinheiro das suas contas: fica apenas registado que outra pessoa pagou.
          </p>
        ) : null}
        {responsibility === "reimbursable" ? (
          <Field label="Quem lhe vai reembolsar?">
            <select className={fieldClass} value={personId} onChange={(e) => setPersonId(e.target.value)}>
              <option value="">Escolher…</option>
              {data.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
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
