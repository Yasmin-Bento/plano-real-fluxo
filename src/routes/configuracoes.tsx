import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { accountsWithBalances } from "@/finance/engine";
import { formatEUR, parseAmount } from "@/finance/format";
import { useFinance } from "@/finance/store";
import { ACCOUNT_TYPE_LABELS, type AccountType } from "@/finance/types";
import {
  EmptyState,
  Field,
  PageHeader,
  Panel,
  fieldClass,
} from "@/components/finance/ui";
import { SecurityPanel } from "@/components/finance/security";
import { CurrencySelect } from "@/components/finance/cards";
import { LanguageSelector } from "@/i18n/language-selector";

export const Route = createFileRoute("/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações — Finanças" },
      {
        name: "description",
        content: "Crie contas bancárias, cofrinhos, dinheiro físico, saldos restritos e categorias.",
      },
      { property: "og:title", content: "Configurações — Finanças" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "Gestão de contas, cofrinhos, saldos restritos e categorias.",
      },
    ],
  }),
  component: Configuracoes,
});

function Configuracoes() {
  const {
    data,
    ready,
    addAccount,
    updateAccount,
    removeAccount,
    addCategory,
    updateCategory,
    removeCategory,
    setMainCurrency,
  } = useFinance();

  const [type, setType] = useState<AccountType>("bank");
  const [name, setName] = useState("");
  const [balance, setBalance] = useState("");
  const [parentId, setParentId] = useState("");
  const [allowed, setAllowed] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState("");

  if (!ready) return <p className="text-sm text-muted-foreground">A carregar…</p>;

  const accounts = accountsWithBalances(data);
  const banks = accounts.filter((a) => a.type === "bank");
  const categories = data.categories.filter((c) => !c.archived);

  const submitAccount = () => {
    if (!name.trim()) {
      toast.error("Indique o nome da conta.");
      return;
    }
    if (type === "pocket" && !parentId) {
      toast.error("Escolha a conta bancária a que o cofrinho pertence.");
      return;
    }
    addAccount({
      name: name.trim(),
      type,
      initialBalance: parseAmount(balance),
      parentId: type === "pocket" ? parentId : undefined,
      allowedCategoryIds: type === "restricted" ? allowed : undefined,
    });
    setName("");
    setBalance("");
    setParentId("");
    setAllowed([]);
    toast.success("Conta criada.");
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Configurações"
        subtitle="Onde o seu dinheiro está guardado e como classifica os movimentos."
      />

      <Panel title="Idioma" description="Escolha o idioma da interface. Os seus nomes, notas, valores e registos não são traduzidos nem alterados.">
        <div className="flex"><LanguageSelector /></div>
      </Panel>

      <Panel title="Nova conta / local de dinheiro">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo">
            <select
              className={fieldClass}
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
            >
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nome">
            <input
              className={fieldClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Conta principal"
            />
          </Field>
          <Field label="Saldo atual (€)">
            <input
              className={fieldClass}
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
            />
          </Field>
          {type === "pocket" ? (
            <Field label="Conta bancária associada">
              <select
                className={fieldClass}
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">Escolher…</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>

        {type === "restricted" ? (
          <div className="mt-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Categorias permitidas
            </p>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => {
                const on = allowed.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setAllowed((prev) =>
                        on ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                      )
                    }
                    className={
                      on
                        ? "rounded-full border border-primary bg-accent px-3 py-1 text-xs font-medium text-accent-foreground"
                        : "rounded-full border border-border px-3 py-1 text-xs text-muted-foreground"
                    }
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <button
          type="button"
          onClick={submitAccount}
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Criar conta
        </button>
      </Panel>

      <Panel title="As suas contas">
        {accounts.length === 0 ? (
          <EmptyState>Ainda não existe nenhuma conta. Crie a primeira acima.</EmptyState>
        ) : (
          <ul className="divide-y divide-border/60">
            {accounts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <input
                    className="w-full bg-transparent text-sm font-medium outline-none"
                    value={a.name}
                    onChange={(e) => updateAccount(a.id, { name: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    {ACCOUNT_TYPE_LABELS[a.type]}
                    {a.parentId
                      ? ` · dentro de ${data.accounts.find((p) => p.id === a.parentId)?.name ?? "—"}`
                      : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-base font-semibold tabular-nums">
                    {formatEUR(a.balance)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">saldo atual</p>
                </div>
                <label className="text-right text-[11px] text-muted-foreground">
                  saldo inicial
                  <input
                    className="mt-1 h-8 w-24 rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums outline-none focus:ring-2 focus:ring-ring"
                    defaultValue={String(a.initialBalance)}
                    inputMode="decimal"
                    onBlur={(e) =>
                      updateAccount(a.id, { initialBalance: parseAmount(e.target.value) })
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    removeAccount(a.id);
                    toast.success("Conta removida ou arquivada.");
                  }}
                  className="text-xs font-medium text-destructive underline"
                >
                  Arquivar
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          O saldo atual é sempre calculado: saldo inicial + movimentos registados.
        </p>
      </Panel>

      <Panel title="Categorias" description="Apenas configuração — não criam valores.">
        <div className="flex gap-2">
          <input
            className={fieldClass}
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Nova categoria"
          />
          <button
            type="button"
            onClick={() => {
              if (!newCategory.trim()) return;
              addCategory(newCategory.trim());
              setNewCategory("");
            }}
            className="inline-flex h-10 shrink-0 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Adicionar
          </button>
        </div>
        <ul className="mt-3 divide-y divide-border/60">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2">
              <input
                className="flex-1 bg-transparent text-sm outline-none"
                value={c.name}
                onChange={(e) => updateCategory(c.id, { name: e.target.value })}
              />
              <button
                type="button"
                onClick={() => removeCategory(c.id)}
                className="text-xs font-medium text-destructive underline"
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        title="Moeda principal"
        description="Preferência da aplicação. Mudar a moeda não converte nem reescreve valores já registados."
      >
        <CurrencySelect
          value={data.settings?.mainCurrency ?? "EUR"}
          onChange={(code) => {
            setMainCurrency(code);
            toast.success(`Moeda principal: ${code}.`);
          }}
        />
        {(data.settings?.mainCurrency ?? "EUR") !== "EUR" ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Os seus registos existentes estão em EUR e continuam em EUR. A conversão automática entre
            moedas ainda não está disponível, por isso os totais consolidados continuam a ser
            apresentados em EUR. Novos cartões usam esta moeda por omissão.
          </p>
        ) : null}
      </Panel>

      <SecurityPanel />
    </div>
  );
}
