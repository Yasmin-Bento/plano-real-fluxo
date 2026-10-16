<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules

- All financial calculations live in `src/finance/engine.ts` (pure functions over `FinanceData`); UI components must never recreate a formula, so there is one source of truth.
- Account balances are always derived (`initialBalance` + movements), never stored, so edits and deletions recalculate automatically.
- All financial state is persisted through `src/finance/store.tsx` (localStorage, single `FinanceData` object) so a database/auth layer can replace only that module later.
- Never seed sample or demo financial records; only non-monetary configuration defaults (e.g. category names) may be pre-created.
- Data-shape changes go through the idempotent `migrate()` in `src/finance/store.tsx` (additive only, with a one-time raw backup key), so saved real data is never lost or reset.
- Edits that touch money (movements, loans, repayments) go through store functions that validate and return an error string, so invalid states (over-repaid loans, broken links) are never saved.
- Backup/restore/integrity live in `src/finance/backup.ts` (pure, read-only except building the backup object); the UI is `src/components/finance/security.tsx`. Restore requires full validation, explicit user confirmation, and an automatic download of the current state first; `importData` in the store also writes a `financas.v1.backup-pre-import` localStorage key before replacing data.
- Future multi-user/cloud architecture (NOT implemented yet, do not activate): data will be grouped into financial "spaces" (Pessoal, Família, Viagem…), each with its own accounts, movements, plans, loans, categories, goals, credit cards, subscriptions and settings, keyed by a unique space id. Space types: personal (private to owner) and shared (invited members with their own logins; roles owner/editor/viewer at space level only). Cloud access must be enforced with Row Level Security, never frontend-only hiding. Currency: never hardcode EUR as the universal main currency — each space will choose its own ISO 4217 main currency (full searchable list); records keep their original currency and no automatic conversion/rewriting of existing amounts. No live exchange rates yet.
- Future "Metas" (goals): each goal auto-creates one virtual savings jar (may reference an institution like Wise); jar balances/transfers are manual at first, transfers into jars are not expenses, reserved money must not be double-counted. Do not build the Goals UI, real jars, banking APIs or sync yet.
- Future cloud migration must require explicit user authorization, run against the complete localStorage data at the actual time of migration (never an earlier snapshot), preserve all history and relationships, avoid duplicates, support safe retries, verify record counts/balances/receivables, and keep the original local data until verified. Preview and published app may hold different localStorage datasets.
- Credit card statements are always derived from purchases (`cardStatements` in engine, id `${cardId}:${YYYY-MM}` of closing month) and never stored, so edits recalculate without duplicates; only purchases and statement payments are persisted. Card purchases are consumption at purchase date and never touch bank balances; statement payments reduce the bank (via `accountBalance`) and are not consumption.
