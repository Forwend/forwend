# Forwend

Get paid in stablecoins, and see every step of each payment.

Forwend sends invoices, runs checkouts and holds balances in USDC.
Each payment lands in its own contract, is confirmed on chain and then settles to your wallet.
Payers can also pay with almost any token from another chain, through NEAR Intents.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm: forwend](https://img.shields.io/npm/v/forwend?label=forwend)](https://www.npmjs.com/package/forwend)
[![npm: @forwend/js](https://img.shields.io/npm/v/@forwend/js?label=%40forwend%2Fjs)](https://www.npmjs.com/package/@forwend/js)
[![npm: @forwend/react](https://img.shields.io/npm/v/@forwend/react?label=%40forwend%2Freact)](https://www.npmjs.com/package/@forwend/react)

> Forwend is under active development. Test mode runs on testnets.
> Live mode runs on mainnets as a development deployment, not for other people's money,
> until a security review and an independent contract audit.

## What it does

Forwend is for freelancers, businesses and anyone who gets paid.
One account holds up to 10 profiles. Each profile has its own wallet, balances, activity and clients.
Payers need no account. They pay from any wallet or exchange.

### For freelancers

- **Invoices.** Add items and a due date. Forwend emails the client a pay link and a link to the PDF.
- **Reminders.** Unless it is paid, Forwend emails the client 3 days before the due date, on it, and 7 days after.
- **Monthly invoices.** An invoice can repeat every month. Each one is emailed 7 days before it is due.
- **Jobs.** A quote with a deposit and milestones, sent to the client as a link.
  - The client accepts the quote on that page. Forwend keeps their name, email and the time.
  - The deposit is invoiced when the client accepts. Each milestone is invoiced when you mark it done.
  - The job's page keeps delivery links and a record of every step.
  - Work outside the quote is a proposed change. The client must accept it before you can bill it.
- **Clients.** Save a client once, then pick them on each new invoice.
- **Agreed value.** An invoice and its PDF can show the price agreed in another currency, such as EUR.

### For businesses

- **Invoices and clients.** The same invoices, reminders, monthly invoices and saved clients as for freelancers.
- **Payment links.** A fixed price, a price range or any amount. Set a purchase limit, or turn a link off.
- **Checkout at the counter.** Type the amount and show a QR code. The screen says when to hand over the order.
- **Checkout on your site.** Take payments in your own pages with the [packages](#packages).
- **Stores.** Each store has a logo, a checkout time and the sites allowed to embed its checkout.
- **Team.** Invite people as Admin, Developer or Finance. Only the owner can move money out.

### For anyone

- **Requests.** Each account starts with a personal profile. Ask anyone for an amount, and they pay by link.
- **Cross-chain payments.** In live mode, a payer can pay with another token on another chain, through [NEAR Intents](#cross-chain-payments-with-near-intents).
- **Balances.** See what is in your wallet, what is on its way and what is held, per token and network.
- **Send.** Move money between your profiles or to a wallet on the same network, after a fresh sign-in check.
- **Records.** Export payments and transactions as CSV. A balance report shows opening, changes and closing for any period.
- **Fees.** Each profile or invoice sets who pays the network fee: you or the client.
- **Sign-in.** Email, Google or a passkey, with optional two-step verification.
- **Your key.** The owner can export the profile wallet's private key.
- **Developers.** Freelancer and business profiles get API keys, signed webhooks and a public API.

Withdrawal to a bank and analytics are not built yet. The app marks them as coming.

Forwend accepts USDC on Base, Arbitrum and Arc, and stablecoins on Tempo.
Each profile chooses its own tokens and networks.

## How a payment works

1. Forwend creates an invoice. Its receive address is a contract that exists only for that invoice.
2. The payer sends the exact amount to that address. The address is known before the contract is deployed.
3. The worker watches the chain. "Paid" comes only from the token balance at that address, once it is final.
4. The signer settles the payment: the contract can only pay its fixed recipient, your profile wallet.
5. Money that arrives late, twice or short is held. It goes back only through the refund authority, a multisig with a time delay at launch.

The API holds no keys, and the signer has no public routes.
Read [the architecture](docs/architecture.md) and [the money safety rules](docs/backend/money-safety.md) for the details.

## Cross-chain payments with NEAR Intents

A payer can pay a live invoice with a token on another chain, such as USDT on Tron or SOL on Solana.
It works in live mode only: NEAR Intents has no testnet.
[NEAR Intents](https://docs.near-intents.org) converts it, and USDC arrives on Base.

1. The payer picks a chain and a token, and gives a refund address on that chain.
2. Forwend asks NEAR Intents 1Click for an exact-output quote. Exactly the amount due must arrive as USDC on Base.
3. The pay page checks the quote's signature before it shows anything. It confirms the quote names the invoice's own Base address, the amount due and the refund address.
4. The page shows a deposit address with a price held for 15 minutes.
5. The payer sends the token. Solvers in the NEAR Intents network convert it and deliver USDC to the invoice's address.
6. Forwend marks the invoice paid from the USDC balance on Base, as for any direct payment.

- The payer pays the conversion cost. You receive the invoice amount, as for a direct payment.
- Extra, short or failed money goes back to the payer's refund address. Forwend holds none of the payer's money in transit.
- The pay page follows each step: received, converting, confirming on Base, and paid.
- Each profile can turn cross-chain payments off in Settings, under Accepted assets.

### Try it on forwend.com

These steps get a real NEAR Intents quote on mainnet. They stop before any money moves.

1. Open [forwend.com/l/rob535qpfsp5](https://forwend.com/l/rob535qpfsp5). You see a payment link that takes any amount from 1.00 USD.
2. Type `10` and press **Pay**. A new checkout opens for 10.00 USD, with the time it closes.
3. Choose **Any token**, then **Choose a token**. A list of chains and tokens from NEAR Intents opens.
4. Search `USDT` and pick **USDT on NEAR**. The page shows about 10.1 USDT to send, the conversion fee and the time to arrive.
   - Some tokens need a larger amount. USDT on Tron needs at least 100.00 USDC, so the list marks it.
5. Enter your own NEAR account as the refund address and press **Show address**.
   - The page shows a QR code and a deposit address from NEAR Intents.
   - A countdown holds the price for 15 minutes.
   - It also names your refund account and the refund fee.
6. Stop here. Sending that USDT would pay the checkout, and USDC would arrive at its receive address on Base.

Each visit to the link makes its own checkout, so one visitor's steps never change another's.

Watch [the full live demo with real funds on X](https://x.com/0xEnsp1re/status/2120536078885224516) (5 min 44 s).

### Try it without money

NEAR Intents has no testnet, so a real cross-chain payment needs mainnet funds.
The browser tests run the pay page against a local stub API that returns signed 1Click quotes.

```sh
bun install
bun run --cwd apps/web e2e crosschain
```

Playwright builds the web app and pays a live invoice with USDT on Tron, from quote to receipt.
It also covers refunds, short deposits, token minimums and a quote changed after 1Click signed it.
Every test passes.

## Libraries and services

- Web: Next.js, React, Redux Toolkit, Zod, Tailwind CSS, Radix UI and Lucide icons.
- Backend: Go with pgx, goose, go-ethereum, the Privy Go SDK, golang-jwt, gorilla/websocket and fpdf.
- Contracts: Foundry with forge-std and OpenZeppelin Contracts.
- Tests and tooling: Vitest, Playwright, Biome, Turborepo and Bun.
- Services: the NEAR Intents 1Click API, Privy for sign-in and wallets, Chainlink price feeds and Uniswap v3.

## Packages

| Package | What it is |
|---|---|
| [`forwend`](packages/node) | The API for Node 20 or later: checkout sessions, payments, invoices, stores, webhook events, and `verifyWebhook`. |
| [`@forwend/js`](packages/js) | The checkout in any web page: a pay link, the full checkout, or its pay panel beside your summary. |
| [`@forwend/react`](packages/react) | The same checkout for React 18 and 19: `PayButton`, `Checkout` and `PaymentElement`. |

None of them has a third-party runtime dependency, and none loads a script from Forwend.

```sh
npm install forwend               # on your server
npm install @forwend/react        # or @forwend/js, in your page
```

Your server creates a checkout session and gives its `payToken` to the page.

```ts
import { Forwend, verifyWebhook } from "forwend";

const forwend = new Forwend({
  apiKey: process.env.FORWEND_API_KEY!,
  profileId: process.env.FORWEND_PROFILE_ID!,
  baseUrl: "https://forwend.com/api",
});

const session = await forwend.checkoutSessions.create(
  { storeId, amountUsd: "25.00", reference: "order-1042" },
  { idempotencyKey: "order-1042" },
);
// Redirect to session.payment.hostedUrl, or pass session.payment.payToken to the page.
```

```tsx
import { Checkout } from "@forwend/react";

<Checkout payToken={payToken} onStatus={({ paymentStatus }) => paymentStatus === "paid" && showThanks()} />;
```

Fulfil an order only after your server verifies the webhook and reads the payment as paid.
Each package's README has the full guide, and the API reference lives at `/docs` in the web app.

## Repository

| Folder | What it holds |
|---|---|
| [`apps/web`](apps/web) | The Next.js app: landing page, dashboard, hosted checkout and API docs. |
| [`apps/backend`](apps/backend) | The Go API, worker, signer and webhooks sender, with Postgres. |
| [`apps/example-merchant`](apps/example-merchant) | A sample shop that uses the packages and verifies webhooks. |
| [`packages/contracts`](packages/contracts) | The Solidity invoice receivers and their factory, built with Foundry. |
| [`packages/node`](packages/node), [`js`](packages/js), [`react`](packages/react) | The published packages. |
| [`packages/ui-web`](packages/ui-web), [`design-tokens`](packages/design-tokens) | The shared UI kit and design tokens. |
| [`docs`](docs) | Requirements, decisions, architecture and design rules. |

## Run it locally

You need Node 26, Bun 1.4, Go 1.27, Foundry and Docker.

```sh
bun install
cp apps/backend/.env.example apps/backend/.env
cp apps/web/.env.example apps/web/.env
bun run dev
```

`bun run dev` starts Postgres in Docker, the API, the worker, the signer, the webhooks sender and the web app at http://localhost:3000.
Fill in the keys in each `.env` first; the backend needs a funded testnet executor key.

```sh
bun run test    # unit tests for every package, the backend and the contracts
bun run e2e     # browser and backend end-to-end tests
bun run lint && bun run typecheck
```

## Roadmap

- **Done: payments.** Invoices and PDFs, payment links, hosted and embedded checkout, signed webhooks, and paying from other chains.
- **Done: agentic payments.** With x402, an AI agent pays for an API or content per request, in stablecoins. `paid()` in `forwend/x402` charges a route in one line, and the AI agents page shows what agents paid.
- **Next: bank withdrawals.** Move stablecoins to a bank account.
- **Planned: card and wallet payments.** Customers pay with a card, Apple Pay or Google Pay, with no crypto knowledge. You still receive stablecoins.

## Security

Please report a vulnerability privately, through this repository's
[Security tab](https://github.com/Forwend/forwend/security/advisories/new). Don't open a public issue.

## License

[MIT](LICENSE)
