import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { cardViews } from "@/finance/engine";
import { formatDate, formatMoney } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { EmptyState, PageHeader, Panel } from "@/components/finance/ui";
import { primaryBtn } from "@/components/finance/dialogs";
import { CardDialog } from "@/components/finance/cards";

export const Route = createFileRoute("/cartoes/")({
  head: () => ({
    meta: [
      { title: "Cartões de Crédito — Finanças" },
      { name: "description", content: "Limites, faturas, prestações e pagamentos dos seus cartões de crédito." },
      { property: "og:title", content: "Cartões de Crédito — Finanças" },
      { property: "og:description", content: "Dívida, crédito disponível e faturas de cada cartão." },
    ],
  }),
  component: CardsPage,
});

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

function CardsPage() {
  const { data, ready, today } = useFinance();
  const [open, setOpen] = useState(false);
  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;
  const cards = cardViews(data, today);
  const active = cards.filter((c) => c.active);
  const inactive = cards.filter((c) => !c.active);

  return (
    <div className="space-y-5">
      <PageHeader title="Cartões de Crédito" subtitle="Compras contam como consumo na data da compra; o dinheiro só sai da conta quando paga a fatura.">
        <button type="button" className={primaryBtn} onClick={() => setOpen(true)}>+ Novo cartão</button>
      </PageHeader>

      {cards.length === 0 ? (
        <Panel><EmptyState>Ainda não tem cartões de crédito registados.</EmptyState></Panel>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {[...active, ...inactive].map((c) => (
          <Link
            key={c.id}
            to="/cartoes/$cardId"
            params={{ cardId: c.id }}
            className="block rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-soft)] transition-colors hover:bg-accent/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-base font-semibold">{c.name}</p>
                <p className="text-xs text-muted-foreground">
                  {c.institution ?? "—"} · {c.currency}{c.active ? "" : " · inativo"}
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-lg font-semibold tabular-nums">{formatMoney(c.debt, c.currency)}</p>
                <p className="text-[11px] text-muted-foreground">em dívida</p>
              </div>
            </div>
            <div className="mt-3"><UtilizationBar ratio={c.utilization} /></div>
            <div className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>Disponível {formatMoney(c.available, c.currency)}</span>
              <span>Limite {formatMoney(c.limit, c.currency)}</span>
            </div>
            {c.nextDue ? (
              <p className="mt-2 text-xs">
                Próximo pagamento: <strong>{formatMoney(c.nextDue.remaining, c.currency)}</strong> até {formatDate(c.nextDue.dueDate)}
              </p>
            ) : null}
          </Link>
        ))}
      </div>
      <CardDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
