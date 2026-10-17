import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { STATEMENT_STATUS_LABELS, cardView, type Statement } from "@/finance/engine";
import { formatDate, formatMoney, formatMonth } from "@/finance/format";
import { useFinance } from "@/finance/store";
import type { CardPayment, CardPurchase } from "@/finance/types";
import { EmptyState, PageHeader, Panel } from "@/components/finance/ui";
import { ConfirmDelete, ghostBtn, primaryBtn } from "@/components/finance/dialogs";
import {
  CardDialog,
  PurchaseDialog,
  StatementPaymentDialog,
  UtilizationBar,
  payBtn,
} from "@/components/finance/cards";

export const Route = createFileRoute("/cartoes/$cardId")({
  head: () => ({
    meta: [
      { title: "Cartão — Cartões de Crédito — Finanças" },
      { name: "description", content: "Faturas, compras, prestações e pagamentos de um cartão de crédito." },
      { property: "og:title", content: "Cartão de crédito — Finanças" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:description", content: "Detalhe de faturas e pagamentos do cartão." },
    ],
  }),
  component: CardDetail,
});

function CardDetail() {
  const { cardId } = Route.useParams();
  const { data, ready, today, removeCard, removeCardPurchase, removeCardPayment } = useFinance();
  const [editCard, setEditCard] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<CardPurchase | undefined>();
  const [pay, setPay] = useState<{ st: Statement; payment?: CardPayment | undefined } | null>(null);
  const [delPurchase, setDelPurchase] = useState<{ p: CardPurchase; paid: boolean } | null>(null);
  const [delPayment, setDelPayment] = useState<CardPayment | null>(null);
  const [delCard, setDelCard] = useState(false);
  const [openSt, setOpenSt] = useState<string | null>(null);

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;
  const card = data.creditCards.find((c) => c.id === cardId);
  if (!card)
    return (
      <Panel>
        <EmptyState>Cartão não encontrado. <Link to="/cartoes" className="underline">Voltar</Link></EmptyState>
      </Panel>
    );
  const v = cardView(data, card, today);
  const cur = card.currency;
  const m = (n: number) => formatMoney(n, cur);
  const account = data.accounts.find((a) => a.id === card.accountId);
  const futureInstallments = v.statements
    .filter((s) => s.closingDate >= today && s.month !== v.current?.month)
    .reduce((s, st) => s + st.total, 0);
  const statements = [...v.statements].reverse();
  const catName = (id?: string) => data.categories.find((c) => c.id === id)?.name ?? "Sem categoria";

  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">
        <Link to="/cartoes" className="underline">Cartões de Crédito</Link> / {card.name}
      </p>
      <PageHeader
        title={card.name}
        subtitle={`${card.institution ?? "—"} · ${cur} · fecha dia ${card.closingDay}, vence dia ${card.dueDay}${account ? ` · paga por ${account.name}` : ""}${card.active ? "" : " · inativo"}`}
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ghostBtn} onClick={() => setEditCard(true)}>Editar</button>
          <button type="button" className={primaryBtn} onClick={() => { setEditingPurchase(undefined); setPurchaseOpen(true); }}>
            + Nova compra
          </button>
        </div>
      </PageHeader>

      <Panel title="Resumo do cartão">
        <div className="grid gap-4 sm:grid-cols-4">
          <Stat label="Limite total" value={m(card.limit)} />
          <Stat label="Crédito utilizado" value={m(v.debt)} note="Inclui prestações futuras ainda não pagas" />
          <Stat label="Crédito disponível" value={m(v.available)} />
          <Stat label="Fatura atual" value={m(v.current?.total ?? 0)} note={v.current ? `Fecha ${formatDate(v.current.closingDate)}` : undefined} />
        </div>
        <div className="mt-4"><UtilizationBar ratio={v.utilization} /></div>
        <p className="mt-1 text-xs text-muted-foreground">{Math.round(v.utilization * 100)}% do limite utilizado</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Stat
            label="Próximo pagamento"
            value={v.nextDue ? m(v.nextDue.remaining) : "—"}
            note={v.nextDue ? `Vence ${formatDate(v.nextDue.dueDate)}` : "Sem faturas por pagar"}
          />
          <Stat label="Prestações em faturas futuras" value={m(futureInstallments)} />
        </div>
      </Panel>

      <Panel title="Faturas" description="Cada fatura gera uma única obrigação de pagamento no Planeamento, no mês de vencimento.">
        {statements.length === 0 ? (
          <EmptyState>Ainda não há compras neste cartão.</EmptyState>
        ) : (
          <ul className="divide-y divide-border/60">
            {statements.map((st) => (
              <li key={st.id} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenSt(openSt === st.id ? null : st.id)}>
                    <p className="text-sm font-medium">Fatura {formatMonth(st.month)}</p>
                    <p className="text-xs text-muted-foreground">
                      Fecha {formatDate(st.closingDate)} · vence {formatDate(st.dueDate)} · {STATEMENT_STATUS_LABELS[st.status]}
                    </p>
                  </button>
                  <div className="text-right text-sm tabular-nums">
                    <p className="font-semibold">{m(st.total)}</p>
                    <p className="text-xs text-muted-foreground">pago {m(st.paid)} · falta {m(st.remaining)}</p>
                  </div>
                  {st.remaining > 0 ? (
                    <button type="button" className={payBtn} onClick={() => setPay({ st })}>Marcar como pago</button>
                  ) : null}
                </div>
                {openSt === st.id ? (
                  <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3 text-sm">
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Compras e prestações</p>
                      <ul className="space-y-1">
                        {st.items.map((it) => (
                          <li key={`${it.purchaseId}-${it.index}`} className="flex flex-wrap items-center gap-2">
                            <span className="flex-1">
                              {it.purchase.description}
                              {it.count > 1 ? ` (${it.index}/${it.count})` : ""}{" "}
                              <span className="text-xs text-muted-foreground">· {formatDate(it.purchase.date)} · {catName(it.purchase.categoryId)}</span>
                            </span>
                            <span className="tabular-nums">{m(it.amount)}</span>
                            <button type="button" className="text-xs underline" onClick={() => { setEditingPurchase(it.purchase); setPurchaseOpen(true); }}>Editar</button>
                            <button
                              type="button"
                              className="text-xs text-destructive underline"
                              onClick={() => {
                                const r = removeCardPurchase(it.purchase.id, false);
                                if (r.needsConfirm) setDelPurchase({ p: it.purchase, paid: true });
                                else if (r.error) toast.error(r.error);
                                else toast.success("Compra eliminada.");
                              }}
                            >
                              Eliminar
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pagamentos</p>
                      {st.payments.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Sem pagamentos.</p>
                      ) : (
                        <ul className="space-y-1">
                          {st.payments.map((p) => (
                            <li key={p.id} className="flex flex-wrap items-center gap-2">
                              <span className="flex-1">
                                {formatDate(p.date)} · {data.accounts.find((a) => a.id === p.accountId)?.name ?? "—"}
                                {p.notes ? <span className="text-xs text-muted-foreground"> · {p.notes}</span> : null}
                              </span>
                              <span className="tabular-nums">{m(p.amount)}</span>
                              <button type="button" className="text-xs underline" onClick={() => setPay({ st, payment: p })}>Editar</button>
                              <button type="button" className="text-xs text-destructive underline" onClick={() => setDelPayment(p)}>Eliminar</button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <button type="button" className="text-xs text-destructive underline" onClick={() => setDelCard(true)}>
        Eliminar / desativar cartão
      </button>

      <CardDialog open={editCard} onOpenChange={setEditCard} card={card} />
      <PurchaseDialog open={purchaseOpen} onOpenChange={setPurchaseOpen} card={card} purchase={editingPurchase} />
      {pay ? (
        <StatementPaymentDialog
          open
          onOpenChange={(o) => !o && setPay(null)}
          card={card}
          statementId={pay.st.id}
          remaining={pay.st.remaining}
          payment={pay.payment}
        />
      ) : null}
      <ConfirmDelete
        open={!!delPurchase}
        onOpenChange={(o) => !o && setDelPurchase(null)}
        title="Eliminar compra?"
        description="Esta compra pertence a faturas que já têm pagamentos. Os pagamentos não serão alterados; o total das faturas será recalculado."
        onConfirm={() => {
          if (!delPurchase) return;
          const r = removeCardPurchase(delPurchase.p.id, true);
          if (r.error) toast.error(r.error);
          else toast.success("Compra eliminada.");
          setDelPurchase(null);
        }}
      />
      <ConfirmDelete
        open={!!delPayment}
        onOpenChange={(o) => !o && setDelPayment(null)}
        title="Eliminar pagamento?"
        description="O valor volta à conta de pagamento e a fatura volta a ficar em dívida."
        onConfirm={() => {
          if (delPayment) removeCardPayment(delPayment.id);
          setDelPayment(null);
          toast.success("Pagamento eliminado.");
        }}
      />
      <ConfirmDelete
        open={delCard}
        onOpenChange={setDelCard}
        title="Eliminar cartão?"
        description="Se o cartão tiver histórico, fica apenas inativo e nada é apagado."
        onConfirm={() => {
          const r = removeCard(card.id);
          toast.success(r === "removed" ? "Cartão eliminado." : "Cartão desativado (histórico mantido).");
          setDelCard(false);
        }}
      />
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string | undefined }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-display text-lg font-semibold tabular-nums">{value}</p>
      {note ? <p className="text-[11px] text-muted-foreground">{note}</p> : null}
    </div>
  );
}
