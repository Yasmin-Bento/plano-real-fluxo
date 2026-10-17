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
- Balances derive from `initialBalance` + movements, never stored.
- All financial state is persisted through `src/finance/store.tsx` (localStorage, single `FinanceData` object) so a database/auth layer can replace only that module later.
- Never seed sample or demo financial records; only non-monetary configuration defaults (e.g. category names) may be pre-created.
- Data-shape changes go through the idempotent `migrate()` in `src/finance/store.tsx` (additive only, with a one-time raw backup key), so saved real data is never lost or reset.
- Edits that touch money (movements, loans, repayments) go through store functions that validate and return an error string, so invalid states (over-repaid loans, broken links) are never saved.
- Backup/restore/integrity live in `src/finance/backup.ts` (pure, read-only except building the backup object); the UI is `src/components/finance/security.tsx`. Restore requires full validation, explicit user confirmation, and an automatic download of the current state first; `importData` in the store also writes a `financas.v1.backup-pre-import` localStorage key before replacing data.
- Future multi-user/cloud architecture (NOT implemented yet, do not activate): data will be grouped into financial "spaces" (Pessoal, Família, Viagem…), each with its own accounts, movements, plans, loans, categories, goals, credit cards, subscriptions and settings, keyed by a unique space id. Space types: personal (private to owner) and shared (invited members with their own logins; roles owner/editor/viewer at space level only). Cloud access must be enforced with Row Level Security, never frontend-only hiding. Currency: never hardcode EUR as the universal main currency — each space will choose its own ISO 4217 main currency (full searchable list); records keep their original currency and no automatic conversion/rewriting of existing amounts. No live exchange rates yet.
- Metas (goals) are implemented: each goal has exactly one virtual jar (`jarMovements`, keyed by goalId); jar deposits/withdrawals never touch account balances — the money stays in the account and is only marked as reserved (`totalJarReserved`), excluded from `freeToSpend` and `unrestrictedMoney` so it is never double-counted. Editing a goal's target never changes the jar balance. No real jars, banking APIs or sync.
- Subscriptions are implemented (`subscriptions` + `subscriptionPayments`): occurrences are derived forecasts with stable keys `${subId}:${occurrenceDate}`; only explicit confirmation creates financial records (expense movement for debit/direct_debit, card purchase for credit_card, optional receivable for reimbursable). Confirmed occurrences are never counted again as forecasts. Exchange rates are reference-only (cached in `settings.rates`, max 12h, source open.er-api.com, silent failure) or manual per subscription; actual paid amounts always win and no record is ever rewritten by a rate.
- Future cloud migration must require explicit user authorization, run against the complete localStorage data at the actual time of migration (never an earlier snapshot), preserve all history and relationships, avoid duplicates, support safe retries, verify record counts/balances/receivables, and keep the original local data until verified. Preview and published app may hold different localStorage datasets.
- Credit card statements are always derived from purchases (`cardStatements` in engine, id `${cardId}:${YYYY-MM}` of closing month) and never stored, so edits recalculate without duplicates; only purchases and statement payments are persisted. Card purchases are consumption at purchase date and never touch bank balances; statement payments reduce the bank (via `accountBalance`) and are not consumption.
- Cash projections use `projectedCardStatements` to augment actual statements with unconfirmed linked-card subscription occurrences by statement due date, converted to main currency; it never changes actual card debt, consumption, payment validation or persisted records.
- Monthly opening balances ("saldo trazido") are always derived from movements before the month (`monthCarryover`), never stored, so historical edits propagate automatically.
- Monthly projections and planning summaries derive from `monthCashView`; future openings use the preceding projected close, actual cash includes repayments/loans/statement payments, and budgets/reservations never reduce projected assets — this keeps Dashboard and planning reconciled without stored totals.
- Consumption uses `consumptionRows`; settlements, transfers, loans and jars are excluded.
- Plan realization uses validated store actions and the existing movement creator atomically; `plannedMovement` resolves links for history/forecasts, so deletion reopens plans. Dedicated settlements stay in their modules.
