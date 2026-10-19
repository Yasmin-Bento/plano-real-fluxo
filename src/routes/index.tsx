import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { AlertTriangle, ArrowRight, Banknote, Info, Landmark, PiggyBank, Wallet } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  accountsWithBalances,
  addMonths,
  consumptionByCategory,
  freeToSpendBreakdown,
  goalViews,
  isLiquid,
  monthCashView,
  monthFirstDay,
  monthFlow,
  monthOf,
  moneyNow,
  receivablesOverview,
  totalCardDebt,
  upcomingPayments,
  type UpcomingPayment,
} from "@/finance/engine";
import { currentMonthKey, formatDate, formatEUR, formatMonth } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { EmptyState, Money, MonthNav, Panel } from "@/components/finance/ui";
import { Modal } from "@/components/finance/dialogs";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Finanças" },
      {
        name: "description",
        content:
          "Centro de controlo financeiro: dinheiro agora, livre para gastar, próximos pagamentos, previsões, metas e onde mais gasta.",
      },
      { property: "og:title", content: "Dashboard — Finanças" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "Dinheiro agora, livre para gastar, pagamentos, metas e consumo por categoria.",
      },
    ],
  }),
  component: Dashboard,
});

const CHART_COLORS = [
  "var(--chart-4)",
  "var(--chart-3)",
  "var(--chart-2)",
  "var(--chart-1)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
];

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function Dashboard() {
  const { data, ready, today } = useFinance();
  const [month, setMonth] = useState(currentMonthKey());
  const [showCalc, setShowCalc] = useState(false);

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const hasAccounts = data.accounts.some((a) => !a.archived);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">Hoje, {formatDate(today)}</p>
        </div>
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

      <div className="grid gap-5 lg:grid-cols-2">
        <MoneyNowCard />
        <FreeCard month={month} onShowCalc={() => setShowCalc(true)} />
        <UpcomingCard month={month} />
        <ForecastCard month={month} />
        <GoalsCard />
        <RealBalanceCard month={month} />
        <ReceivablesCard />
      </div>

      <SpendingCard />

      <Modal open={showCalc} onOpenChange={setShowCalc} title="Como é calculado o Livre para gastar">
        <FreeCalc month={month} />
      </Modal>
    </div>
  );
}

/* ---------------------------------------------------- shared bits ------- */

function CardTitle({
  children,
  to,
  hint,
}: {
  children: string;
  to?: "/planeamento" | "/metas" | "/movimentacoes" | undefined;
  hint?: string | undefined;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <div>
        {to ? (
          <Link
            to={to}
            className="group inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground"
          >
            {children}
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </Link>
        ) : (
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {children}
          </h2>
        )}
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color?: string | undefined }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${pct}%`, background: color ?? "var(--primary)" }}
      />
    </div>
  );
}

const cardBox = "rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]";

/* ---------------------------------------------- Seu dinheiro agora ----- */

function MoneyNowCard() {
  const { data } = useFinance();
  const now = moneyNow(data);
  const fts = freeToSpendBreakdown(data, useFinance().today);
  const accounts = accountsWithBalances(data)
    .filter((a) => isLiquid(a))
    .sort((a, b) => b.balance - a.balance);
  const restricted = accountsWithBalances(data).filter((a) => !isLiquid(a));
  const maxBal = Math.max(0, ...accounts.map((a) => a.balance));
  const unrestricted = Math.max(0, now.total - fts.jarReserved);

  const icon = (t: string) =>
    t === "cash" ? Banknote : t === "pocket" ? PiggyBank : t === "bank" ? Landmark : Wallet;

  return (
    <section className={cn(cardBox, "lg:min-h-[22rem]")}>
      <CardTitle>Seu dinheiro agora</CardTitle>
      <p className="font-display text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
        {formatEUR(now.total)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">Total que possui nas suas contas acessíveis.</p>

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-muted/60 px-3 py-2">
          <p className="text-xs text-muted-foreground">Não reservado</p>
          <p className="font-display font-semibold tabular-nums">{formatEUR(unrestricted)}</p>
        </div>
        <div className="rounded-xl bg-muted/60 px-3 py-2">
          <p className="text-xs text-muted-foreground">Reservado em metas</p>
          <p className="font-display font-semibold tabular-nums">{formatEUR(fts.jarReserved)}</p>
        </div>
      </div>
      {fts.jarReserved > 0.005 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          O reservado está dentro das contas abaixo — não é dinheiro adicional.
        </p>
      ) : null}

      {accounts.length > 0 ? (
        <ul className="mt-4 space-y-2.5">
          {accounts.map((a) => {
            const Icon = icon(a.type);
            const share = now.total > 0 ? Math.round((Math.max(0, a.balance) / now.total) * 100) : 0;
            return (
              <li key={a.id}>
                <Link
                  to="/movimentacoes"
                  search={{ accountId: a.id }}
                  className="block rounded-lg px-1 py-1 transition-colors hover:bg-accent/60"
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{a.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatEUR(a.balance)}{" "}
                      <span className="text-xs text-muted-foreground">{share}%</span>
                    </span>
                  </div>
                  <div className="mt-1">
                    <Bar value={Math.max(0, a.balance)} max={maxBal} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      {restricted.length > 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Saldo restrito (não incluído): {formatEUR(now.restricted)}
        </p>
      ) : null}
    </section>
  );
}

/* ---------------------------------------------- Livre para gastar ------ */

function FreeCard({ onShowCalc, month }: { onShowCalc: () => void; month: string }) {
  const { data, today } = useFinance();
  const f = freeToSpendBreakdown(data, today, month);
  return (
    <section className={cn(cardBox, "border-primary/30 bg-accent/40 lg:min-h-[22rem]")}>
      <CardTitle hint={`Até ${formatDate(addDays(f.horizon, -1))}`}>Livre para gastar</CardTitle>
      <p
        className={cn(
          "font-display text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl",
          f.shortfall && "text-[var(--color-loss)]",
        )}
      >
        {formatEUR(f.availableNow)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">Disponível após compromissos e reservas.</p>

      <div className="mt-5">
        <div className="mb-1 flex justify-between text-xs text-muted-foreground">
          <span>Do dinheiro não reservado</span>
          <span className="tabular-nums">{f.sharePercent}%</span>
        </div>
        <Bar value={Math.max(0, f.availableNow)} max={Math.max(0, f.accessible - f.jarReserved)} />
        <p className="mt-1 text-xs text-muted-foreground">
          Percentagem = livre para gastar ÷ (dinheiro agora − reservado em metas).
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-card px-3 py-2">
          <p className="text-xs text-muted-foreground">Disponível agora</p>
          <Money value={f.availableNow} tone="neutral" className="font-semibold" />
        </div>
        <div className="rounded-xl bg-card px-3 py-2">
          <p className="text-xs text-muted-foreground">Disponível previsto</p>
          <Money value={f.availableForecast} tone="neutral" className="font-semibold" />
          <p className="text-[11px] text-muted-foreground">com receitas esperadas</p>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">Reservas planeadas neste mês: {formatEUR(f.plannedReservations)} · Reserva prevista no fecho: {formatEUR(f.projectedReserved)}</p>

      {f.shortfall ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--color-loss)]/30 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-loss)]" />
          Os compromissos até ao fim do mês ultrapassam o dinheiro disponível.
        </p>
      ) : null}

      <button
        type="button"
        onClick={onShowCalc}
        className="mt-4 text-sm font-medium text-primary underline"
      >
        Ver cálculo
      </button>
    </section>
  );
}

function FreeCalc({ month }: { month: string }) {
  const { data, today } = useFinance();
  const f = freeToSpendBreakdown(data, today, month);
  const row = (label: string, value: number, hint?: string, strong?: boolean) => (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-2",
        strong && "border-t border-border pt-3 font-semibold",
      )}
    >
      <span className="text-sm">
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      <Money value={value} tone="neutral" />
    </div>
  );
  return (
    <div className="divide-y divide-border/60">
      {row("Dinheiro agora", f.accessible, "Contas acessíveis (sem saldo restrito)")}
      {row("− Reservado em metas", -f.jarReserved, "Jarros virtuais — o dinheiro continua nas contas")}
      {row("= Saldo não reservado", f.accessible - f.jarReserved, undefined, true)}
      {row("− Compromissos planeados pendentes", -f.planObligations)}
      {row("− Faturas de cartão por pagar", -f.cardObligations, "Cada fatura conta uma única vez")}
      {row(
        "− Assinaturas previstas (fora do cartão)",
        -f.subscriptionObligations,
        "As de cartão de crédito entram na fatura, não aqui",
      )}
      {row("− Reservas para metas deste mês", -f.plannedReservations)}
      {row("+ Pagamentos cobertos por metas", f.coveredPayments, "Parte já incluída nas reservas; não é descontada duas vezes")}
      {row("− Almofada de segurança", -f.buffer, "Valor reservado no plano do mês")}
      {row("= Disponível agora", f.availableNow, undefined, true)}
      {row("+ Receitas esperadas no mês", f.expectedIncome, "Ainda não recebidas — não são dinheiro atual")}
      {row("= Disponível previsto", f.availableForecast, undefined, true)}
      <p className="pt-3 text-xs text-muted-foreground">
        Período: até {formatDate(addDays(f.horizon, -1))}. Nenhum registo é alterado por este cálculo.
      </p>
    </div>
  );
}

/* ---------------------------------------------- Próximos pagamentos ---- */

const STATUS_LABEL: Record<UpcomingPayment["status"], string> = {
  atraso: "Em atraso",
  hoje: "Hoje",
  semana: "Próximos 7 dias",
  futuro: "Mais tarde",
};

function UpcomingCard({ month }: { month: string }) {
  const { data, today } = useFinance();
  // Obrigações com vencimento no mês selecionado + em atraso de meses
  // anteriores (só quando se vê o mês atual ou um mês futuro). O estado
  // "em atraso" é sempre calculado contra a data real de hoje.
  const monthEnd = addDays(monthFirstDay(addMonths(month, 1)), -1);
  const currentMonth = currentMonthKey();
  // Assinaturas em atraso: gerar ocorrências desde o mês anterior ao atual.
  const subsFrom = monthFirstDay(addMonths(currentMonth, -1));
  const items = upcomingPayments(data, today, monthEnd, subsFrom)
    .filter(
      (i) =>
        monthOf(i.date) === month ||
        (month >= currentMonth && i.date < today && monthOf(i.date) < month),
    )
    .slice(0, 7);
  const accName = (id?: string) => data.accounts.find((a) => a.id === id)?.name;
  const dot = (s: UpcomingPayment["status"]) =>
    s === "atraso"
      ? "bg-[var(--color-loss)]"
      : s === "hoje"
        ? "bg-[var(--chart-3)]"
        : s === "semana"
          ? "bg-primary"
          : "bg-muted-foreground/40";

  return (
    <section className={cardBox}>
      <CardTitle to="/planeamento" hint="Pagamentos pendentes do mês e em atraso">
        Próximos pagamentos
      </CardTitle>
      {items.length === 0 ? (
        <EmptyState>Sem pagamentos previstos.</EmptyState>
      ) : (
        <ul className="divide-y divide-border/60">
          {items.map((i) => (
            <li key={i.key}>
              <UpcomingLink item={i}>
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", dot(i.status))} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{i.description}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(i.date)} · {STATUS_LABEL[i.status]}
                    {i.viaCard ? " · no cartão" : accName(i.accountId) ? ` · ${accName(i.accountId)}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm tabular-nums">
                  {i.amount > 0 ? formatEUR(i.amount) : "—"}
                </span>
              </UpcomingLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UpcomingLink({ item, children }: { item: UpcomingPayment; children: React.ReactNode }) {
  const cls = "flex items-start gap-3 rounded-lg px-1 py-2 transition-colors hover:bg-accent/60";
  if (item.kind === "card" && item.cardId)
    return (
      <Link to="/cartoes/$cardId" params={{ cardId: item.cardId }} className={cls}>
        {children}
      </Link>
    );
  if (item.kind === "subscription")
    return (
      <Link to="/assinaturas" className={cls}>
        {children}
      </Link>
    );
  return (
    <Link to="/planeamento" className={cls}>
      {children}
    </Link>
  );
}

/* ---------------------------------------------------- Previsões -------- */

function DetailButton({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        title={label}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Info className="h-4 w-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-1.5 text-sm">
        {children}
      </PopoverContent>
    </Popover>
  );
}

function DetailRow({ label, value, strong, signed }: { label: string; value: number; strong?: boolean; signed?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", strong && "border-t border-border pt-1.5 font-semibold")}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="font-display tabular-nums">{formatEUR(value, signed ? { signed: true } : undefined)}</span>
    </div>
  );
}

function ForecastCard({ month }: { month: string }) {
  const { data, today } = useFinance();
  // Mesma fonte que o Balanço real: monthCashView.
  const v = monthCashView(data, month, today);
  const isPast = month < currentMonthKey();
  const isFuture = month > currentMonthKey();
  const current = isFuture ? v.remaining : v.accountsTotal;
  const max = Math.max(current + v.futureIn, v.projectedEnd, 1);
  const pctOf = (n: number) => `${Math.max(0, Math.min(100, (n / max) * 100))}%`;
  const keep = Math.max(0, Math.min(current, v.projectedEnd));

  return (
    <section className={cardBox}>
      <div className="flex items-start justify-between gap-2">
        <CardTitle to="/planeamento" hint={formatMonth(month)}>
          Previsões
        </CardTitle>
        <DetailButton label="Ver cálculo da previsão">
          <DetailRow label={isFuture ? "Saldo inicial previsto + movimentos realizados" : "Saldo atual (contas acessíveis)"} value={current} />
          <DetailRow label="Entradas futuras esperadas" value={v.futureIn} />
          <DetailRow label="Saídas futuras previstas" value={-v.futureOut} />
          <DetailRow label="Saldo previsto no fim do mês" value={v.projectedEnd} strong />
          <p className="pt-1 text-xs text-muted-foreground">
            Movimentos já confirmados estão no saldo atual e não são descontados outra vez. Saídas
            futuras = plano, faturas e assinaturas ainda por pagar. Transferências internas e jarros
            não contam.
          </p>
          <Link to="/planeamento" className="text-xs font-medium text-primary underline">
            Ver no Planeamento
          </Link>
        </DetailButton>
      </div>

      <p className="text-xs text-muted-foreground">
        {isPast ? "Saldo no fim do mês" : "Saldo previsto no fim do mês"}
      </p>
      <Money value={v.projectedEnd} className="text-2xl font-semibold" />

      <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label="Efeito dos compromissos futuros no saldo atual">
        <div style={{ width: pctOf(keep), background: "var(--chart-1)" }} />
        <div style={{ width: pctOf(Math.max(0, current - keep)), background: "var(--chart-2)" }} />
        <div style={{ width: pctOf(Math.max(0, v.projectedEnd - current)), background: "var(--chart-1)", opacity: 0.4 }} />
      </div>

      <div className="mt-3 space-y-1 text-sm">
        <DetailRow label={isFuture ? "Saldo base previsto" : "Saldo atual"} value={current} />
        <DetailRow label="Entradas futuras" value={v.futureIn} signed />
        <DetailRow label="Saídas futuras" value={-v.futureOut} signed />
      </div>
    </section>
  );
}

/* --------------------------------------------------- Balanço real ------ */

function RealBalanceCard({ month }: { month: string }) {
  const { data, today } = useFinance();
  const v = monthCashView(data, month, today);
  const flow = monthFlow(data, month);
  const isFutureOrCurrent = month >= currentMonthKey();
  const den = v.available;
  const used = Math.max(0, v.cashOut);
  const left = v.remaining;
  const usedPct = den > 0.005 ? Math.min(100, Math.round((used / den) * 100)) : 0;
  const leftPct = den > 0.005 ? Math.max(0, 100 - usedPct) : 0;
  const cardDebt = totalCardDebt(data);

  return (
    <section className={cardBox}>
      <div className="flex items-start justify-between gap-2">
        <CardTitle hint={formatMonth(month)}>Balanço real</CardTitle>
        <DetailButton label="Ver cálculo do balanço">
          <DetailRow label="Saldo trazido do mês anterior" value={v.carriedIn} />
          <DetailRow label="Receitas reais do mês" value={v.income} />
          <DetailRow label="Devoluções recebidas" value={v.repaymentsIn} />
          <DetailRow label="Total disponível no mês" value={v.available} strong />
          <DetailRow label="Despesas pagas" value={-v.expenses} />
          <DetailRow label="Empréstimos concedidos" value={-v.loansOut} />
          {v.cardPaid > 0.005 ? <DetailRow label="Faturas de cartão pagas" value={-v.cardPaid} /> : null}
          <DetailRow label="Saldo restante" value={v.remaining} strong />
          {isFutureOrCurrent ? (
            <>
              <DetailRow label="Entradas futuras esperadas" value={v.futureIn} />
              <DetailRow label="Saídas futuras previstas" value={-v.futureOut} />
            </>
          ) : null}
          <DetailRow label="Saldo previsto no fim do mês" value={v.projectedEnd} strong />
          <p className="pt-1 text-xs text-muted-foreground">
            Resultado operacional (receitas − despesas): {formatEUR(v.operatingResult, { signed: true })}.
            Transferências internas não contam; jarros fazem parte do saldo.
            {flow.cardSpending > 0.005
              ? ` Compras no cartão este mês: ${formatEUR(flow.cardSpending)} (ainda não saíram da conta).`
              : ""}
            {cardDebt > 0.005 ? ` Dívida de cartões em aberto: ${formatEUR(cardDebt)}.` : ""}
          </p>
        </DetailButton>
      </div>

      <p className="text-xs text-muted-foreground">Saldo restante</p>
      <Money value={left} className="text-2xl font-semibold" />

      <div
        className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${usedPct}% utilizado, ${leftPct}% restante`}
      >
        <div style={{ width: `${usedPct}%`, background: "var(--chart-2)" }} />
        <div style={{ width: `${leftPct}%`, background: "var(--chart-1)" }} />
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{usedPct}% utilizado</span>
        <span>{leftPct}% restante</span>
      </div>

      <div className="mt-4 flex items-baseline justify-between border-t border-border pt-3">
        <span className="text-sm text-muted-foreground">
          {isFutureOrCurrent ? "Saldo previsto no fim do mês" : "Saldo no fim do mês"}
        </span>
        <Money value={v.projectedEnd} tone="neutral" className="text-lg font-semibold" />
      </div>

      {Math.abs(v.difference) > 0.005 ? (
        <p className="mt-3 text-xs text-[var(--color-loss)]">
          Diferença de {formatEUR(v.difference, { signed: true })} face ao saldo das contas (
          {formatEUR(v.accountsTotal)}). Nenhum saldo foi alterado.
        </p>
      ) : null}
    </section>
  );
}


function round(n: number) {
  return Math.round(n * 100) / 100;
}

/* ---------------------------------------------------------- Metas ------ */

function GoalsCard() {
  const { data, today } = useFinance();
  const goals = goalViews(data, today)
    .filter((g) => g.status === "active")
    .sort(
      (a, b) =>
        a.priority - b.priority || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"),
    )
    .slice(0, 4);
  return (
    <section className={cardBox}>
      <CardTitle to="/metas" hint="Reservas dentro das suas contas">
        Metas
      </CardTitle>
      {goals.length === 0 ? (
        <EmptyState>Sem metas ativas.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {goals.map((g) => (
            <li key={g.id}>
              <Link to="/metas" hash={`meta-${g.id}`} className="block rounded-lg px-1 py-1 hover:bg-accent/60">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{g.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{g.progress}%</span>
                </div>
                <div className="my-1">
                  <Bar value={g.saved} max={g.targetAmount} color="var(--chart-1)" />
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    {formatEUR(g.saved)} de {formatEUR(g.targetAmount)}
                  </span>
                  <span>{g.deadline ? `até ${formatDate(g.deadline)}` : "sem prazo"}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------------------------------------------------- Balanço real ----- */


/* ------------------------------------------------------- A Receber ----- */

function ReceivablesCard() {
  const { data, today } = useFinance();
  const r = receivablesOverview(data, today);
  return (
    <section className={cardBox}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <Link
          to="/a-receber"
          className="group inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground"
        >
          A Receber
          <ArrowRight className="h-3 w-3 opacity-60 transition-opacity group-hover:opacity-100" />
        </Link>
      </div>
      <Link to="/a-receber" className="block rounded-xl bg-muted/60 px-3 py-2 hover:bg-muted">
        <p className="text-xs text-muted-foreground">Total em aberto</p>
        <Money value={r.outstanding} tone="neutral" className="text-2xl font-semibold" />
        <p className="text-[11px] text-muted-foreground">
          {r.pendingCount} {r.pendingCount === 1 ? "empréstimo pendente" : "empréstimos pendentes"}
        </p>
      </Link>
      <div className="mt-4 space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Dinheiro agora</span>
          <span className="font-display tabular-nums">{formatEUR(r.cashNow)}</span>
        </div>
        <div className="flex justify-between border-t border-border pt-2 font-semibold">
          <span>Se recebesse tudo hoje</span>
          <span className="font-display tabular-nums">{formatEUR(r.ifAllReceived)}</span>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Hipotético: o valor a receber só entra no seu dinheiro quando a devolução é registada.
        </p>
      </div>
      {r.topPeople.length > 0 ? (
        <ul className="mt-4 divide-y divide-border">
          {r.topPeople.map((p) => (
            <li key={p.id}>
              <Link
                to="/a-receber/$personId"
                params={{ personId: p.id }}
                className="flex justify-between py-2 text-sm hover:text-primary"
              >
                <span className="truncate">{p.name}</span>
                <span className="font-display tabular-nums">{formatEUR(p.outstanding)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/* --------------------------------------------- Onde você mais gasta ---- */

type Preset = "this" | "prev" | "last3" | "custom";
const PRESETS: Record<Preset, string> = {
  this: "Este mês",
  prev: "Mês anterior",
  last3: "Últimos 3 meses",
  custom: "Período personalizado",
};

function SpendingCard() {
  const { data, today } = useFinance();
  const [preset, setPreset] = useState<Preset>("this");
  const [cFrom, setCFrom] = useState("");
  const [cTo, setCTo] = useState("");
  const m = today.slice(0, 7);

  let from: string;
  let toExclusive: string;
  if (preset === "this") {
    from = monthFirstDay(m);
    toExclusive = monthFirstDay(addMonths(m, 1));
  } else if (preset === "prev") {
    from = monthFirstDay(addMonths(m, -1));
    toExclusive = monthFirstDay(m);
  } else if (preset === "last3") {
    from = monthFirstDay(addMonths(m, -2));
    toExclusive = monthFirstDay(addMonths(m, 1));
  } else {
    from = cFrom || "0000-01-01";
    toExclusive = cTo ? addDays(cTo, 1) : "9999-12-31";
  }
  const toInclusive = addDays(toExclusive, -1);
  const { total, slices } = consumptionByCategory(data, from, toExclusive);
  const chartData = slices.map((s, i) => ({ ...s, fill: CHART_COLORS[i % CHART_COLORS.length] }));
  const linkSearch = (categoryId?: string) => ({
    from: from === "0000-01-01" ? undefined : from,
    to: toExclusive === "9999-12-31" ? undefined : toInclusive,
    categoryId,
    cards: true,
  });

  return (
    <section className={cardBox}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Onde você mais gasta
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Despesas + compras no cartão (na data da compra). Sem transferências, empréstimos, jarros nem
            pagamentos de faturas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PRESETS) as Preset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={
                preset === p
                  ? "rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                  : "rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
              }
            >
              {PRESETS[p]}
            </button>
          ))}
        </div>
      </div>
      {preset === "custom" ? (
        <div className="mb-4 flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-2">
            De
            <input type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-2" />
          </label>
          <label className="flex items-center gap-2">
            Até
            <input type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-2" />
          </label>
        </div>
      ) : null}

      {total <= 0.005 ? (
        <EmptyState>Sem despesas neste período.</EmptyState>
      ) : (
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,16rem)_1fr]">
          <div className="relative mx-auto aspect-square w-full max-w-[16rem]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="total"
                  nameKey="name"
                  innerRadius="62%"
                  outerRadius="95%"
                  paddingAngle={1.5}
                  stroke="none"
                  className="cursor-pointer"
                  onClick={(d: { categoryId?: string }) => {
                    const el = document.getElementById(`cat-${d.categoryId ?? "none"}`);
                    el?.click();
                  }}
                >
                  {chartData.map((s) => (
                    <Cell key={s.categoryId ?? "none"} fill={s.fill} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    const p = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                    if (!active || !p) return null;
                    return (
                      <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow">
                        <p className="font-medium">{p.name}</p>
                        <p className="tabular-nums">
                          {formatEUR(p.total)} · {p.share.toFixed(1)}%
                        </p>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="font-display text-lg font-semibold tabular-nums">{formatEUR(total)}</span>
            </div>
          </div>
          <ul className="space-y-2">
            {chartData.map((s) => (
              <li key={s.categoryId ?? "none"}>
                <Link
                  id={`cat-${s.categoryId ?? "none"}`}
                  to="/movimentacoes"
                  search={linkSearch(s.categoryId)}
                  className="block rounded-lg px-1 py-1 hover:bg-accent/60"
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.fill }} />
                      <span className="truncate">{s.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatEUR(s.total)}{" "}
                      <span className="text-xs text-muted-foreground">{s.share.toFixed(1)}%</span>
                    </span>
                  </div>
                  <div className="mt-1">
                    <Bar value={s.total} max={total} color={s.fill} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
