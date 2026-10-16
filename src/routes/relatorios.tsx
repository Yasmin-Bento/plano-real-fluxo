import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import {
  RECEIVABLE_STATUS_LABELS,
  cardActivityTotals,
  filterCardActivity,
  filterLoans,
  filterMovements,
  loanTotals,
  movementTotals,
  personViews,
  receivableViews,
  spendingByCategory,
  type ReceivableStatus,
} from "@/finance/engine";
import { csvNumber, downloadCSV, exportPDF } from "@/finance/export";
import { formatDate, formatEUR, todayISO } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { MOVEMENT_TYPE_LABELS } from "@/finance/types";
import { EmptyState, Field, Money, PageHeader, Panel, fieldClass } from "@/components/finance/ui";
import { MovementFilterBar, describeFilter, useMovementFilter } from "@/components/finance/movement-filters";
import { ghostBtn, primaryBtn } from "@/components/finance/dialogs";

export const Route = createFileRoute("/relatorios")({
  head: () => ({
    meta: [
      { title: "Relatórios — Finanças" },
      { name: "description", content: "Relatórios de movimentações e de valores a receber, com exportação em PDF e CSV." },
      { property: "og:title", content: "Relatórios — Finanças" },
      { property: "og:description", content: "Relatórios filtráveis com exportação PDF e CSV." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Relatorios,
});

function Relatorios() {
  const { ready } = useFinance();
  const [tab, setTab] = useState<"mov" | "rec">("mov");
  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;
  return (
    <div className="space-y-5">
      <PageHeader title="Relatórios" subtitle="Filtre, consulte e exporte em PDF ou CSV." />
      <div className="flex w-fit rounded-full border border-border p-1 text-sm">
        {(
          [
            ["mov", "Movimentações"],
            ["rec", "A Receber"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={
              tab === k
                ? "rounded-full bg-primary px-4 py-1.5 font-medium text-primary-foreground"
                : "rounded-full px-4 py-1.5 text-muted-foreground hover:text-foreground"
            }
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "mov" ? <MovementsReport /> : <ReceivablesReport />}
    </div>
  );
}

/* ------------------------------------------------ movimentações ----------- */

function MovementsReport() {
  const { data } = useFinance();
  const { state, setState, filter, reset } = useMovementFilter();
  const [withCards, setWithCards] = useState(false);
  const movs = filterMovements(data, filter);
  const totals = movementTotals(movs);
  const byCat = spendingByCategory(data, movs);
  const hasCards = (data.creditCards ?? []).length > 0;
  const cardRows = withCards && hasCards ? filterCardActivity(data, filter) : [];
  const cardTotals = cardActivityTotals(cardRows);
  const cardByCat = (() => {
    const map = new Map<string, number>();
    for (const r of cardRows) {
      if (r.kind !== "purchase") continue;
      const k = r.categoryId ?? "";
      map.set(k, (map.get(k) ?? 0) + r.amount);
    }
    return [...map.entries()]
      .map(([k, total]) => ({
        key: k || "none",
        name: data.categories.find((c) => c.id === k)?.name ?? "Sem categoria",
        total,
      }))
      .sort((a, b) => b.total - a.total);
  })();
  const acc = (id?: string) => data.accounts.find((a) => a.id === id)?.name ?? "";
  const cat = (id?: string) => data.categories.find((c) => c.id === id)?.name ?? "";
  const accountCol = (m: (typeof movs)[number]) =>
    m.type === "transfer" ? `${acc(m.fromAccountId)} → ${acc(m.toAccountId)}` : acc(m.accountId);
  const filters = describeFilter(state, { category: cat(state.categoryId) || undefined, account: acc(state.accountId) || undefined });
  const stamp = todayISO();

  const toCSV = () =>
    downloadCSV(
      `movimentacoes-${stamp}.csv`,
      ["Data", "Tipo", "Descrição", "Categoria", "Conta", "Valor (€)", "Notas"],
      [
        ...movs.map((m) => [formatDate(m.date), MOVEMENT_TYPE_LABELS[m.type], m.description, cat(m.categoryId), accountCol(m), csvNumber(m.amount), m.notes ?? ""]),
        ...cardRows.map((r) => [
          formatDate(r.date),
          r.kind === "purchase" ? "Compra no cartão (consumo)" : "Pagamento de fatura (liquidação)",
          r.description,
          r.kind === "purchase" ? cat(r.categoryId) : "",
          r.cardName,
          csvNumber(r.amount),
          r.notes ?? "",
        ]),
      ],
    );
  const toPDF = () =>
    exportPDF({
      filename: `movimentacoes-${stamp}.pdf`,
      title: "Relatório de movimentações",
      filters,
      summary: [
        ["Número de movimentos", String(totals.count)],
        ["Entradas (receitas)", formatEUR(totals.income)],
        ["Saídas (despesas)", formatEUR(totals.expenses)],
        ["Resultado", formatEUR(totals.net)],
        ["Empréstimos concedidos (não são despesa)", formatEUR(totals.loansOut)],
        ["Devoluções recebidas (não são receita)", formatEUR(totals.repaymentsIn)],
        ["Transferências internas", formatEUR(totals.transfers)],
        ...(withCards
          ? ([
              ["Compras no cartão (consumo na data da compra)", formatEUR(cardTotals.spending)],
              ["Pagamentos de faturas (liquidação de dívida)", formatEUR(cardTotals.paid)],
            ] as [string, string][])
          : []),
      ],
      tables: [
        { title: "Despesas por categoria", head: ["Categoria", "Total"], body: byCat.map((c) => [c.name, formatEUR(c.total)]), right: [1] },
        ...(withCards && cardByCat.length > 0
          ? [{ title: "Compras no cartão por categoria", head: ["Categoria", "Total"], body: cardByCat.map((c) => [c.name, formatEUR(c.total)]), right: [1] }]
          : []),
        {
          title: "Movimentos",
          head: ["Data", "Tipo", "Descrição", "Categoria", "Conta", "Valor"],
          body: [
            ...movs.map((m) => [formatDate(m.date), MOVEMENT_TYPE_LABELS[m.type], m.description, cat(m.categoryId), accountCol(m), formatEUR(m.amount)]),
            ...cardRows.map((r) => [
              formatDate(r.date),
              r.kind === "purchase" ? "Compra no cartão" : "Pagamento de fatura",
              r.description,
              r.kind === "purchase" ? cat(r.categoryId) : "",
              r.cardName,
              formatEUR(r.amount),
            ]),
          ],
          right: [5],
        },
      ],
    }).catch(() => toast.error("Não foi possível gerar o PDF."));

  return (
    <>
      <Panel title="Filtros">
        <MovementFilterBar state={state} setState={setState} reset={reset} />
        {hasCards ? (
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={withCards} onChange={(e) => setWithCards(e.target.checked)} />
            Incluir atividade de cartões de crédito (compras e pagamentos de faturas)
          </label>
        ) : null}
      </Panel>
      <Panel
        title="Resumo"
        action={<ExportButtons onPDF={toPDF} onCSV={toCSV} />}
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Movimentos" text={String(totals.count)} />
          <Stat label="Entradas" value={totals.income} tone="positive" />
          <Stat label="Saídas" value={totals.expenses} tone="negative" />
          <Stat label="Resultado" value={totals.net} tone="auto" />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Empréstimos ({formatEUR(totals.loansOut)}), devoluções ({formatEUR(totals.repaymentsIn)}) e
          transferências internas ({formatEUR(totals.transfers)}) não contam como entradas nem saídas.
        </p>
        {withCards && cardTotals.count > 0 ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Stat label="Compras no cartão (consumo)" value={cardTotals.spending} tone="negative" />
            <Stat label="Pagamentos de faturas (liquidação)" value={cardTotals.paid} tone="neutral" />
          </div>
        ) : null}
      </Panel>
      <Panel title="Despesas por categoria">
        {byCat.length === 0 ? (
          <EmptyState>Sem despesas nos filtros escolhidos.</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {byCat.map((c) => (
                <tr key={c.categoryId ?? "none"} className="border-b border-border/60 last:border-0">
                  <td className="py-2">{c.name}</td>
                  <td className="py-2 text-right tabular-nums">{formatEUR(c.total)}</td>
                  <td className="w-16 py-2 text-right text-xs text-muted-foreground">
                    {totals.expenses > 0 ? `${Math.round((c.total / totals.expenses) * 100)}%` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {withCards && cardByCat.length > 0 ? (
        <Panel title="Compras no cartão por categoria">
          <table className="w-full text-sm">
            <tbody>
              {cardByCat.map((c) => (
                <tr key={c.key} className="border-b border-border/60 last:border-0">
                  <td className="py-2">{c.name}</td>
                  <td className="py-2 text-right tabular-nums">{formatEUR(c.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
      <Panel title="Movimentos">
        {movs.length === 0 && cardRows.length === 0 ? (
          <EmptyState>Nenhum movimento corresponde.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 font-medium">Data</th>
                  <th className="py-2 font-medium">Tipo</th>
                  <th className="py-2 font-medium">Descrição</th>
                  <th className="py-2 font-medium">Categoria</th>
                  <th className="py-2 font-medium">Conta</th>
                  <th className="py-2 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody>
                {movs.map((m) => (
                  <tr key={m.id} className="border-t border-border/60">
                    <td className="py-2 whitespace-nowrap">{formatDate(m.date)}</td>
                    <td className="py-2">{MOVEMENT_TYPE_LABELS[m.type]}</td>
                    <td className="py-2">{m.description}</td>
                    <td className="py-2">{cat(m.categoryId)}</td>
                    <td className="py-2">{accountCol(m)}</td>
                    <td className="py-2 text-right tabular-nums">{formatEUR(m.amount)}</td>
                  </tr>
                ))}
                {cardRows.map((r) => (
                  <tr key={`${r.kind}-${r.id}`} className="border-t border-border/60 text-muted-foreground">
                    <td className="py-2 whitespace-nowrap">{formatDate(r.date)}</td>
                    <td className="py-2">{r.kind === "purchase" ? "Compra no cartão" : "Pagamento de fatura"}</td>
                    <td className="py-2">{r.description}</td>
                    <td className="py-2">{r.kind === "purchase" ? cat(r.categoryId) : ""}</td>
                    <td className="py-2">{r.cardName}</td>
                    <td className="py-2 text-right tabular-nums">{formatEUR(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

/* ------------------------------------------------ a receber --------------- */

function ReceivablesReport() {
  const { data, today } = useFinance();
  const people = personViews(data, today);
  const [selected, setSelected] = useState<string[]>([]);
  const [scope, setScope] = useState<"pending" | "done" | "all">("all");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [withRepayments, setWithRepayments] = useState(true);

  const loans = filterLoans(receivableViews(data, today), {
    personIds: selected,
    scope,
    status: (status || undefined) as ReceivableStatus | undefined,
    from: from || undefined,
    to: to || undefined,
    text: text || undefined,
  });
  const totals = loanTotals(loans);
  const scopePeople = selected.length ? people.filter((p) => selected.includes(p.id)) : people;
  const currentDebt = scopePeople.reduce((s, p) => s + p.outstanding, 0);
  const single = selected.length === 1 ? people.find((p) => p.id === selected[0]) : undefined;
  const periodText = from || to ? `${from ? formatDate(from) : "início"} a ${to ? formatDate(to) : "hoje"}` : "todo o período";
  const acc = (id?: string) => data.accounts.find((a) => a.id === id)?.name ?? "";
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const filters = [
    `Pessoas: ${selected.length ? scopePeople.map((p) => p.name).join(", ") : "Todas"}`,
    `Período dos empréstimos: ${periodText}`,
    `Empréstimos: ${scope === "pending" ? "Pendentes" : scope === "done" ? "Concluídos" : "Todos"}`,
    ...(status ? [`Estado: ${RECEIVABLE_STATUS_LABELS[status as ReceivableStatus]}`] : []),
    ...(text ? [`Descrição contém: "${text}"`] : []),
    `Inclui histórico de devoluções: ${withRepayments ? "Sim" : "Não"}`,
  ];
  const stamp = todayISO();
  const base = single ? `a-receber-${single.name.toLowerCase().replace(/\s+/g, "-")}` : "a-receber";
  const highlight = single
    ? `${single.name} deve-lhe atualmente ${formatEUR(single.outstanding)}`
    : `Em dívida atualmente (pessoas selecionadas): ${formatEUR(currentDebt)}`;

  const toCSV = () => {
    const rows: (string | number)[][] = [];
    for (const l of loans) {
      rows.push(["Empréstimo", l.person, formatDate(l.date), l.description, csvNumber(l.amount), csvNumber(l.repaid), csvNumber(l.remaining), RECEIVABLE_STATUS_LABELS[l.status], acc(l.accountId), l.notes ?? ""]);
      if (withRepayments)
        for (const r of [...l.repayments].sort((a, b) => a.date.localeCompare(b.date)))
          rows.push(["Devolução", l.person, formatDate(r.date), l.description, "", csvNumber(r.amount), "", "", acc(r.accountId), r.notes ?? ""]);
    }
    downloadCSV(`${base}-${stamp}.csv`, ["Registo", "Pessoa", "Data", "Descrição", "Valor original (€)", "Devolvido (€)", "Em falta (€)", "Estado", "Conta", "Notas"], rows);
  };
  const toPDF = () =>
    exportPDF({
      filename: `${base}-${stamp}.pdf`,
      title: single ? `Relatório A Receber — ${single.name}` : "Relatório A Receber",
      highlight,
      filters,
      summary: [
        ["Empréstimos no relatório", String(totals.count)],
        [`Emprestado (${periodText})`, formatEUR(totals.lent)],
        ["Já devolvido destes empréstimos", formatEUR(totals.repaid)],
        ["Em falta destes empréstimos (hoje)", formatEUR(totals.outstanding)],
        [`Dívida atual total à data de ${formatDate(today)}`, formatEUR(currentDebt)],
      ],
      tables: [
        {
          title: "Empréstimos",
          head: ["Pessoa", "Data", "Descrição", "Original", "Devolvido", "Em falta", "Estado"],
          body: loans.map((l) => [l.person, formatDate(l.date), l.description || "Empréstimo", formatEUR(l.amount), formatEUR(l.repaid), formatEUR(l.remaining), RECEIVABLE_STATUS_LABELS[l.status]]),
          right: [3, 4, 5],
        },
        ...(withRepayments
          ? [
              {
                title: "Histórico de devoluções",
                head: ["Pessoa", "Empréstimo", "Data da devolução", "Valor", "Conta"],
                body: loans.flatMap((l) =>
                  [...l.repayments]
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((r) => [l.person, l.description || formatDate(l.date), formatDate(r.date), formatEUR(r.amount), acc(r.accountId)]),
                ),
                right: [3],
              },
            ]
          : []),
      ],
    }).catch(() => toast.error("Não foi possível gerar o PDF."));

  return (
    <>
      <Panel title="Filtros">
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Pessoas</p>
            {people.length === 0 ? (
              <EmptyState>Ainda não há pessoas registadas.</EmptyState>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className={selected.length === 0 ? "rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground" : "rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground"}
                >
                  Todas
                </button>
                {people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggle(p.id)}
                    className={selected.includes(p.id) ? "rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground" : "rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground"}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Empréstimos">
              <select className={fieldClass} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
                <option value="all">Todos</option>
                <option value="pending">Pendentes</option>
                <option value="done">Concluídos</option>
              </select>
            </Field>
            <Field label="Estado">
              <select className={fieldClass} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todos</option>
                {(Object.keys(RECEIVABLE_STATUS_LABELS) as ReceivableStatus[]).map((s) => (
                  <option key={s} value={s}>{RECEIVABLE_STATUS_LABELS[s]}</option>
                ))}
              </select>
            </Field>
            <Field label="Emprestado de">
              <input type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Até">
              <input type="date" className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field label="Descrição">
              <input className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={withRepayments} onChange={(e) => setWithRepayments(e.target.checked)} />
            Incluir histórico de devoluções
          </label>
          <button
            type="button"
            className="text-xs font-medium text-primary underline"
            onClick={() => { setSelected([]); setScope("all"); setStatus(""); setFrom(""); setTo(""); setText(""); }}
          >
            Limpar filtros
          </button>
        </div>
      </Panel>

      <Panel title="Resumo" action={<ExportButtons onPDF={toPDF} onCSV={toCSV} />}>
        <div className="mb-4 rounded-xl bg-accent/60 px-4 py-3">
          <p className="text-xs font-medium text-accent-foreground">
            {single ? `${single.name} deve-lhe atualmente` : "Em dívida atualmente (pessoas selecionadas)"}
          </p>
          <p className="font-display text-2xl font-semibold tabular-nums">
            {formatEUR(single ? single.outstanding : currentDebt)}
          </p>
          <p className="text-xs text-muted-foreground">
            Valor à data de hoje ({formatDate(today)}), considerando todos os empréstimos, independentemente dos filtros de período.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Empréstimos" text={String(totals.count)} />
          <Stat label={`Emprestado (${periodText})`} value={totals.lent} tone="neutral" />
          <Stat label="Já devolvido destes" value={totals.repaid} tone="neutral" />
          <Stat label="Em falta destes (hoje)" value={totals.outstanding} tone="neutral" />
        </div>
      </Panel>

      <Panel title="Empréstimos">
        {loans.length === 0 ? (
          <EmptyState>Nenhum empréstimo corresponde.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 font-medium">Pessoa</th>
                  <th className="py-2 font-medium">Data</th>
                  <th className="py-2 font-medium">Descrição</th>
                  <th className="py-2 text-right font-medium">Original</th>
                  <th className="py-2 text-right font-medium">Devolvido</th>
                  <th className="py-2 text-right font-medium">Em falta</th>
                  <th className="py-2 pl-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {loans.map((l) => (
                  <Fragment key={l.id}>
                    <tr className="border-t border-border/60">
                      <td className="py-2">{l.person}</td>
                      <td className="py-2 whitespace-nowrap">{formatDate(l.date)}</td>
                      <td className="py-2">{l.description || "Empréstimo"}</td>
                      <td className="py-2 text-right tabular-nums">{formatEUR(l.amount)}</td>
                      <td className="py-2 text-right tabular-nums">{formatEUR(l.repaid)}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">{formatEUR(l.remaining)}</td>
                      <td className="py-2 pl-3">{RECEIVABLE_STATUS_LABELS[l.status]}</td>
                    </tr>
                    {withRepayments
                      ? [...l.repayments]
                          .sort((a, b) => a.date.localeCompare(b.date))
                          .map((r) => (
                            <tr key={r.id} className="text-xs text-muted-foreground">
                              <td />
                              <td className="py-1 whitespace-nowrap">{formatDate(r.date)}</td>
                              <td className="py-1">Devolução · {acc(r.accountId)}</td>
                              <td />
                              <td className="py-1 text-right tabular-nums">{formatEUR(r.amount)}</td>
                              <td colSpan={2} />
                            </tr>
                          ))
                      : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

function ExportButtons({ onPDF, onCSV }: { onPDF: () => void; onCSV: () => void }) {
  return (
    <div className="flex gap-2">
      <button type="button" className={`${ghostBtn} h-9`} onClick={onCSV}>
        Exportar CSV
      </button>
      <button type="button" className={`${primaryBtn} h-9`} onClick={onPDF}>
        Exportar PDF
      </button>
    </div>
  );
}

function Stat({
  label,
  value,
  text,
  tone,
}: {
  label: string;
  value?: number | undefined;
  text?: string | undefined;
  tone?: "positive" | "negative" | "auto" | "neutral" | undefined;
}) {
  return (
    <div className="rounded-xl border border-border px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      {text !== undefined ? (
        <p className="mt-1 font-display text-lg font-semibold tabular-nums">{text}</p>
      ) : (
        <Money value={value ?? 0} tone={tone} className="mt-1 block text-lg font-semibold" />
      )}
    </div>
  );
}
