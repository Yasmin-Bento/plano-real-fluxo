import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  cardViews,
  goalViews,
  subscriptionOccurrences,
  totalCardDebt,
  totalJarReserved,
  financialPosition,
  monthFlow,
  moneyNow,
  planSummary,
  planVsActual,
  totalReceivable,
} from "@/finance/engine";
import { currentMonthKey, formatDate, formatEUR, formatMoney, formatMonth } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { EmptyState, Money, MonthNav, Panel, StatRow } from "@/components/finance/ui";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Finanças" },
      {
        name: "description",
        content:
          "Veja quanto dinheiro tem acessível agora, o que aconteceu este mês e quanto está livre para gastar.",
      },
      { property: "og:title", content: "Dashboard — Finanças" },
      {
        property: "og:description",
        content: "Dinheiro agora, fluxo do mês, plano e valores a receber.",
      },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { data, ready, today } = useFinance();
  const [month, setMonth] = useState(currentMonthKey());

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const now = moneyNow(data);
  const flow = monthFlow(data, month);
  const plan = planSummary(data, month, currentMonthKey());
  const comparison = planVsActual(data, month);
  const receber = totalReceivable(data, today);
  const position = financialPosition(data, today);
  const cards = cardViews(data, today).filter((c) => c.active || c.debt > 0);
  const cardDebt = totalCardDebt(data);
  const jarReserved = totalJarReserved(data);
  const goals = goalViews(data, today).filter((g) => g.status === "active");
  const nextMonthDay = (() => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() + 30);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();
  const upcomingSubs = subscriptionOccurrences(data, today, nextMonthDay).slice(0, 5);
  const upcoming = cards
    .flatMap((c) => c.statements.filter((s) => s.remaining > 0).map((s) => ({ ...s, cardName: c.name })))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 4);
  const hasAccounts = data.accounts.some((a) => !a.archived);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
          Dashboard
        </h1>
        <MonthNav month={month} onChange={setMonth} />
      </div>

      {!hasAccounts ? (
        <Panel>
          <EmptyState>
            Ainda não tem contas criadas. Comece em{" "}
            <Link to="/configuracoes" className="font-medium text-primary underline">
              Configurações
            </Link>{" "}
            para registar as suas contas e saldos reais.
          </EmptyState>
        </Panel>
      ) : null}

      {/* 1 — SEU DINHEIRO AGORA */}
      <Panel>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Seu dinheiro agora
        </p>
        <p className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          {formatEUR(now.total)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Dinheiro que consegue usar neste momento.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Breakdown label="Nas contas" value={now.inBanks} />
          <Breakdown label="Em cofrinhos" value={now.inPockets} />
          <Breakdown label="Dinheiro físico" value={now.inCash} />
        </div>
        {now.restricted > 0.005 ? (
          <p className="mt-4 rounded-xl border border-border bg-muted/60 px-4 py-3 text-sm">
            <span className="font-medium">Saldo restrito: {formatEUR(now.restricted)}</span>{" "}
            <span className="text-muted-foreground">
              — não está incluído acima porque só pode ser usado em categorias específicas.
            </span>
          </p>
        ) : null}
      </Panel>

      {/* 2 — O QUE ACONTECEU ESTE MÊS */}
      <Panel title={`O que aconteceu em ${formatMonth(month)}`}>
        <div className="divide-y divide-border/60">
          <StatRow label="Saldo inicial" value={flow.openingBalance} />
          <StatRow label="+ Entradas" value={flow.income} tone="positive" />
          <StatRow label="− Saídas" value={-flow.expenses} tone="negative" />
          {Math.abs(flow.loansNet) > 0.005 ? (
            <StatRow
              label="± Empréstimos e devoluções"
              value={flow.loansNet}
              tone="auto"
              hint="movimenta liquidez, não é consumo"
            />
          ) : null}
          {flow.cardPaid > 0.005 ? (
            <StatRow
              label="− Pagamento de faturas de cartão"
              value={-flow.cardPaid}
              tone="negative"
              hint="liquida dívida, não é novo consumo"
            />
          ) : null}
          {Math.abs(flow.other) > 0.005 ? (
            <StatRow label="± Outros ajustes" value={flow.other} tone="auto" />
          ) : null}
          <StatRow label="= Saldo atual" value={flow.closingBalance} strong />
        </div>
        <div className="mt-4 rounded-xl bg-muted/60 px-4 py-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Balanço do mês
            </span>
            <Money value={flow.balance} signed className="text-xl font-semibold" />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Entradas reais − saídas reais. Transferências internas e empréstimos não entram
            nesta conta.
          </p>
        </div>
      </Panel>

      {/* 3 — PREVISTO VS REAL */}
      <Panel title="Previsto vs real" description={formatMonth(month)}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
              <th className="pb-2 text-left font-medium"></th>
              <th className="pb-2 text-right font-medium">Previsto</th>
              <th className="pb-2 text-right font-medium">Real</th>
              <th className="pb-2 text-right font-medium">Diferença</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            <ComparisonRow
              label="Entradas"
              planned={comparison.plannedIncome}
              actual={comparison.actualIncome}
            />
            <ComparisonRow
              label="Saídas"
              planned={comparison.plannedExpenses}
              actual={comparison.actualExpenses}
            />
            <ComparisonRow
              label="Balanço"
              planned={comparison.plannedBalance}
              actual={comparison.actualBalance}
              strong
            />
          </tbody>
        </table>
      </Panel>

      {/* 4 — SEU PLANO */}
      <Panel
        title="Seu plano"
        description="Quanto deste dinheiro está protegido, comprometido e realmente disponível."
        action={
          <Link to="/planeamento" className="text-sm font-medium text-primary underline">
            Editar plano
          </Link>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <BigStat label="Reservado" value={plan.reserved} note="Continua a ser seu" />
          <BigStat
            label="Comprometido"
            value={plan.pendingCommitments}
            note="Compromissos planeados ainda não pagos"
          />
          <BigStat
            label="Livre para gastar"
            value={plan.freeToSpend}
            note="Dinheiro agora − reservado − comprometido − metas"
            highlight
          />
        </div>
      </Panel>

      {cards.length > 0 ? (
        <Panel
          title="Cartões de crédito"
          description="Compras no cartão são consumo na data da compra; o dinheiro só sai da conta ao pagar a fatura."
          action={<Link to="/cartoes" className="text-sm font-medium text-primary underline">Ver cartões</Link>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <BigStat label="Dívida de cartões" value={cardDebt} note="Compras confirmadas ainda não pagas (inclui prestações futuras)" />
            <BigStat label={`Compras no cartão em ${formatMonth(month)}`} value={flow.cardSpending} note="Consumo do mês — ainda não saiu da conta" />
          </div>
          {upcoming.length > 0 ? (
            <ul className="mt-3 divide-y divide-border/60 text-sm">
              {upcoming.map((s) => (
                <li key={s.id} className="flex justify-between py-2">
                  <span>Fatura {s.cardName} — {formatMonth(s.month)} <span className="text-xs text-muted-foreground">· vence {formatDate(s.dueDate)}</span></span>
                  <span className="tabular-nums">{formatEUR(s.remaining)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      ) : null}

      {/* 4b — METAS E ASSINATURAS */}
      {goals.length > 0 || upcomingSubs.length > 0 ? (
        <Panel
          title="Metas e assinaturas"
          description="Dinheiro reservado em jarros virtuais e cobranças de assinaturas previstas para os próximos 30 dias."
        >
          {goals.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <BigStat
                label="Reservado em metas"
                value={jarReserved}
                note="Continua nas suas contas, mas não conta como livre"
              />
              <div className="rounded-xl border border-border px-4 py-3">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Metas ativas
                </p>
                <ul className="mt-1 space-y-1 text-sm">
                  {goals.slice(0, 3).map((g) => (
                    <li key={g.id} className="flex justify-between gap-2">
                      <span className="truncate">{g.name}</span>
                      <span className="tabular-nums text-muted-foreground">{g.progress}%</span>
                    </li>
                  ))}
                </ul>
                <Link to="/metas" className="mt-2 inline-block text-sm font-medium text-primary underline">
                  Ver metas
                </Link>
              </div>
            </div>
          ) : null}
          {upcomingSubs.length > 0 ? (
            <ul className="mt-3 divide-y divide-border/60 text-sm">
              {upcomingSubs.map((o) => (
                <li key={o.key} className="flex justify-between gap-2 py-2">
                  <span>
                    {o.subscription.name}{" "}
                    <span className="text-xs text-muted-foreground">· {formatDate(o.date)}</span>
                  </span>
                  <span className="tabular-nums">
                    {o.estimatedMain !== null ? formatEUR(o.estimatedMain) : formatMoney(o.subscription.amount, o.subscription.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {upcomingSubs.length > 0 ? (
            <Link to="/assinaturas" className="mt-2 inline-block text-sm font-medium text-primary underline">
              Ver assinaturas
            </Link>
          ) : null}
        </Panel>
      ) : null}

      {/* 5 — A RECEBER */}
      <Panel title="A receber e posição financeira">
        <div className="grid gap-3 sm:grid-cols-2">
          <BigStat
            label="A receber"
            value={receber}
            note="Dinheiro seu que está com outras pessoas (não incluído em Dinheiro agora)"
          />
          <BigStat
            label="Posição financeira"
            value={position}
            note={cardDebt > 0.005 ? "Dinheiro agora + a receber − dívida de cartões" : "Dinheiro agora + a receber"}
            highlight
          />
        </div>
        <div className="mt-3">
          <Link to="/a-receber" className="text-sm font-medium text-primary underline">
            Ver empréstimos e devoluções
          </Link>
        </div>
      </Panel>
    </div>
  );
}

function Breakdown({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-lg font-semibold tabular-nums">
        {formatEUR(value)}
      </p>
    </div>
  );
}

function BigStat({
  label,
  value,
  note,
  highlight,
}: {
  label: string;
  value: number;
  note?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={
        highlight
          ? "rounded-xl border border-primary/30 bg-accent/60 px-4 py-3"
          : "rounded-xl border border-border px-4 py-3"
      }
    >
      <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
        {formatEUR(value)}
      </p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function ComparisonRow({
  label,
  planned,
  actual,
  strong,
}: {
  label: string;
  planned: number;
  actual: number;
  strong?: boolean;
}) {
  return (
    <tr className={strong ? "font-semibold" : undefined}>
      <td className="py-2 text-left text-muted-foreground">{label}</td>
      <td className="py-2 text-right tabular-nums">{formatEUR(planned)}</td>
      <td className="py-2 text-right tabular-nums">{formatEUR(actual)}</td>
      <td className="py-2 text-right">
        <Money value={actual - planned} signed />
      </td>
    </tr>
  );
}
