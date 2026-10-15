import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { personViews, totalReceivable } from "@/finance/engine";
import { formatEUR } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { EmptyState, PageHeader, Panel, fieldClass } from "@/components/finance/ui";
import { LoanForm, PersonDialog, ghostBtn, primaryBtn } from "@/components/finance/dialogs";

export const Route = createFileRoute("/a-receber/")({
  head: () => ({
    meta: [
      { title: "A Receber — Finanças" },
      {
        name: "description",
        content: "Dinheiro seu que está com outras pessoas, organizado por pessoa.",
      },
      { property: "og:title", content: "A Receber — Finanças" },
      { property: "og:description", content: "Empréstimos e devoluções organizados por pessoa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AReceber,
});

function AReceber() {
  const { data, ready, today } = useFinance();
  const [showLoan, setShowLoan] = useState(false);
  const [showPerson, setShowPerson] = useState(false);
  const [tab, setTab] = useState<"pending" | "settled">("pending");
  const [search, setSearch] = useState("");

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const people = personViews(data, today);
  const total = totalReceivable(data, today);
  const q = search.trim().toLocaleLowerCase("pt-PT");
  const pending = people.filter((p) => p.hasPending);
  const settled = people.filter((p) => !p.hasPending);
  const shown = (tab === "pending" ? pending : settled).filter(
    (p) => !q || p.name.toLocaleLowerCase("pt-PT").includes(q),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="A Receber"
        subtitle="Dinheiro que é seu mas está temporariamente com outra pessoa. Não conta como dinheiro agora e não é despesa."
      />

      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Total a receber
            </p>
            <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{formatEUR(total)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {pending.length} {pending.length === 1 ? "pessoa com pendências" : "pessoas com pendências"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghostBtn} onClick={() => setShowPerson(true)}>
              + Nova pessoa
            </button>
            <button type="button" className={primaryBtn} onClick={() => setShowLoan((v) => !v)}>
              {showLoan ? "Fechar formulário" : "+ Registar empréstimo"}
            </button>
          </div>
        </div>
      </Panel>

      {showLoan ? (
        <Panel title="Registar empréstimo concedido">
          {data.accounts.length === 0 ? (
            <EmptyState>Crie primeiro as suas contas em Configurações.</EmptyState>
          ) : (
            <LoanForm onDone={() => setShowLoan(false)} onCancel={() => setShowLoan(false)} />
          )}
        </Panel>
      ) : null}

      <Panel>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-full border border-border p-1 text-sm">
            {(
              [
                ["pending", `Pessoas com pendências (${pending.length})`],
                ["settled", `Sem pendências (${settled.length})`],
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
          <input
            className={`${fieldClass} sm:max-w-xs`}
            placeholder="Pesquisar pessoa…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {shown.length === 0 ? (
          <EmptyState>
            {people.length === 0
              ? "Ainda não há pessoas. Registe um empréstimo ou crie uma pessoa."
              : q
                ? "Nenhuma pessoa corresponde à pesquisa."
                : tab === "pending"
                  ? "Ninguém lhe deve dinheiro neste momento."
                  : "Ainda não há pessoas sem pendências."}
          </EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((p) => (
              <li key={p.id}>
                <Link
                  to="/a-receber/$personId"
                  params={{ personId: p.id }}
                  className="block rounded-xl border border-border p-4 transition-colors hover:border-primary/50 hover:bg-accent/40"
                >
                  <p className="text-base font-semibold">{p.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.relationship || "Sem relação definida"} · {p.loans.length}{" "}
                    {p.loans.length === 1 ? "empréstimo" : "empréstimos"}
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">Em dívida</p>
                  <p className="font-display text-xl font-semibold tabular-nums">{formatEUR(p.outstanding)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <PersonDialog open={showPerson} onClose={() => setShowPerson(false)} />
    </div>
  );
}
