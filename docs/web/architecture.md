# Web architecture

One Next.js app (App Router, TypeScript strict) for every surface: landing `/`, private `/kit`, the signed-in
app `/app`, the public checkout `/pay/<token>` and its embed `/embed/<token>`, the public payment link page `/l/<slug>`,
the public stop reminders page `/reminders/<token>`, the public quote page `/w/<token>` and the public API docs `/docs`
(PROJECT D-2, R-96, R-102, R-142, R-155). Rules: [rules.md](rules.md).
Whole system: [architecture.md](../architecture.md).

## Parts

| Part | Role |
|---|---|
| `packages/design-tokens` | Every color, type size, radius, shadow, blur and duration as CSS variables, light and dark (D-4). Tailwind v4 reads them; spacing is Tailwind's 4px scale. |
| `packages/ui-web` | Shared React components built only on the tokens: buttons, fields, address, payment status and money display, motion, theme switch. Money is `bigint` base units plus decimals (D-6). |
| `apps/web` | Routes, screens and features: landing, kit, `/app`, `/pay`, `/embed`, `/l`, `/reminders`, `/w`, `/docs`. Imports tokens and components; adds no raw colors or sizes. |
| `/kit` | Shows every token and component with all states; private (`KIT_ENABLED=1`, `noindex`, not in the sitemap) (D-5, R-4). |

The source layout and naming rules are in [structure.md](structure.md): routes assemble screens,
features own product behavior, and shared UI components are grouped by purpose. `packages/ui-web/src/index.ts` is the package's public entry point.

## Visual direction

- The current design system is in [DESIGN.md](DESIGN.md); the product brief is in [PRODUCT.md](PRODUCT.md).
- Mood images and their prompts are in [images.md](images.md).

## Data and trust

- The landing sends visitors to `/sign-in` and collects no email addresses (R-8).
- Every page sends Privy's recommended CSP, `frame-ancestors 'none'` and `X-Frame-Options: DENY` (no page, checkout
  included, can be framed), `nosniff`, a referrer and a permissions policy, and HSTS (`next.config.ts`). Scripts allow
  `'unsafe-inline'` because Next inlines its own; nonces would make every page dynamic.
  - `/embed/<token>` is the one exception (R-168, D-117): `src/proxy.ts` replaces its CSP.
  - Its `frame-ancestors` names the query's `origin` only when `GET /v1/invoices/{payToken}/embed` allows it.
  - Otherwise, a failed check included, it stays `'none'`.
  - `X-Frame-Options: DENY` stays too; browsers skip it when a CSP names `frame-ancestors` (HTML standard).
  - Header rules match paths in any case and the proxy does not, so every path keeps the denying headers.
  - The proxy reads `API_URL` at run time, so the runtime image sets it as well as the build.
- Users sign in on `/sign-in` with our own forms (email code with the `CodeInput` boxes, Google, passkey; D-21) on the Privy
  React SDK's headless hooks; Privy's modal is not used. With no wallet login, Privy's wallet list is empty and its
  WalletConnect is off, so no page fetches WalletConnect's registry or loads its code. Users add a passkey from the
  setup guide, the onboarding step, two-step setup or Security in Settings, all through `useAddPasskey`. It asks
  `GET /v1/me/fresh-sign-in` first, then calls Privy's `useLinkWithPasskey`; they sign in with `useLoginWithPasskey`.
  The Wallet settings page opens Privy's `useExportWallet` for the profile's wallet, after the same check (R-218).
  Like the passkey check, it binds Forwend's page only, not Privy's API (Q-13). Privy loads only in the
  `(app)` route group (`/sign-in`, `/app`), never on the landing page or checkout. `/app` sends signed-out visitors to
  `/sign-in` and calls `POST /v1/me` each time it loads, which makes the personal profile and its wallet once (R-34).
  - The signed-in redirect follows query changes, so Privy's Google callback cleanup cannot leave users waiting on `/sign-in`.
- A fresh sign-in (R-137): when the API answers 401 `reauth_required`, `shared/api/fresh-sign-in.ts` holds the request.
  - `providers/store-provider.tsx` mounts `FreshSignInProvider` (`features/auth/components/fresh-sign-in-provider.tsx`) once.
  - A form sends its request through `useFreshSignIn().run` (`features/auth/hooks/use-fresh-sign-in.ts`), which claims
    the ask: its `step` shows in the form.
  - A request no form claimed asks in the provider's own dialog.
  - The step asks the api for Forwend's emailed code and confirms it (`/v1/me/fresh-sign-in`), then repeats the request.
    A Privy sign-in made while signed in keeps the session and its sign-in time, so it can't prove a confirm (D-49).
  - Requests that need it together share one ask.
  - Privy's passkey link and unlink run in the browser, so Forwend asks `GET /v1/me/fresh-sign-in` before them (R-217).
    That binds Forwend's screens only, not Privy's API (Q-13).
  - Public pages give no `freshSignIn`, so their 401s pass through.
- Pages, the app shell and the dashboard look as [DESIGN.md](DESIGN.md) says. Wiring behind them:
  - Navigation comes from one `APP_NAV`; switching profile opens the new profile's `/app` (R-76).
  - Each page names the permission it needs; `GET /v1/me` lists each profile's permissions (D-93).
  - `screens/app-shell/lib/app-nav.ts` hides the pages a role can't use; the shell, ⌘K and the bell skip its polls.
  - The invoice pages take token symbols and decimals from `GET /v1/profiles/{profileId}/tokens`, which every role reads, not the balances.
  - A role change or removal on the Team page reads `/v1/me` again, so an Admin who changed themselves sees what is left.
  - A hidden page's address opens the role's first page instead. The API refuses those requests anyway.
  - `/invite/<token>` (R-139) sits in the `(app)` group for Privy, outside `/app`: the invited user may have no account.
  - It calls `POST /v1/me` first, so accepting finds the account, then opens the team's profile in `/app`.
  - Send (R-211–R-214) asks the api to prepare the send, and the Summary shows it. Holding Send approves it, which
    needs a fresh sign-in (Confirm it's you, its own step). Then it signs the token transfer in the browser with Privy's
    `useSendTransaction`, with Privy's screens off (D-46).
    - On Arc and Tempo the wallet pays, with the server's gas caps (R-216).
    - A paymaster send (Base, Arbitrum) signs the approve's `privyRequest` with `useAuthorizationSignature` instead.
    - It signs that request only if it is the review's transfer (`matchesPrivyRequest`), then submits the signature (R-225).
    - The approve answer is the send brought up to date: it signs only one still prepared.
    - It signs only once `useWallets` lists the profile's wallet: before that Privy refuses at once (S-9).
    - Every enabled chain is in `PrivyProvider` `supportedChains` (`features/auth/constants/privy-chains.ts`); a
      missing one never returns.
    - The hash or the signature goes to the api, and the sheet reads the send every 1.5 s until the watcher says Sent.
      It skips those reads while the tab is not in view.
  - Receive finds the wallet address by chain family, not by chain (`features/receive/lib/receive-choice.ts`).
    The address never shows without its exact network and token warning.
  - Balances and activity are read again every 15 s while the tab is visible and when it comes back. Money sent
    straight to the wallet shows in the balance once final, not in activity.
    - Balances and their history are kept an hour unused (`BALANCES_KEEP_S`).
    - A page that opens again shows the last balance at once and reads a new one behind it (`BALANCES_QUERY`).
    - When that read fails, the last balance stays with a notice that says so and offers Try again.
  - The Payments Issues view is read again every minute (`SLOW_LIVE_QUERY`): it checks each payment's ledger.
  - Display prices (`features/prices`, R-178, D-115) are one cache entry for the whole app.
    - Pass `PRICES_QUERY`: they are read every 5 minutes while visible and on focus, and kept an hour unused.
    - A value is bigint math on base units at the latest known price, cut to cents. Without any price there is no
      value, never 1 USD.
    - Pages name no price provider while the provider is temporary (D-115).
  - `/app/profiles/new` sends one idempotency key per visit (R-35) and the invoice form one per filled-in form (R-44).
    While `onboardedAt` is empty, every `/app` page sends to `/app/onboarding`, keeping the page asked for in the tab's
    session storage (R-50, D-73). The run's tokens step makes the named profiles (`POST /v1/me/onboarding`), then saves
    billing details, tokens and the website. The shell keeps the run open until its last step is left, then returns to
    the kept page (an `/app` path only, `afterOnboarding`), else `/app`.
  - The invoice form turns the typed amount into exact base units without float; a custom checkout close is sent as
    seconds from now (15 minutes to 365 days).
  - `/app/invoices/<id>` reads only `GET /v1/profiles/{id}/invoices/{invoiceId}`: it has the client, and the public
    read needs the pay link's token (D-86). Its 404 also means another profile made the invoice.
- Invoices, Activity and Transactions (also the business overview's payments) send their filter and search to the API
  (`?status=` or `?direction=`, `?q=`) and show only its answer for the current pair, so a match on an older page shows
  at once and "Show more" continues the filtered list. `useListFilters` and `useListSearch` (`shared/hooks/`) keep both
  in the page URL (`setParam`, through `history.replaceState`, so reload and Back keep them); the search reaches the URL
  and the request 300 ms after the last key. ⌘K and notifications open a transaction as `/app/transactions?q=<hash>`.
- API data lives in an RTK Query cache (D-47): one store per tab (`store/store.ts`, mounted by
  `providers/store-provider.tsx` inside Privy), one `apiSlice` that adds the Privy access token, and endpoints
  injected by each feature (`features/*/api/*-api.ts`). On a 429 the slice waits `Retry-After` and sends the request once
  more; if that is refused too, reads pause 15 s, doubling with each refusal up to 5 min, until an answer is not a
  429 (`shared/api/rate-limit.ts`, [api rate limits](../backend/api.md#rate-limits)). Query arguments carry the profile, so a profile never shows
  another's data; a created profile joins the cached list without a refetch. A store belongs to one signed-in
  user: when the user changes or the session ends, the next render gets a fresh, empty store. Amounts stay
  strings in the cache and become `bigint` only for display.
  - A request with no answer in 30 s (the api's write timeout) fails, so the page offers Try again.
  - Payment reads also carry the Invoices tag: an invoice change reads the Payments list and detail again.
- A render error shows the group's `error.tsx` (`(app)`, `(checkout)`): Try again, and that money is not affected.
- The browser calls the backend same-origin at `/api/v1/…`; `next.config.ts` forwards it to `API_URL`, so the api needs
  no CORS. The rewrite is fixed at `next build`, so `API_URL` must be set when building; Turbo hashes `.env*` and
  these variables for the web build. Requests and responses are Zod schemas written from `apps/backend/api/openapi.yaml`
  in their feature's `schemas/` (`features/invoices/schemas/invoices.ts`), on shared blocks in `shared/schemas/api.ts`
  (base units, addresses, hashes, times); the types in `types/` are inferred from them. Every RTK Query endpoint
  checks its response (`responseSchema`) and its request body (`argSchema`): a response that breaks its schema is a
  failed request, shown like any other failure, and logged by endpoint and field, never by value; a body that breaks
  its schema is never sent. `openapi-typescript` is not used: it needs the TypeScript compiler API, which TypeScript 7
  does not have.
- `/l/<slug>` and `/pay/<token>` share the `(checkout)` group, whose layout mounts one public store.
  - Pay on a link reads the new invoice into it, then opens the checkout, so it renders at once.
- `/embed/<token>?layout=full|element&origin=…&theme=light|dark` (R-168) is `/pay/<token>` in a merchant's page.
  - `PayScreen` takes `embed`: the page is as tall as its content, never the screen.
  - An element drops the title, items, note and PDF. The footer adds a link that opens `/pay/<token>` in a new tab.
  - `features/pay/hooks/use-embed-messages.ts` posts `ready`, `resize` and `status` to `origin` only (D-117).
  - Links that would load another page in the frame open a new tab, or the top page for the way back.
  - The embed listens to no message from its page.
- Checkout `/pay/<token>` (R-45) sits outside the `(app)` group: no Privy, no sign-in, `noindex`. A malformed token
  (an on-chain id too, D-86) is a 404; a token the API does not know shows the 404 page. It reads the public
  `GET /v1/invoices/{payToken}` every 15 s (until settled, or closed with nothing confirming: `payFinal`) through a
  store whose requests carry no token (`providers/public-store-provider.tsx`). The browser recomputes the receive
  address from the terms with the factory and implementation built into the page (`features/pay/lib/receive-address.ts`,
  keccak256 from `@noble/hashes`) and shows no address on a mismatch. The terms'
  `invoiceId` must be keccak256 of the link's token (D-86). The terms include the option's fees, and fees over a tenth of
  the amount show no address, as `settle()` would refuse them (R-226). Token symbol and
  decimals come from `PAY_TOKENS` in the build, never the API; another token is refused, so enabling a token in the
  API also needs an entry there. The address and QR show only after the payer picks the network and presses Show
  address, with one line naming the exact token and network. A payer-chooses invoice (R-57) lists its `options`: until
  one has money the payer picks the network, then a token on it, with selects (`features/pay/components/option-picker.tsx`), and
  the page checks that option's terms with its own id, which must derive from the invoice id. Show address keeps the
  pick on the invoice (`PUT /v1/invoices/{payToken}/pick`), so the link opens on it and its address again; the URL
  carries no query. Session storage keeps a shown address for a reload in the same tab (R-68). Paid and settled come only from the API (D-29). It loads no
  third-party scripts ([money-safety.md](../backend/money-safety.md)).
- Pay with another token (D-123, R-236 to R-238), `features/pay/components/crosschain-pay.tsx`:
  - It shows on a live invoice whose Base USDC option is open and closes in 20 minutes or more.
  - The page computes that option's receive address from the terms (`crossChainTarget` in `features/pay/lib/crosschain.ts`).
  - Tokens, prices and quotes come from the api's `crosschain` routes, never from 1Click itself.
  - A deposit address shows only after `verifyQuote` passes (D-124):
    - 1Click's ed25519 signature, checked with WebCrypto against the key built into the page;
    - the signed request: that receive address, Base USDC, `EXACT_OUTPUT`, the amount due, the token and the refund address.
  - The address and amount shown are read from the signed answer, never from the api's own fields.
  - The amount shows rounded up at the price 1Click signed (R-244); 1Click refunds what the conversion doesn't take.
  - A slippage other than the api's 1% is refused: the extra it lets a payer send goes back to the refund address.
  - A reload shows the kept quote only for the token and refund address this tab asked with (session storage).
    - Without them the payer types the refund address again; Show address then gives the same open quote.
  - A test build's `NEXT_PUBLIC_ONECLICK_TEST_KEY` counts only when the page itself runs on loopback.
  - WebCrypto Ed25519 needs a current browser; an older one shows no address and says so.

## Feature dependencies

Features import each other only through the edges below; the edges form no cycle ([structure.md](structure.md)).
Add no new edge without listing it here.
A helper that several features use lives in `shared/` instead ([shared owners](structure.md#shared-owners)).

| Feature | Imports | For |
|---|---|---|
| activity | invoices | The invoice events and numbers its rows and toasts show |
| analytics | balances | How a USD figure under a cent reads (`usdFigure`) |
| api-keys | auth, profiles, stores | The in-place fresh sign-in; the permission names its scopes reuse (R-145); a merchant key's store |
| balances | prices | My assets values each token at its market price (R-178) |
| checkout | invoices, payments, stores | `ConfirmingStatus`; the payment schema, status words and the cache tag a new checkout refreshes; the stores a sale can belong to |
| invoices | balances, clients, profiles, stores | The token balance type; the client block an invoice copies (R-86) and the client search; the token switches and who pays the fees (R-136, D-122); the store a merchant invoice records, its return-link origins and the brand's schema (R-134, R-135) |
| jobs | clients, invoices, pay, stores | The client fields and search; the pay link's token pattern, invoice numbers and Send to client; the public page's backdrop and padding; the payee header |
| links | invoices, profiles, stores | `FeeSummary` and the pay link's token pattern; who pays a link's fees (D-122); the link's store and its payee header in the preview (R-140, R-142) |
| onboarding | auth, invoices, profiles, stores, transactions | Adding a passkey; the details step's invoice preview and the setup guide's first invoice; the profiles it makes, their billing details and tokens; the website; the setup guide's first payment |
| pay | invoices, links, stores | The public invoice read, `CheckStatus`, `InvoiceLines` and `PaymentAmountsNotice`; the public link read, Pay, the offer version pattern and the amount label (R-142); the payee header with the store's logo (R-135) |
| payments | invoices | The invoice purpose, document and money schemas, invoice numbers, `InvoiceLines`, `ConfirmingStatus` and the invoices cache tag |
| receive | balances | The balances type |
| send | auth, balances, profiles | The in-place fresh sign-in, two-step and Privy's chains; the balances type; profile names and roles |
| stores | profiles | The token list |
| team | auth, profiles, stores | The in-place fresh sign-in and the login email; roles, permissions and the profile list (R-139); the store names it offers |
| transactions | invoices, payments, profiles, send | The bell's invoice events (R-81), invoice numbers (R-109) and the ECB currencies (R-111); a payment's name in the bell; the statement's way back from billing details (R-113); the Sending rows (R-215) |
| webhooks | auth, invoices, stores | The in-place fresh sign-in; the invoice number; the store names |

- Payments owns the payment list, detail, problems, exports and reconciliation.
  - The link and store screens show their payments through it.
  - The Payments list sends its store, source, link and status filters to the API.

## Tests

Playwright for user tasks and money flows, Lighthouse for performance (D-10, R-11). Tests follow
[Which tests to keep](../workflow.md#which-tests-to-keep).
- `bun run e2e` runs deterministic browser tests without contacting Privy.
  - It also starts a stub api (`e2e/stub-api.mjs`) for the embed check and checkout sessions.
  - The build and the server both get the stub's `API_URL`, so no request reaches another api.
  - A request neither a test route nor the stub answers fails the run (`e2e/unmatched.ts`).
  - And the example merchant (`apps/example-merchant`), at an origin the stub lets frame a checkout (R-170).
- `bun run --cwd apps/web e2e:live` explicitly runs live sign-in tests using the configured test account.
- Live checks use `http://localhost:3000` and `API_URL`; stop existing servers first so verification runs the current source.
- CI has no test account and does not select live checks.
- The setup project signs in once and saves the session under ignored `test-results/`.
- Live spec files share that account and run sequentially to avoid Privy throttling.
Every run shares that account and the dev database, so its data must not pile up toward a profile cap (D-85).
Its invoices and requests close within 2 days, and Send to client is mocked.
A repeating invoice is stopped, and a job deleted, in the same test.
The api it starts has `API_USER_BURST=1000`: every test signs in as one user, so a person's limit would run out.
It also has `API_CODES_PER_HOUR=1000`: each run confirms it's you again, against the same database.
What is worth a test: [rules.md](rules.md).
