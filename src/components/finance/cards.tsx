import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/i18n/provider";
import { toast } from "sonner";
import { cardView, installmentSchedule, statementDates } from "@/finance/engine";
import { currencyOptions, DEFAULT_CURRENCY } from "@/finance/currencies";
import { formatDate, formatMoney, formatMonth, parseAmount, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import type { CardPayment, CardPurchase, CreditCard } from "@/finance/types";
import { Field, fieldClass } from "./ui";
import { Modal, ghostBtn, primaryBtn } from "./dialogs";

export const payBtn =
  "inline-flex h-9 items-center justify-center rounded-lg bg-[var(--color-gain)] px-3 text-sm font-medium text-primary-foreground hover:opacity-90";

const amountStr = (n: number) => String(n).replace(".", ",");

export function CurrencySelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (code: string) => void;
}) {
  const { language } = useLanguage();
  const [q, setQ] = useState("");
  const all = useMemo(() => currencyOptions(), [language]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const f = t
      ? all.filter((c) => c.code.toLowerCase().includes(t) || c.name.toLowerCase().includes(t))
      : all;
    return f.some((c) => c.code === value) ? f : [...all.filter((c) => c.code === value), ...f];
  }, [q, all, value]);
  return (
    <div className="space-y-1.5">
      <input
        className={fieldClass}
        placeholder="Pesquisar moeda (ex.: BRL, real)"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <select className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {list.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} — {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ------------------------------------------------------------- cartão ---- */

export function CardDialog({
  open,
  onOpenChange,
  card,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  card?: CreditCard | undefined;
}) {
  const { data, addCard, updateCard } = useFinance();
  const banks = data.accounts.filter((a) => !a.archived && a.type !== "restricted");
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [limit, setLimit] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [accountId, setAccountId] = useState("");
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(card?.name ?? "");
    setInstitution(card?.institution ?? "");
    setCurrency(card?.currency ?? data.settings?.mainCurrency ?? DEFAULT_CURRENCY);
    setLimit(card ? amountStr(card.limit) : "");
    setClosingDay(card ? String(card.closingDay) : "");
    setDueDay(card ? String(card.dueDay) : "");
    setAccountId(card?.accountId ?? "");
    setActive(card?.active ?? true);
    setNotes(card?.notes ?? "");
  }, [open, card, data.settings?.mainCurrency]);

  const hasHistory = !!card && data.cardPurchases.some((p) => p.cardId === card.id);

  const submit = () => {
    const payload = {
      name: name.trim(),
      institution: institution.trim() || undefined,
      currency,
      limit: parseAmount(limit),
      closingDay: Number(closingDay),
      dueDay: Number(dueDay),
      accountId: accountId || undefined,
      active,
      notes: notes.trim() || undefined,
    };
    const err = card ? updateCard(card.id, payload) : addCard(payload);
    if (err) { toast.error(err); return; }
    toast.success(card ? "Cartão atualizado." : "Cartão criado.");
    onOpenChange(false);
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={card ? "Editar cartão" : "Novo cartão de crédito"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome ou alcunha">
          <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Instituição financeira">
          <input className={fieldClass} value={institution} onChange={(e) => setInstitution(e.target.value)} />
        </Field>
        <Field label="Limite de crédito">
          <input className={fieldClass} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0,00" />
        </Field>
        <Field label="Conta para pagar a fatura">
          <select className={fieldClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Escolher…</option>
            {banks.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Dia de fecho da fatura">
          <input className={fieldClass} inputMode="numeric" value={closingDay} onChange={(e) => setClosingDay(e.target.value)} placeholder="1–31" />
        </Field>
        <Field label="Dia de vencimento">
          <input className={fieldClass} inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} placeholder="1–31" />
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Moeda do cartão">
          {hasHistory ? (
            <p className="text-sm">{currency} <span className="text-xs text-muted-foreground">(não pode mudar com compras registadas)</span></p>
          ) : (
            <CurrencySelect value={currency} onChange={setCurrency} />
          )}
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Notas (opcional)">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Cartão ativo
      </label>
      <p className="mt-3 text-xs text-muted-foreground">
        Compras até ao dia de fecho (inclusive) entram na fatura desse mês; depois do fecho, na do mês seguinte.
        Em meses mais curtos usa-se o último dia do mês.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={() => onOpenChange(false)}>Cancelar</button>
        <button type="button" className={primaryBtn} onClick={submit}>Guardar</button>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------- compra ---- */

export function PurchaseDialog({
  open,
  onOpenChange,
  card,
  purchase,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  card: CreditCard;
  purchase?: CardPurchase | undefined;
}) {
  const { data, today, saveCardPurchase } = useFinance();
  const categories = data.categories.filter((c) => !c.archived);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState("");
  const [installments, setInstallments] = useState("1");
  const [notes, setNotes] = useState("");
  const [overOk, setOverOk] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDescription(purchase?.description ?? "");
    setAmount(purchase ? amountStr(purchase.amount) : "");
    setDate(purchase?.date ?? todayISO());
    setCategoryId(purchase?.categoryId ?? "");
    setInstallments(String(purchase?.installments ?? 1));
    setNotes(purchase?.notes ?? "");
    setOverOk(false);
    setNeedsConfirm(false);
  }, [open, purchase]);

  const value = parseAmount(amount);
  const n = Math.max(1, Math.floor(Number(installments) || 1));
  const view = cardView(data, card, today);
  const availableForThis = view.available + (purchase?.cardId === card.id ? purchase.amount : 0);
  const overLimit = value > availableForThis + 0.005;
  const schedule = value > 0 && date ? installmentSchedule(card, { id: "x", amount: value, date, installments: n }) : [];

  const submit = (confirmPaid = false) => {
    if (overLimit && !overOk) { toast.error("Esta compra excede o crédito disponível. Reveja e confirme."); return; }
    const res = saveCardPurchase(
      {
        cardId: card.id,
        description: description.trim(),
        amount: value,
        currency: card.currency,
        date,
        categoryId: categoryId || undefined,
        installments: n,
        notes: notes.trim() || undefined,
      },
      { id: purchase?.id, confirmPaid },
    );
    if (res.needsConfirm) { setNeedsConfirm(true); return; }
    if (res.error) { toast.error(res.error); return; }
    toast.success(purchase ? "Compra atualizada." : "Compra registada.");
    onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={purchase ? "Editar compra no cartão" : "Nova compra no cartão"}
      description={`${card.name} · conta como consumo na data da compra; não sai dinheiro da conta até pagar a fatura.`}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Descrição">
          <input className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label={`Valor total (${card.currency})`}>
          <input className={fieldClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
        </Field>
        <Field label="Data da compra">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Prestações">
          <input className={fieldClass} inputMode="numeric" value={installments} onChange={(e) => setInstallments(e.target.value)} />
        </Field>
        <Field label="Categoria">
          <select className={fieldClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Notas (opcional)">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>

      {schedule.length > 0 ? (
        <div className="mt-3 rounded-lg bg-muted/50 p-3 text-xs">
          <p className="mb-1 font-medium">Distribuição pelas faturas</p>
          <ul className="space-y-0.5">
            {schedule.slice(0, 12).map((s) => (
              <li key={s.index} className="flex justify-between">
                <span>
                  {s.count > 1 ? `${s.index}/${s.count} · ` : ""}Fatura {formatMonth(s.statementMonth)} (vence{" "}
                  {formatDate(statementDates(card, s.statementMonth).dueDate)})
                </span>
                <span className="tabular-nums">{formatMoney(s.amount, card.currency)}</span>
              </li>
            ))}
            {schedule.length > 12 ? <li>… mais {schedule.length - 12} prestações</li> : null}
          </ul>
        </div>
      ) : null}

      {overLimit ? (
        <div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="font-medium text-destructive">
            Esta compra excede o crédito disponível ({formatMoney(availableForThis, card.currency)}).
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Não assumimos que o banco aceitou. Confirme apenas se a compra foi realmente aprovada.
          </p>
          <label className="mt-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={overOk} onChange={(e) => setOverOk(e.target.checked)} />
            Revi e confirmo que esta compra foi aceite pelo banco.
          </label>
        </div>
      ) : null}

      {needsConfirm ? (
        <div className="mt-3 rounded-lg border border-border bg-accent/40 p-3 text-sm">
          <p className="font-medium">Esta alteração afeta faturas que já têm pagamentos.</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Os pagamentos registados não serão alterados; apenas o total da fatura é recalculado.
          </p>
          <button type="button" className={`${primaryBtn} mt-2`} onClick={() => submit(true)}>
            Confirmo, guardar mesmo assim
          </button>
        </div>
      ) : null}

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={() => onOpenChange(false)}>Cancelar</button>
        <button type="button" className={primaryBtn} onClick={() => submit(false)}>Guardar</button>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------- pagamento ---- */

export function StatementPaymentDialog({
  open,
  onOpenChange,
  card,
  statementId,
  remaining,
  payment,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  card: CreditCard;
  statementId: string;
  remaining: number;
  payment?: CardPayment | undefined;
}) {
  const { data, saveCardPayment } = useFinance();
  const accounts = data.accounts.filter((a) => !a.archived && a.type !== "restricted");
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setDate(payment?.date ?? todayISO());
    setAccountId(payment?.accountId ?? card.accountId ?? "");
    setAmount(amountStr(payment ? payment.amount : remaining));
    setNotes(payment?.notes ?? "");
  }, [open, payment, card.accountId, remaining]);

  const submit = () => {
    const err = saveCardPayment(
      { cardId: card.id, statementId, date, accountId, amount: parseAmount(amount), notes: notes.trim() || undefined },
      payment?.id,
    );
    if (err) { toast.error(err); return; }
    toast.success(payment ? "Pagamento atualizado." : "Pagamento registado.");
    onOpenChange(false);
  };

  const month = statementId.split(":").pop() ?? "";
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={payment ? "Editar pagamento da fatura" : "Marcar fatura como paga"}
      description={`${card.name} · ${formatMonth(month)}. Pagar a fatura liquida dívida — não é uma nova despesa.`}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Data do pagamento">
          <input type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Conta de pagamento">
          <select className={fieldClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Escolher…</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </Field>
        <Field label={`Valor pago (${card.currency})`}>
          <input className={fieldClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Notas (opcional)">
          <input className={fieldClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {!payment ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Em falta nesta fatura: {formatMoney(remaining, card.currency)}. Pode pagar só uma parte.
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={ghostBtn} onClick={() => onOpenChange(false)}>Cancelar</button>
        <button type="button" className={payBtn} onClick={submit}>Confirmar pagamento</button>
      </div>
    </Modal>
  );
}

export function UtilizationBar({ ratio }: { ratio: number }) {
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={ratio > 1 ? "h-full bg-destructive" : "h-full bg-primary"}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

