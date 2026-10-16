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
