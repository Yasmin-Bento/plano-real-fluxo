# Meu Dinheiro Agora

Build a NEW personal finance web app from scratch.

IMPORTANT: I am using a limited free build budget, so this first version must be a SMALL, STABLE AND IMMEDIATELY USABLE MVP.

Do NOT try to build every future feature now.

The priority is to create a financially correct application that I can start using TODAY with my real financial data.

This is NOT primarily an expense tracker.

The app should help me understand:

1. How much money do I physically have available now?
2. What happened to my money this month?
3. How much money is reserved?
4. How much is already committed?
5. How much can I actually spend?
6. How much money is temporarily outside my accounts because someone owes it to me?
7. How does my real financial situation compare with my monthly plan?

The basic philosophy is:

REALITY → PLAN → TRACK

Future versions will add advanced forecasting, goals, subscriptions, credit cards, category budgets, simulations and AI.

For now, build ONLY the foundation described below.

==================================================
ABSOLUTE RULE — NO DEMO DATA
==================================================

This is extremely important.

DO NOT create ANY:

- sample transactions
- demo accounts
- fake balances
- fake income
- fake expenses
- fake people
- fake loans
- fake receivables
- fake subscriptions
- fake goals
- placeholder financial records
- demo-data generators
- "restore demo data" buttons

The application must start with:

€0 financial data and ZERO financial records.

I want to immediately enter my REAL data.

Any examples mentioned in this prompt describe BUSINESS LOGIC ONLY.

NEVER insert them into the application as user data.

Generic category OPTIONS are allowed because they are configuration, not financial records.

==================================================
LANGUAGE AND FORMAT
==================================================

Interface language: Portuguese.

Currency: EUR (€).

Dates: DD/MM/YYYY.

Build a clean, elegant, minimal and intuitive interface.

It must work well on desktop and mobile.

Do not spend excessive effort on animations, decorative features or complex charts.

Prioritize:

FINANCIAL CLARITY
CORRECT CALCULATIONS
EASY DATA ENTRY
USABILITY

==================================================
NAVIGATION
==================================================

For this MVP create only:

1. Dashboard
2. Planeamento
3. Movimentações
4. A Receber
5. Configurações

Do NOT create placeholder pages for future features.

==================================================
CORE FINANCIAL CONCEPTS
==================================================

The application must clearly distinguish between:

A. DINHEIRO AGORA
Money physically accessible to the user now.

B. A RECEBER
Money that belongs economically to the user but is temporarily with another person.

C. RESERVADO
Money currently owned and accessible, but intentionally protected.

D. COMPROMETIDO
Money needed for planned obligations.

E. LIVRE PARA GASTAR
Money genuinely available for discretionary spending.

These concepts must NOT be mixed.

==================================================
1. DINHEIRO AGORA
==================================================

"Dinheiro agora" represents money currently accessible to the user.

It includes:

- bank accounts
- Pockets / Spaces / Cofrinhos
- physical cash

It does NOT include:

- money someone owes the user
- future expected income
- future reimbursements

Moving money between the user's own accounts does NOT change Dinheiro Agora.

==================================================
2. FINANCIAL POSITION
==================================================

Also calculate a broader financial position.

For this MVP:

POSIÇÃO FINANCEIRA =
DINHEIRO AGORA
+ A RECEBER

Later, debt such as credit card debt will be deducted from this calculation.

Do NOT implement advanced debt management yet.

The purpose is to distinguish:

"money I can access now"

from

"money/assets that economically belong to me."

==================================================
3. ACCOUNTS AND MONEY LOCATIONS
==================================================

In Configurações, allow the user to create and manage:

A. Conta bancária
B. Cofrinho / Espaço
C. Dinheiro físico
D. Saldo restrito / Cartão benefício

Each should support:

- name
- current balance
- edit
- archive/delete

==================================================
POCKETS / SPACES / COFRINHOS
==================================================

A Pocket belongs to a bank account.

Allow selecting the parent bank account.

Money inside a Pocket still belongs to the user.

Transfers such as:

Bank → Pocket
Pocket → Bank
Bank → Bank
Pocket → Pocket

are INTERNAL TRANSFERS.

Internal transfers:

- are NOT income
- are NOT expenses
- do NOT affect monthly spending
- do NOT change Dinheiro Agora
- only change where the money is located

==================================================
PHYSICAL CASH
==================================================

Allow physical cash as a money location.

It contributes to Dinheiro Agora.

==================================================
4. RESTRICTED BALANCE / BENEFIT CARD
==================================================

Allow the user to create a restricted balance / benefit card.

It should support:

- name
- current balance
- allowed spending categories

Restricted money should be displayed separately because it cannot necessarily be spent freely.

It must NOT automatically be treated as unrestricted Livre para Gastar.

Keep this implementation simple in the MVP.

==================================================
5. CATEGORIES
==================================================

Allow categories to be managed in Configurações.

Generic category options may exist.

Categories are configuration only.

Do NOT create financial transactions or amounts for them.

Allow:

- create
- rename
- archive/delete

==================================================
6. MOVIMENTAÇÕES
==================================================

Movimentações represents:

"What actually happened to my money?"

This is REAL financial history.

For this MVP support:

- Despesa
- Receita
- Transferência interna
- Empréstimo concedido
- Devolução de empréstimo

For normal Expense/Income allow:

- description
- amount
- date
- category
- account
- notes

Movements must automatically update account balances.

The user must NOT need to manually update an account balance after recording a Movement.

==================================================
7. MONTHLY CASH FLOW
==================================================

This calculation is essential.

For each month calculate REAL:

ENTRADAS DO MÊS
=
actual income received

SAÍDAS DO MÊS
=
actual spending/expenses

BALANÇO DO MÊS
=
actual income
-
actual expenses

Then:

SALDO INICIAL DO MÊS
+
ENTRADAS
-
SAÍDAS
=
SALDO ATUAL / REAL

IMPORTANT:

Internal transfers do NOT count as Entradas or Saídas.

Loans given to another person do NOT count as consumption/spending.

Loan repayments do NOT count as income.

These events affect liquidity and A Receber, but must not distort the user's actual income/spending behavior.

==================================================
8. A RECEBER / MONEY LENT
==================================================

Create a dedicated "A Receber" page.

This is important for the MVP.

When the user lends money to someone, the money leaves their accessible account but becomes an amount receivable.

For example, conceptually:

Before lending:
accessible money = X
receivable = 0

After lending:
accessible money decreases
receivable increases by the same amount

Therefore the user's liquidity changes, but the amount must NOT be classified as normal spending.

NEVER create this example as user data.

==================================================
RECEIVABLE FIELDS
==================================================

Allow:

- Person
- Description
- Original amount
- Date lent/paid
- Source account
- Optional expected repayment date
- Amount already repaid
- Remaining amount
- Notes

Statuses:

- Pendente
- Parcialmente pago
- Pago
- Em atraso

If there is no expected repayment date, do NOT assume one.

==================================================
LOAN REPAYMENT
==================================================

Allow partial repayments.

When someone returns money:

- increase the selected receiving account
- decrease A Receber
- update remaining amount
- store repayment history

CRITICAL:

Repayment is NOT income.

The user is simply recovering money that already belonged to them.

==================================================
DASHBOARD — VERY IMPORTANT
==================================================

The Dashboard must be extremely intuitive.

The user should understand their financial situation within a few seconds.

Do NOT create a collection of disconnected financial cards.

Create a clear visual hierarchy.

==================================================
DASHBOARD SECTION 1 — SEU DINHEIRO AGORA
==================================================

The main number should answer:

"How much money is physically accessible to me right now?"

Show prominently:

SEU DINHEIRO AGORA
€X

This should represent accessible owned money across:

- bank accounts
- Pockets
- physical cash

Restricted money should be identified separately when relevant.

Below the main number, allow a simple breakdown such as:

Nas contas
Em cofrinhos
Dinheiro físico

Do not make the user mentally add these numbers.

==================================================
DASHBOARD SECTION 2 — O QUE ACONTECEU ESTE MÊS
==================================================

This must be visually obvious.

Show:

Saldo inicial
+ Entradas
− Saídas
= Saldo atual

The relationship between these numbers should be immediately understandable.

Also show:

BALANÇO DO MÊS
=
Entradas reais − Saídas reais

The user should NEVER need to manually calculate:

"If X entered and Y left, how much do I have?"

The app must answer that directly.

==================================================
DASHBOARD SECTION 3 — PREVISTO VS REAL
==================================================

Create a compact comparison for the selected month:

                PREVISTO       REAL

Entradas        €X             €X
Saídas          €X             €X
Balanço         €X             €X

This comparison should help the user understand whether reality is following the plan.

Do not use complicated charts for this.

A clean table or simple visual comparison is enough.

==================================================
DASHBOARD SECTION 4 — SEU PLANO
==================================================

Show clearly:

RESERVADO
€X

COMPROMETIDO
€X

LIVRE PARA GASTAR
€X

This answers a DIFFERENT question from the actual account balance.

"Dinheiro Agora" answers:
How much accessible money exists?

"Livre para Gastar" answers:
How much of that money am I actually allowing myself to spend?

Do NOT confuse these concepts.

==================================================
DASHBOARD SECTION 5 — A RECEBER
==================================================

Show:

A RECEBER
€X

This amount must NOT be included in "Dinheiro Agora".

Also show:

POSIÇÃO FINANCEIRA
€X

For this MVP:

Posição Financeira =
Dinheiro Agora
+ A Receber

This allows the user to understand:

"I still economically have this money, but it is not currently in my account."

==================================================
9. PLANEAMENTO
==================================================

Planeamento must be the HEART of the planning experience.

It answers:

"How have I organized my money for this month?"

Provide month navigation.

For each month allow planning:

EXPECTED INCOME

- description
- expected amount
- expected date

PLANNED EXPENSES / COMMITMENTS

- description
- planned amount
- expected date
- category

RESERVED MONEY

Allow the user to intentionally reserve/protect an amount.

MONTHLY PERSONAL SPENDING BUDGET

Allow the user to decide how much money they intentionally allow themselves to use for flexible/day-to-day spending.

==================================================
10. PLANNING SUMMARY
==================================================

Planning should clearly show:

Opening position
+ Expected income
- Planned commitments
- Reserved/protected amount
- Personal spending allocation
= Expected ending position

Also show:

LIVRE PARA GASTAR

Do not make the user calculate this manually.

==================================================
11. LIVRE PARA GASTAR
==================================================

This concept is CRITICAL.

Livre para Gastar represents money the user intentionally allows themselves to spend without compromising:

- reserved money
- planned commitments

There is NO arbitrary minimum balance requirement.

Ending the month with:

€0 Livre para Gastar

can be completely acceptable.

Do NOT automatically show this as a warning or failure.

==================================================
12. RESERVED MONEY
==================================================

Reserved money still belongs to the user.

Therefore:

- it remains part of Dinheiro Agora
- it remains part of owned money
- it is NOT an expense

But:

- it is excluded from Livre para Gastar

Do not reduce total ownership merely because money was reserved.

Advanced Goals will be added later.

==================================================
13. PLANNED → ACTUAL
==================================================

Avoid duplicate records.

When a planned expense actually happens, allow:

"Marcar como realizado"

Then request:

- actual amount
- actual date
- payment account
- category if necessary

Create/link the actual Movement automatically.

Show:

Planeado
Real
Diferença

Never count the planned and actual versions of the same event twice.

==================================================
14. MONTH-TO-MONTH LOGIC
==================================================

Support month navigation.

Planning should connect months logically.

Future planning should use the previous month's expected ending position as the next month's expected opening position.

Actual account balances represent REALITY.

Planning represents the PLAN.

Keep those concepts separate.

==================================================
15. DATA PERSISTENCE
==================================================

Financial data must persist between sessions and refreshes.

Use the simplest reliable persistence architecture available.

Do not build a temporary interface that loses the user's real financial information after refresh.

Structure the data cleanly so database/authentication can be added later without rebuilding the entire financial model.

==================================================
16. CENTRAL FINANCIAL ENGINE
==================================================

Centralize important financial calculations.

Do NOT independently recreate formulas inside different UI components.

The financial calculation layer must be the single source of truth.

Validate:

1. Internal transfers do not affect income or spending.

2. Internal transfers do not change Dinheiro Agora.

3. Money inside Pockets remains owned money.

4. Reserved money remains owned money.

5. Reserved money is excluded from Livre para Gastar.

6. Restricted money is not automatically unrestricted Livre para Gastar.

7. Expenses reduce the correct account.

8. Income increases the correct account.

9. Loans given reduce accessible money and increase A Receber.

10. Loans given are NOT normal expenses.

11. Loan repayments increase accessible money and reduce A Receber.

12. Loan repayments are NOT income.

13. Planned items do not change actual account balances until they actually happen.

14. Planned → Actual never double-counts the same event.

15. Editing or deleting records recalculates all dependent values.

16. The Dashboard cash-flow equation remains financially consistent.

==================================================
17. FUTURE ARCHITECTURE
==================================================

Structure the code cleanly so later versions can add:

- Credit cards and debt
- Goals
- Monthly category budgets
- Subscriptions
- Reimbursements
- Priority and flexibility
- Advanced forecasting
- Quick Add
- Bulk selection
- "Posso gastar?"
- Scenario simulations
- Safe Month analysis
- AI financial planner
- Authentication
- PWA/mobile installation

DO NOT IMPLEMENT THESE NOW.

Do NOT create placeholder pages for them.

The goal is simply to avoid architecture that would prevent these additions later.

==================================================
FINAL PRIORITY
==================================================

For this first build:

USABLE > COMPLETE

STABLE > FEATURE-RICH

CLEAR > COMPLEX

CORRECT FINANCIAL LOGIC > DECORATIVE UI

The most important user journey is:

1. Open the empty app.
2. Create my real accounts.
3. Enter my real balances.
4. Create Pockets if needed.
5. Configure restricted money if needed.
6. Create/edit categories.
7. Enter my real monthly plan.
8. Record real income and expenses.
9. Record internal transfers.
10. Record money lent to someone.
11. Record repayments.
12. Immediately understand the Dashboard.

At that point I must clearly be able to answer:

"How much money do I have accessible right now?"

"How did I arrive at this balance?"

"How much entered this month?"

"How much did I actually spend?"

"What is my monthly balance?"

"How much do people owe me?"

"What is my broader financial position?"

"How much is reserved?"

"How much is committed?"

"How much can I actually spend?"

==================================================
BEFORE FINISHING
==================================================

Test the application with an EMPTY financial state.

Verify that:

- there is no demo financial data;
- creating the first account works;
- balances persist;
- income changes the correct balance;
- expenses change the correct balance;
- the Dashboard correctly shows:
  opening balance + income - expenses = current balance;
- internal transfers do not distort income/spending;
- transferring money into a Pocket does not make the user appear poorer;
- lending money reduces accessible money but increases A Receber;
- lending money does not appear as normal spending;
- repayments reduce A Receber and do not appear as income;
- reserved money remains owned;
- planned expenses do not alter real balances before payment;
- planned → actual does not double-count;
- Livre para Gastar calculates correctly.

When finished, briefly tell me:

1. what was successfully implemented;
2. what remains incomplete;
3. whether any part was intentionally simplified because of the limited initial build.

DO NOT continue automatically into future features.

DO NOT insert sample financial records.

STOP after completing this MVP.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://plano-real-fluxo.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b7da98d2-38f2-426f-a86c-bd7e6539d3a5).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
