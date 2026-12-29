# Backend API rules

Routes: `apps/backend/api/openapi.yaml`; each module mounts its own in `internal/httpapi/<module>api/routes.go`.

## Contract first

- `apps/backend/api/openapi.yaml` (OpenAPI 3.1) describes every route except `/healthz`; change it before code.
  - `TestOpenAPINamesEveryRoute` fails on a route without its operation, or an operation without its route (R-150).
  - It reads each route from one literal `"METHOD /path"` on its `Handle` line, and fails on any other form.
- Go request and response types are written by hand in each module's `model.go` (`internal/httpapi/invoiceapi/model.go`).
- The web app's types are Zod schemas in `apps/web/src/features/*/schemas/` ([web architecture](../web/architecture.md)).
- Keep both equal to the spec.

## Routes

- Prefix `/v1` (except `/healthz`). An answer carries only the fields its readers use (D-104).
  - A field no reader uses is removed in `/v1`; the docs changelog lists it when it ships (D-91).
- Plural nouns, IDs in the path: `/v1/profiles/{profileId}/invoices`, `/v1/invoices/{payToken}`.
- `GET` reads and never changes state. `POST` creates or runs an action (`POST /v1/invoices/{payToken}/recheck`).
- `PUT` creates or replaces a whole editable resource (billing details).
- Invoice terms and ledger entries are immutable. Transfer and invoice statuses change through validated worker
  transitions. Clients cannot edit money records with `PUT` or `DELETE`.

## Requests and responses

- JSON fields in camelCase. Unknown fields are rejected. Bodies go through `http.MaxBytesReader` (1 MB).
- The server sets `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout` and `IdleTimeout`.
- Every answer carries `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
  - The PDFs and the store logo set their own cache rule.
- Money: decimal string in base units (`"5000000"`) next to `chainId` and `token` (contract address), as in R-19.
- Times: RFC 3339 in UTC. IDs and addresses: strings.
- Lists: `?limit=` (max 100) and `?cursor=`; response `{ "items": [...], "nextCursor": "…" }`.
- Invoices and activity also take `?state=`, the Payments list's D-114 states. Another value is 422.
  - The states are waiting | confirming | partially_paid | paid | overpaid | expired | canceled.
  - A deposit takes its payment's state.
  - The owner's invoice list and reads carry `state`, as payments do; the pay page's read doesn't.
  - A webhook's invoice also carries `wallet`.
- The owner's invoice, activity and transaction lists also take a filter and `?q=`.
  - Invoices and activity take `?status=` open | confirming | paid | settled | expired | canceled.
    A closed checkout (`closed`, R-77) counts as expired.
  - Transactions take `?direction=` in | out.
  - `?q=` is a search of 1–100 characters; blank or longer is 422.
  - Both narrow the list before paging, so `nextCursor` continues the filtered list.
  - A field matches when it contains `q` in any letter case. The fields per list are in openapi.yaml.
  - When `q` is a decimal number it also matches an amount equal to it in whole tokens.
    - A decimal is digits and one point; thousands commas are dropped.
    - The match is `amount = q × 10^decimals` in Postgres `numeric`: exact, never a float. `internal/search` parses it.

- Payment lists use the same status meanings and accept order reference, customer and requested-amount search.
- Payment search also matches the invoice number (`INV-0004`) and the main option's receive address.
- A whole transaction hash or receive address also finds a payment by its deposits, returns or any option.
- Paid filters include wallet-settled payments; settled narrows the set to money already in the wallet.
- Activity deposits use their payment's status, including unnumbered checkout attempts.
- Activity lists an invoice or request once numbered; a checkout session shows only its deposits.
- Activity orders invoices by creation time and deposits by block time.
  - A block time has whole seconds, so a deposit's time is never before its payment was made.
  - At the same time a deposit comes first.
  - Each part reads at most one page past the cursor, so a page never reads the whole history.
- A booked deposit has `merchantAmount` and `heldAmount`: the owner's and the payer's parts (D-114).
  - They add up to `amount`; both are null for an invoice and an unbooked deposit.
- Activity items name their payment: `purpose`, `documentKind`, `number`, `reference`, `clientName` and `title`.
- Payment receipts show observed amounts and uncredited amounts separately by used token and network.
- Each receipt's `held` is the booked money on that option still owed to the payer.

## First run

R-50 and D-53; the full schema is in openapi.yaml.

- `POST` and `GET /v1/me` return `onboardedAt`: null until the user makes or skips the first-run choice.
- The web app shows the choice while it is null.
- `POST /v1/me/onboarding` takes `{ "choices": [...] }`. An empty list is Skip.
  - `receive_and_send` is the personal profile every user has; `get_paid_by_clients` makes a freelancer profile.
  - `accept_business_payments` and `build_integration` make one merchant profile for either or both.
  - A missing or unknown choice is 422 `invalid_value`.
- One transaction locks the user row, makes the profiles and sets `onboarded_at`, so concurrent calls make them once.
  - Then each new profile gets its wallet through the signup path (R-31, R-32).
  - The first call answers 201. Later calls, with any choices, change nothing and answer 200 with the same `Me`.
- Later profiles come from `POST /v1/profiles`.
  - A user has at most 10 profiles, the personal one included: 422 above. Each makes a wallet the watcher scans.
- Names, titles, notes, client and billing fields refuse control and invisible format characters: 422.
  - Line breaks are allowed only in notes and addresses; zero-width joiners are allowed.
  - Sender, profile and billing names that read as Forwend are 422 too.
  - "Reads as Forwend" folds accents, spaces and look-alike letters, also of upper-case letters (R-122).
  - The letters come from Unicode's confusables (`profile/lookalikes.go`, made by `lookalikes_gen.go`). A few it lacks,
    such as small capitals, are added by hand. A symbol that looks like a letter counts both ways: as that letter
    (`℮` as e) and as a gap (`|`).
  - The pay page's Need help and the emails of a request without billing details say a typed sender name is not
    checked. The PDF shows the name without that note.
  - Billing details carry no note: they are the issuer's own legal details. The look-alike check keeps names from
    reading as Forwend.
- Onboarding counts toward the 10 profiles too.

## Developer mode

R-221, D-120; the full schema is in openapi.yaml. Owners and Admins turn it with the `tokens.write` permission.

- `PUT /v1/profiles/{profileId}/mode` takes `{"livemode": true|false}`; `false` is Developer mode, on the testnets.
  - `true` is 422 while no mainnet is switched on: the profile could take no payment then.
- `GET /v1/me` gives each profile's `livemode`.
  - A new profile starts in live mode when a mainnet is switched on, else in test mode.
- A signed-in request works in its profile's mode, as a key works in its own (R-156).
  - Lists, reads, owed, activity, transactions, exports, balances, token switches, keys and webhook endpoints show only that mode.
  - Another mode's invoice, payment, link, job, webhook endpoint or key is 404 until the mode is switched back.
  - A send already prepared finishes in any mode, so a signed transfer is always recorded.
  - New invoices, links, keys and webhook endpoints take the mode; an existing object keeps its own.
  - A send works only on a chain of the mode.

## Invoice fees

R-227, D-122; the full schema is in openapi.yaml.

- Each new invoice option gets a network fee and a platform fee in its contract terms.
  - A network's fee is a receiver deploy and settle at the chain's current fee cap, twice over, rounded up to 0.01 USD.
  - Every option carries the highest fee its networks quote, so one amount covers whichever network the client picks.
  - ETH/USD prices it on Base and Arbitrum; Tempo's gas unit and Arc's native USDC are already dollars.
  - A price older than its feed's heartbeat plus 10 minutes fails the read (`chain.EthUSD`).
  - So does one read while the L2 sequencer is down, or back for under an hour (`chain.SequencerUptime`).
  - The api and the worker read every chain's quote at start and every 5 minutes (`settlement.QuoteRefresh`).
    - They read all chains at once, so one slow chain holds back no other.
    - So that quote is there after a restart or a quiet hour, and a slow RPC doesn't stop a checkout.
  - One quote serves a chain's new invoices until the next read is done: 5 minutes 30 seconds (`settlement.QuoteAge`).
    - So a fee quote or a create reads no RPC while those reads work, and answers at once.
    - The fee pays for a settle days later, so a quote minutes old prices it as well as a new one.
  - A read that fails falls back on the chain's last quote for an hour (`settlement.QuoteStale`).
  - A quote or create that must read prices all its networks at once, each within 3 seconds.
  - A quote over 5.00 USD (`settlement.NetworkFeeMax`) is a lying RPC or feed and is refused.
  - The platform fee is `PLATFORM_FEE_BPS` (0 to 500) of the price, within `PLATFORM_FEE_MIN_USD` and `PLATFORM_FEE_CAP_USD`.
    - Unset, the rate is 0 and there is no cap. The api and the worker read the same values.
- `feesPaidBy` is `owner` (deducted at settlement) or `client` (added on top of the price).
  - The profile's choice applies unless an invoice, checkout session or link says otherwise.
  - `PUT /v1/profiles/{profileId}/fees` takes `{"feesPaidBy": "owner"|"client"}`, with `billing.write`. `GET /v1/me` gives it.
  - When the client pays, `amount` is the price plus the fees and the lines add up to the price.
  - A retainer's later months keep its first invoice's choice.
- Fees past a tenth of the amount, as `settle()` refuses them, make the create 422: the price is too small.
- A chain whose fee can't be priced makes the create 503 `network_fee_unavailable`; the same request can try again.
  - A payer-chooses invoice leaves out such a network, and one whose own fee its price can't carry, as an unscanned one.
  - The highest fee is taken over the networks left. It fails only when no network is left.
- `GET /v1/profiles/{profileId}/fees` takes a price as a create does (`chainId`, `token` and `amount`, or `amountUsd`).
  - It gives each option's `decimals`, `price`, `networkFee` and `platformFee`, so a form shows them.
  - `feesPaidBy` prices it as an invoice with that choice: a client's fees on top let a smaller price carry them.
  - `storeId` keeps a merchant store's tokens, as the create does; the first store serves when none is named.
  - It leaves out networks and takes the highest fee as the create does.
  - The invoice gets its own quote when it is made.

## Notifications

R-80, D-65; the full schema is in openapi.yaml. The owner's alone (`notifications`, D-93).

- `GET` and `PUT /v1/profiles/{profileId}/notifications`: `{email, address}`. `PUT` takes `{"email": true|false}` only.
  - The address is the account's verified login email (email account, else Google).
  - It is read from Privy once on `POST /v1/me` and kept in `users.login_email`.
  - `''` means the account has none, so it is not read again.
  - A request can never set it, so nobody can point another person's notifications at an inbox.
- A new merchant profile starts with email off; a new personal or freelancer profile starts with it on.
- The ledger and the signer queue `invoice.paid`, `invoice.held` and `invoice.settled` in `outbox_events` (`internal/outbox`).
  - They queue it in the transaction that makes the change.
  - `invoice.held` carries the amount newly held; `invoice.settled` what reached the wallet, less any fees.
  - `invoice.settled` sends no email: the paid email usually came minutes before.
    - The bell still lists it.
- The worker sends them through Resend (`internal/notify`), one at a time with `FOR UPDATE SKIP LOCKED`, at most 20 a round.
  - The Idempotency-Key is `forwend-<invoiceId>-<eventId>-<hash of the address and the message>`.
  - A failed send is retried after 1 min doubling to 1 h, and given up after 10 tries.
  - A failed send ends that round, except when Resend refused the message as sent (400 or 422, such as a bad address).
    Then the round goes on, so one bad address can't hold up the other emails (R-115).
  - An event that can't be read or rendered counts as a failed try too, and the round goes on.
- The watcher queues `wallet.outflow` when money leaves a profile wallet with no approved send (D-49).
  - It goes to the owner whatever the email setting: it may be a theft.
- The signer queues `settlement.waiting` while the daily settle cap holds paid money back: one email a day per user.
- Email off or no address: the event is marked done and nothing is sent.
- Without `RESEND_API_KEY` the worker sends nothing and events wait.
  - `scripts/with-env.sh` gives the key to the worker and the api (Confirm it's you codes).
- `PUT /v1/invoices/{payToken}/payer-email` (R-82, D-68, public like the checkout) sets the payer's address for this invoice's receipt.
  - It is kept on the main row, trimmed and lowercased.
  - It is checked like a client email: plain text, exactly one address, else 422.
  - It changes until the receipt is sent, then 409 `receipt_sent`.
  - The ledger queues one `invoice.receipt` when the invoice becomes paid; a unique index keeps one per invoice.
  - An address given after that queues it at once.
  - The worker sends it to that address whatever the owner's setting: the amount, payee, transaction and receipt PDF.
  - Limited per invoice (3, then one per 10 s) and for everyone together (20, then 5 a second).
  - Per IP belongs to the edge (Q-8).
  - The limit for everyone is spent only when the receipt goes out now (R-117).
  - A bad body or an unknown link answers before it, so junk can't block Send to client, which shares it.
- `PUT /v1/invoices/{payToken}/pick` (R-57, public like the checkout) keeps the option the payer showed the address for.
  - It is kept on the main row's `picked_id`, so the pay link opens on it again. The pay page's read returns it as `pickedOptionId`.
  - It decides nothing: payments that add up to a tenth of the amount, at most 1.00 USD, still make an option the invoice's
    (R-56, R-119).
  - It is refused once an option is chosen, or a payment that can choose one is seen; dust doesn't stop it.
  - A changed pick adds one `payer.option_picked` row to the history; the same pick again adds none.
  - An id that isn't one of the invoice's options is 422, and so is any pick on a Fixed invoice.
  - Once money is seen on any option it is 409 `pick_locked`.
  - It locks the options, then the main row, as cancel and the ledger do.
  - Limited per invoice (10, then one per 5 s); per IP belongs to the edge (Q-8).
- Cross-chain payment (D-123, `invoice/crosschain.go`, public like the checkout): NEAR Intents 1Click converts a token
  on another chain into exactly what is due on the invoice's Base USDC option.
  - Only a live invoice with an open Base USDC option that closes in 20 minutes or more; otherwise 422
    `crosschain_unavailable` with the reason. A payment still confirming refuses it too: what is due isn't known.
  - `GET .../crosschain/tokens` (R-232): 1Click's tokens from `intents_tokens`, without memo chains, Bitcoin (D-127), unpriced tokens,
    Base USDC or the invoice's other direct options; stablecoins first. Each has an `estimate` at its listed price.
    - The `estimate` adds 1Click's 1% slippage, as a price's `amountIn` does (R-244).
    - A token 1Click marks deprecated in its symbol, as `USDC(DEPRECATED)`, is left out, as left-out chains are.
      - The worker never stores it, so it can't be priced or quoted either.
    - A token whose last check 1Click answered "No liquidity" is left out until a check is answered (R-245).
      - Only the worker's check counts. A payer's refusal makes the worker check that token next.
      - The payer's amount alone may be the reason, so it never hides the token from other payers.
    - A payer's price or quote 1Click refuses for no liquidity is 422 `no_liquidity`: the token's, not the refund address's.
    - Each has the `minimum` 1Click last needed from it, in Base USDC base units, or null (D-126).
    - The worker checks each token with a dry quote for 0.01 USDC, one every 5 seconds, each at most once an hour.
    - A payer's price or quote refused with a minimum updates it at once. 1Click names some minimums in dollars; they count 1:1.
    - A named minimum is asked again at that amount, up to three asks in all: a higher limit can sit behind it.
    - A refusal naming no minimum keeps the token's minimum, or the one this round named, and is logged.
    - A check 1Click can't answer keeps it too and waits 2 minutes. Either way the next token follows.
    - Each has a `coingeckoId`: the token's CoinGecko id, as `usd-coin`, or null when 1Click names none (R-250).
      - The id only lets the web pick a logo file it ships; the api stores and serves no image.
  - `GET .../crosschain/price?originAsset=` (R-232): a dry quote, kept 30 s per token and amount in each replica.
    - It answers `amountIn`, `minAmountIn`, `amountInUsd`, `amountOutUsd`, `refundFee` and `timeEstimate`.
    - `amountInUsd` and `amountOutUsd` are at 1Click's prices; the pay page's fee comes from them (R-244).
  - `POST .../crosschain/quotes` (R-231, R-233): a quote with a deposit address, kept in `crosschain_quotes`.
    - It answers `quoteId`, `shownUntil` and `signed`. The pay page reads the deposit address and amounts from `signed`.
    - It is `EXACT_OUTPUT` to the Base option's receive address, refunds go to the payer's `refundTo`.
    - Its deadline is the earlier of an hour and 10 minutes before the close; its price shows for 15 minutes (D-125).
      - A slow chain's (`intents.SlowChains`) is two hours. Its token is listed only while that leaves 90 minutes.
    - It is kept only when 1Click's signature and the signed fields check out (D-124); otherwise 503
      `provider_unavailable`, and an `ALERT` is logged.
      - So is a quote signed over 15 minutes ago, or whose address takes deposits for under an hour more.
    - A refusal naming `refundTo` is 422 `invalid_value`; another is 422 `quote_refused`, which blames no address.
      - Each refusal is logged at Warn with 1Click's first 200 characters, so a reworded message shows.
    - The same token, refund address and amount get the open quote back while 5 minutes of its window are left.
    - Twenty quotes an invoice an hour (429 `too_many_quotes`); a quote 1Click is converting makes it 409 `pick_locked`.
      - So does a short deposit 1Click holds (`INCOMPLETE_DEPOSIT`): the rest may still convert it.
      - A delivered quote counts until its Base deposit came in. Any quote stops an hour past its deadline or deposit.
    - A route's minimum above the amount is 422 `below_minimum`, whose error also carries `minimum`.
    - It keeps the Base option as the payer's pick (R-57), except with `preview: true` from the owner's preview (R-125).
  - The worker reads each quote's 1Click status (R-234, `invoice/crosschain_track.go`).
    - Every 10 s while converting, 30 s in its price window, then 5 minutes until an hour past its deadline.
    - Then every 30 minutes until 1Click's own address deadline, `quote.deadline` in the signed answer (`address_deadline`).
    - A seen deposit is read until it ends, past its deadline too, every 2 minutes.
    - A failed read is tried again a minute later, and hourly once the quote would have ended: only an answer ends it.
    - An unpaid quote still unread a week past its address deadline stops, with an `ALERT`: 1Click refunded any deposit.
      - A status 1Click names that the code doesn't know logs an `ALERT` at each read.
    - A round reads up to 64 quotes, 8 at once, each answer within 5 s; deposits 1Click saw go first.
    - After a conversion, every 2 minutes for an hour: 1Click refunds the unused slippage afterwards.
    - History: `crosschain.deposit_seen`, `crosschain.converted`, `crosschain.refunded`, `crosschain.failed`.
      - Each once. In a webhook, its `txHash` is a Base transaction; the payer's chain's own is in `crossChain`.
    - A seen deposit moves the pick to the Base option. While it converts, pick and cancel are 409 and edit is refused.
    - A delivery of another amount than the quote logs an `ALERT`.
  - Reads (R-235): the invoice's own reads, the payment's read and webhooks carry `crossChain`.
    - It is the newest quote 1Click saw a deposit for, else the newest: status, what was sent and refunded, both chains'
      transactions and the signed answer.
    - The owner's invoice read carries only `blockchain`, `symbol`, `decimals`, `amountIn`, `deposited` and `status`.
    - The pay page's read has no `provider`, `depositAddress`, `minAmountIn`, `amountOut`, `refundReason`, `createdAt`
      or destination `explorerUrl`.
    - The payments list fills it only while the deposit pays the payment (converting or converted), so it can tag it.
      - Not once money on another option was booked first: 1Click's USDC is then held for the payer.
    - The receipt PDF, the owner's paid email and the payer's receipt email name what was paid with.
      - Only for a quote on the option the money was booked on.
    - A movement of a Base transfer 1Click made carries `paidWith`; the CSV adds "Paid with" and "Paid with
      transaction".
  - A profile turns it off with `crossChain: false` on `PUT /v1/profiles/{profileId}/tokens` (R-240); `GET` returns it.
    - Off, new quotes for its invoices, links and checkouts are 422 `crosschain_unavailable`; an open quote finishes.
    - `crossChainOn` on the pay page's invoice read tells the page whether to offer it.
  - The api's `CROSSCHAIN_OFF=1` turns new quotes off for every profile: 422 `crosschain_unavailable`, `crossChainOn` false.
    - The worker still reads open quotes. Webhooks carry the profile's own switch.
- Payment reminders (R-96): `invoice.QueueReminders` queues `invoice.reminder` rows.
  - It runs on the worker's loop beside the chain rounds, at the same interval.
  - Steps: `before` 3 days before the due date, `due` on it, `after` 7 days after, in UTC days.
  - Only the latest step whose day has come is queued, once per invoice and step (a unique index on the step).
  - They fit in what is left of the client email cap (R-116), earliest due first; the rest wait for room.
  - It needs reminders on and not stopped, a client email, and the `open` status filter.
  - At delivery the worker checks the same again, and that something is left; otherwise it sends nothing.
  - The email names the issuer, number, what is left and the due date, with the pay page and `invoice.pdf`.
  - Reply-To is the issuer's billing email. The footer links `/reminders/<token>`.
  - `List-Unsubscribe` and `List-Unsubscribe-Post` headers point at the stop route (RFC 8058).
- Scope change emails (R-107): a proposed change queues one `job.change` row with the job and the change's key.
  - It goes to the email the client typed accepting the job, whatever the owner's setting.
  - It names the issuer, the job, the change, its amount and days to pay, with a button to `/w/<token>`.
  - Reply-To is the issuer's billing email.
  - The Idempotency-Key starts `forwend-job-<jobId>`.
  - At delivery a change withdrawn or accepted sends nothing.
  - In any 24 hours a job queues at most 5 (withdrawn changes count too), within the client email cap (R-116).
  - Past a cap the change is still added, and the owner's read has `clientEmailed: false` for it.
- Retainers (R-98): `invoice.MakeRetainerInvoices` makes a running retainer's next invoice.
  - It runs on the worker's loop beside the chain rounds, at the same interval.
  - Each later month is due on the first due date's day, or the month's last day when it is shorter.
  - A retainer started from Revise replaces the old invoice only once; later months never repeat that action.
  - It is made 7 UTC days before that due date, from the stored request, with its own number and receive address.
  - A month whose due date passed unmade is skipped: a past first due date or an outage sends no late invoices.
  - Its checkout stays open to the end of the 60th day after the due date (D-80).
  - It has reminders on when the first invoice was created with them, unless the client stopped them on any month.
  - In the same transaction it queues one `invoice.sent` row, so the client gets it as from Send to client.
  - That send counts toward the client email cap (R-116); past it the month is made without its email.
  - One month per retainer per round; a stop that lands first makes nothing (a row lock on the retainer).
  - A month that fails waits 1 min, doubling to 1 h, before its next try; a month made clears the wait.
  - The third failure in a row queues one `retainer.failed` email to the owner, whatever the email setting.
- Client email cap (R-116): a user's profiles queue at most 20 emails to clients in any 24 hours, all kinds together.
  - It counts `invoice.sent` (Send to client and retainer months), `invoice.reminder` and `job.change` rows.
  - `outbox.ClientEmailsLeft` counts them under a lock on the user's row, so two profiles can't both pass it.
  - It keeps one account from mailing strangers in bulk, and Resend's shared daily budget (D-65) for money emails.
- The owner's Send to client (R-94) goes to the invoice's client email whatever the owner's setting.
  - It names the issuer, number, amount and due date, and links the pay page and `invoice.pdf`.
  - A payer-chooses invoice shows USD.
  - Its Reply-To is the issuer's billing email, so a reply reaches the owner.
- A new account's welcome (R-84) is one `account.welcome` row for the user.
  - `POST /v1/me` queues it in the statement that first stores a non-empty login email.
  - Only accounts marked `users.welcome` get one; a unique index keeps one per user.
  - The worker sends it whatever the profile setting.
  - Its Idempotency-Key is `forwend-user-<userId>-<eventId>-<address hash>`.
- Every email has an HTML part from one layout and a plain text part built from the same content, with the same links.
  - The layout is `internal/notify/layout.html.tmpl`, run by `html/template`, so typed names are escaped.
  - The parts: the header image (`PUBLIC_WEB_URL/email/header.jpg`), a test-mode band, "Hi <name>,", short paragraphs.
  - The amount follows the first paragraph. Then a details table, a note, one button and an optional link such as the PDF.
  - The greeting names the invoice's client on invoice and reminder emails, and the accepting name on change emails.
  - It ends with "Best, The Forwend team".
  - The footer shows `SUPPORT_EMAIL` when set, says why it was sent, links email settings on owner emails, and shows
    `EMAIL_POSTAL_ADDRESS` when set.
  - Tables, inline styles and a dark-mode block; no scripts or tracking pixels.
  - The header is the one remote file. Its `alt` is "Forwend", so the email reads with images off.
  - A test checks that the header file is in `apps/web/public`; the look is in [DESIGN.md](../web/DESIGN.md#emails).
- `GET /v1/profiles/{profileId}/events?limit=` (R-81, at most 50): the same events for the bell, newest first.
  - Each has the document number when present, the option's chain, symbol and decimals, and the amount.
  - The amount is what was newly held for `invoice.held`, and what reached the wallet, less any fees, for `invoice.settled`.
- Events include the title; document-free checkout events have `number: null` and open payment details.
- Invoice and request events carry their document number.
- An owner email about a checkout opens Payments; the payer's receipt links stay public.

## Billing details

R-43; the full schema is in openapi.yaml. Members reach it with `billing.read` and `billing.write` (D-93).

- `PUT /v1/profiles/{profileId}/billing-details` creates or replaces them and answers 200 with what was saved.
  - The fields and their limits are `BillingDetailsRequest` in [openapi.yaml](../../apps/backend/api/openapi.yaml).
  - All but `taxId` are required, so an invoice or PDF always has a full issuer block.
  - A `taxId` left out or empty means none and is returned as null. Every field is replaced.
  - A missing or broken field is 422 `invalid_value`.
  - No Idempotency-Key: the same body sent twice saves the same details.
- `GET` returns the same fields; 404 `billing_details_not_found` until the first `PUT`.
- The invoice insert copies the details into the invoice as `issuer`, in the statement that takes the number.
  - So the copy is the details at that moment. Editing them later changes no invoice.
  - A profile without details gives `issuer: null`.

## Clients

R-86; the full schema is in openapi.yaml. Members reach it with `clients.read` and `clients.write` (D-93).

- `GET /v1/profiles/{profileId}/clients` lists one page of the saved clients by name, then id (R-177).
  - `limit` is 1 to 100, 50 by default; `cursor` is the last page's `nextCursor`, null on the last page.
  - `q` searches the name, the email and the tax ID in any letter case, as the jobs search does.
  - A profile holds at most 1000 clients.
- `GET /v1/profiles/{profileId}/clients/{clientId}` reads one client; another profile's or an unknown id is 404 `client_not_found`.
  - It has the list's fields plus `updatedAt`, which the client page shows.
- `PUT /v1/profiles/{profileId}/clients/{clientId}` creates or replaces one and answers 204.
  - The caller picks the id (a lowercase UUID), so no Idempotency-Key is needed.
  - The same body sent twice saves one client.
  - The fields and their limits are `ClientRequest` in [openapi.yaml](../../apps/backend/api/openapi.yaml). Only `name` is required.
  - `reference` is the client's PO number or reference that New invoice fills in (R-90).
  - Empty means none and comes back as null.
  - The 1001st client is 422; an id that belongs to another profile is 404 `client_not_found`.
- A saved client also takes `reminders` (R-97): New invoice starts with payment reminders on for it. False when left
  out.
- `DELETE /v1/profiles/{profileId}/clients/{clientId}` answers 204, or 404 `client_not_found`.
- An invoice holds no link to a saved client: the web copies the client's details into the create request, so editing
  or deleting a client changes no invoice.

## Networks and tokens

R-136; the full schema is in openapi.yaml. Members reach it with `tokens.read` and `tokens.write` (D-93).

- An enabled token is on for a profile until the owner turns it off.
- `GET /v1/profiles/{profileId}/tokens` lists the enabled tokens with `on` and `network`, by chain id, and `crossChain`.
  - API keys read it with `tokens.read`, so it keeps `network`; the web names a chain from its id.
- `PUT /v1/profiles/{profileId}/tokens` takes `{"off": [{chainId, token}]}` and replaces the list.
  - An unknown or disabled token is 422. Each available mode keeps at least one token on; otherwise nothing changes.
  - It also takes `crossChain` (R-240). A part left out stays as it is; a body with neither is 422.
  - It answers the list and `crossChain` as saved, each token without `network`.
- A store's `tokensOff` combines with its profile preferences, keeping one token on per available mode.
  - Profile changes that would leave any store without a token in a mode are refused.
  - Reads list only enabled tokens. Saving preserves preferences for unavailable tokens.
  - Store edits without `tokens.write` leave all token restrictions unchanged.
- Create leaves out the tokens off for the profile or its store; a fixed token that is off is 422.
  - Nothing left is 422 too.
  - A fixed retainer's later month keeps its token; a payer-chooses month offers what is on then.
  - A later month keeps the first month's mode (R-156).
  - An invoice already made keeps its options.

## Prices

R-178, D-115; the full schema is in openapi.yaml.

- `GET /v1/prices` lists each enabled token's `chainId`, `token` and CoinGecko USD price, by chain id.
  - Prices are the same for everyone, so any signed-in user reads them; the route has no profile.
  - A secret API key answers 401.
- A token's coin comes from its symbol (`internal/price`); a symbol without a coin has no price.
  - A test token has its mainnet coin's price.
- `usd` is CoinGecko's latest decimal text, kept as `numeric`, however old.
  - It is null without a price, never 1 in its place.
- The api only reads `coin_prices`; the worker keeps it ([architecture](architecture.md#processes)).
- The prices are for display only: invoice amounts, the ledger, records and exports never read them.

## Analytics

R-266, D-131; the full schema is in openapi.yaml.

- `GET /v1/profiles/{profileId}/analytics` answers for one profile, or with `storeId` for one of its stores.
  - It needs `invoices.read`, so a key reads it too. A store's member or key gets only its own stores.
  - A store out of the caller's reach answers zeros, as the payments list answers no rows.
- `GET /v1/analytics?livemode=` adds up every profile the signed-in person can read in that mode.
  - A secret API key answers 401. `stores` and `links` are empty.
- `range` is required: `1w` is 7 days, `1m` 30 days, `3m` 13 weeks and `1y` 12 calendar months, today included.
  - Days are in UTC. `series` has a point for each day, week or month.
  - The period before has the same length. For `1y` it is the same dates a year earlier.
- The api computes every figure, change, share and sum; a client only formats them.
  - USD is a decimal cut to the cent, at the latest market price. It is null when a token in the sum has no price.
  - Shares, changes and the paid rate are integers in basis points; null means there is nothing to compare with.
  - Each row of a split has its own `changeBasisPoints`, from the same row of the period before.
- `busy` counts the period's payments by weekday (1 is Monday) and two hours of the day, the busiest first.
  - `timeZone` is an IANA name and places them; without it they are in UTC. An unknown name is 422.
  - Sums are kept by whole UTC hours, so a zone at a half hour is up to 30 minutes off.
  - The period's days stay UTC. Payments by AI agents are not in `busy`: no customer picked their time.
- Reads use daily and hourly sums only ([data model](architecture.md#data-model)), so the cost doesn't grow with payments.

## Service status

- `GET /v1/status` is the health of each Forwend service, for anyone and with no key (R-262).
  - The answer is `{status, updatedAt, components}`; each component has `id`, `name` and `status`.
  - A status is `operational`, `degraded`, `outage` or `off`: off is a service this deployment doesn't run.
  - The overall `status` is the worst component that is not off.
  - It names states only, never an error, a host or a key.
- Components, in this order, each judged by what it records:

| `id` | Judged by |
|---|---|
| `api` | The database answers. Without it every component is an outage. |
| `payment_detection` | Each enabled network's last watcher scan, in `networks`; a halted network is an outage. Live networks decide its status; test networks decide only where no live one is on. |
| `settlement` | The signer's heartbeat: its loop runs, not that every settle succeeds. |
| `agent_payments` | Off without `X402_FACILITATOR_URL`; otherwise the facilitator's supported list, kept 10 minutes. |
| `cross_chain` | Off with `CROSSCHAIN_OFF`; otherwise the age of the 1Click token list: 30 minutes, then 2 hours. |
| `webhooks` | Off without `WEBHOOK_SECRET_KEY`; otherwise the sender's heartbeat. |
| `email` | Off without the worker's email beat: a worker without a Resend key clears it. Degraded while an email is 15 minutes late. |
| `prices` | Operational with CoinGecko prices under an hour old, degraded otherwise: prices only label amounts. |

- A heartbeat is a service's last finished round, written at most every 15 s.
  - Up to 2 minutes old is operational, up to 10 is degraded, then an outage; none is an outage.
  - A network's last scan follows the same rule.
- Each api process reads the services at most every 15 s and answers `Cache-Control: public, max-age=15`.
  - The read runs apart from the request that starts it, with its own 15 s limit.
  - So a caller who leaves mid-read can't leave a false outage for everyone.

## Stores

R-134; the full schema is in openapi.yaml. Members reach it with `stores.read` and `stores.write` (D-93).

- A merchant profile's stores (D-30). The first is made with the profile, named after it (a database trigger).
- `GET /v1/profiles/{profileId}/stores` lists them, the first first; a personal or freelancer profile has none.
- `GET /v1/profiles/{profileId}/stores/{storeId}` reads one store; an unknown id or one outside a scoped member's stores is 404 `store_not_found`.
- `PUT /v1/profiles/{profileId}/stores/{storeId}` creates or replaces one by a lowercase UUID the caller picks.
  - It answers 204; the 21st store is 422.
  - `name` (1–64 characters on one line, not naming Forwend) and `defaultExpiresIn` (900–31536000 seconds) are required.
  - `allowedOrigins`: up to 20 https origins without a path, query or fragment.
  - The host is a hostname of letters, digits, hyphens and dots, with an optional port: no `*`, since an origin can frame.
  - Origins are kept in lower case without the default port, and repeats count once.
  - An http origin on `localhost` or `127.0.0.1` is also taken, for test mode (R-168).
  - Return links stay https only, so a loopback origin never allows one.
  - A personal or freelancer profile is 409 `not_merchant`; another profile's store id is 404 `store_not_found`.
- The store id is the project ID: public, with no authority (D-31). Stores have no delete: invoices point at them.
- Branding (R-135): `brandColor` is `#rrggbb` (kept in lower case) or empty for none; stores read back `logoAt`.
  - `PUT .../stores/{storeId}/logo` takes the image itself as the body: a PNG or JPEG.
  - It is at most 1 MB and 1024 pixels a side; anything else is 422.
  - The API keeps an 8-bit PNG it encodes from the pixels, so nothing else the upload carried is served.
  - `DELETE .../stores/{storeId}/logo` removes it; both answer 204.
  - `GET /v1/stores/{storeId}/logo.png` is public, with `Content-Security-Policy: default-src 'none'` and an ETag.
  - Without a logo it is 404 `logo_not_found`.
  - The public invoice read has `brand` `{storeId, color, logoAt}`; null without a store. The owner reads leave it out.
  - The invoice and receipt PDFs show the logo in place of Forwend's mark and the color on the header rule.

## Team

R-139, D-93; the full schema is in openapi.yaml. A merchant profile's members and invites (`internal/team`).

- On a personal or freelancer profile, inviting, changing a role, removing and leaving are 409 `not_merchant`.
- Invites, accepts, role changes and removals lock the profile row, so on one team they happen one after another.
  - Invites and role grants recheck the acting user under that lock; a demoted member cannot complete a pending grant (R-175).

- `GET /v1/profiles/{profileId}/members` (`team`): the owner first, then the members, and the open invites newest first.
  - A member has `memberId`, `email` (the account's login email, null without one), `role` and `stores`.
  - An Admin's and the owner's `stores` are empty: they reach every store.
  - An invite has `inviteId`, `email`, `role`, `stores` and `expiresAt`.
- `POST /v1/profiles/{profileId}/invites` (`team`, fresh sign-in) takes `{email, role, stores}` and answers 201.
  - The answer is `{email}`: the address as kept, trimmed and in lower case, for the web's toast.
  - `role` is admin, developer or finance. A Developer or Finance member needs one store or more; an Admin none.
  - The email is checked like a client email. An address already on the team is 409 `already_on_team`.
  - Under the profile lock the inviter's `team` permission is checked again, so a member removed meanwhile sends nothing.
  - A new invite to the same address revokes the open one.
  - It counts toward the client email cap (R-116); past it the answer is 429 with `Retry-After`.
- The invite's link token is 32 random bytes in hex. `profile_invites` keeps only its SHA-256.
  - The `team.invite` outbox row carries the token for the email to `/invite/<token>`.
  - The worker drops the token from the row once the email is sent, skipped or given up.
  - A revoked, accepted or expired invite sends nothing. Reply-To is the inviter's login email.
- `DELETE /v1/profiles/{profileId}/invites/{inviteId}` (`team`) revokes an open invite: 204, else 404 `invite_not_found`.
- `PUT /v1/profiles/{profileId}/members/{memberId}` (`team`, fresh sign-in) takes `{role, stores}` and answers 200 with `{}`.
  - An Admin given another role gets `{toRoll}`: what they could still use, as below.
- `DELETE /v1/profiles/{profileId}/members/{memberId}` (`team`) takes a member off the team: 200 with `toRoll`.
  - `toRoll.keys`: the API keys they made that still work (`keyId`, `name`, `last4`).
  - `toRoll.webhooks`: for a former Admin, every webhook endpoint, whose secret they could reveal (`endpointId`, `url`).
  - The web lists them and sends the owner to Developers to roll them (D-93).
- `POST /v1/profiles/{profileId}/leave` (`team.leave`) takes the signed-in member off the team: 204.
  - Removing a member, leaving, or a change away from Admin revokes the open invites that member sent.
  - The owner is an Admin for good: changing, removing or leaving as the owner is 422.
  - An unknown member is 404 `member_not_found`.
- `GET /v1/invites/{token}` (signed in): `{profileName, email, role, expiresAt}` for any user who has the link.
- `POST /v1/invites/{token}/accept` (signed in) puts the user on the team and answers `{profileId}`.
  - The user's verified login email, read from Privy, must be the invited address; else 403 `invite_for_another_email`.
  - Accepting also marks the first run done.
  - A used, revoked, expired or unknown invite is 404 `invite_not_found`, on both routes.
  - The owner, or a member already, is 409 `already_on_team`.

## Checkout sessions and payments

- `POST /v1/profiles/{profileId}/checkout-sessions` needs `invoices.write`, an Idempotency-Key, explicit `storeId` and exact `amountUsd`.
- Optional `items` contain description, quantity and USD unit price; their exact sum must equal `amountUsd`.
- `reference` identifies the merchant's order; it never changes after creation.
- Optional customer name and email do not create a billing document or require a saved client.
- Exact retries return the original session, including concurrent retries that fill the last creation slot.
- Changed prices, items, references, stores or key modes conflict; current store settings do not alter a retry.
- Create answers `sessionId` and a `payment`: its label, status, network, `closesAt` and `hostedUrl`.
  - `payment.payToken` is the last part of `hostedUrl`: the token `@forwend/js` and `@forwend/react` take.
- `GET /v1/profiles/{profileId}/checkout-sessions` and `/{sessionId}` read checkout attempts without document-number restrictions.
  - `/{sessionId}` answers only `payment.paymentStatus` and `payment.reference`: what a shop checks before it ships.
  - The full payment is `GET .../payments/{paymentId}`, with the session ID as payment ID.
  - A list item has the session `status`, `open`, `complete` or `expired`, and the whole payment.
- `POST /v1/profiles/{profileId}/checkout-sessions/{sessionId}/expire` closes an open attempt without observed money.
- Expiring cancels collection: `paymentStatus` and webhook names stay `canceled`, while the payment `state` reads `expired`.
- Expire answers 204, also when repeated; seen payments refuse expiration with 409 `checkout_not_expirable`.
- `GET /v1/profiles/{profileId}/payments` and `/{paymentId}` read every workflow, including unnumbered attempts.
- Lists accept `limit`, opaque `cursor` and `storeId`; creation time and ID provide stable pagination.
- Payment and checkout reads honor tenant, role, assigned stores, key scopes and key mode.
- Send to client refuses a document-free checkout; payment notifications about it open its hosted page.
- Public checkout shows item snapshots using the main option's trusted token decimals, independent of the chosen payment option.

### Payment operations

- Payment lists accept `linkId`, `source`, `storeId`, `status`, `paymentStatus`, `settlementStatus` and `refundStatus`; filters intersect permitted stores and key mode.
  - They also accept `state`, `wallet` and an exact `reference`; movements, reconciliation, attention and CSV take the same filters.
- Payment reads add `state` and `wallet` (D-114); raw statuses keep their values for compatibility.
  - `state`: `waiting`, `confirming`, `partially_paid`, `paid`, `overpaid`, `expired` or `canceled`.
  - Confirming includes a payment credited in full that waits for the balance check at the confirmed head (D-45).
  - Its raw `paymentStatus` can stay `partially_paid` there, since the database allows no way back to `detected`.
  - The same case sets `confirming` and matches `status=confirming` on payment, invoice and activity lists.
  - Overpaid is paid with money held for the payer on any option: extra, late or on another option.
  - `amounts` describe only the current option; detail receipts show held money on every used option.
  - `wallet`: `none` before paid, `pending`, `in_wallet` once settled, `delayed` or `refused`.
  - Delayed means the settle waits for a retry, the daily limit or an unresolved transaction.
- A list row carries only what a payments row shows; the web polls the list.
  - `crossChain` is true while a NEAR Intents deposit pays it.
  - It has `customerName` and `customerEmail`; the detail has `customer` instead.
- Payment detail adds `items` in the main option's base units.
- Payment reads include canonical symbol, decimals, option ID, option count and whether an option has been locked.
- Token metadata follows the stored chain and contract, including tokens disabled after the payment was created.
- An invoice read's `amounts` include `reconciliationStatus`: `verified`, `pending` booking, or `review` for evidence an operator must check.
- `unreconciled` blocks unsafe financial actions during pending verification or manual review.
- Movements awaiting booking remain pending; unexplained balances, refused outflows and policy exceptions require review.
- Other-asset recovery records remain distinct from accepted-token reconciliation.
- The owner page groups option verification into one notice; token-specific returns remain separate.
- Customer checkout and receipt PDFs distinguish pending verification from manual review without changing payment truth.
- Sources are `invoice`, `request`, `payment_link` and direct `checkout`; source differs from the attached document kind.
- List cursors use immutable creation time and payment ID, including unpaid attempts.
- Payment detail adds customer, metadata, items, options and problems.
  - Each option has its fees, settlement intent, returns and at most 100 deposits.
  - Each option's `amounts` has its merchant payable, settled and returned amounts.
- `GET /v1/profiles/{profileId}/payments/attention` returns payment problems separately from financial truth.
  - An attention problem has `code`, `reason`, `amount` and `asset`.
  - A detail problem adds `action` and the option, endpoint and event it names.
- Ordinary confirmation and historical verification suggest waiting; conflicting evidence requires review.
- Partial payments suggest sharing checkout only while open and reconciled; held funds never imply an initiated refund.
- A `held_funds` problem's `reason` uses the `invoice.held` names: `overpaid`, `late`, `expired`, `canceled`, `other_option`.
  - It is the ledger's reason for the money held since the last reopen.
  - It is null when those holds have several reasons, or don't add up to what is held now.
  - That covers on-time dust, holds from before held history, and a part return.
- A partial-payment problem appears only while part of the amount is still owed.
- Settlement intent appears delayed after 15 minutes; explicit waits and refusals remain visible immediately.
- A payment's latest failing webhook delivery is one `webhook_delivery` problem; payment status stays as it is.
  - It names the endpoint and event only: no secrets, URLs, payloads or raw errors.
- Owners and Admins also receive endpoint problem summaries, including test events without payments.
- Endpoint summaries follow store and mode filters; payment source and status filters apply only to payment rows.
- Endpoint summaries give the endpoint's description and counts, and disclose truncation.
  - The Developers page manages the full endpoint list.
- Members without webhook permission receive `ask_admin` actions and cannot manage endpoints.
- `GET /v1/profiles/{profileId}/payments/movements` returns paged journals and separate unbooked source observations.
- `GET /v1/profiles/{profileId}/payments/{paymentId}/movements` restricts the same movement read to one permitted payment.
- Movements retain source, store, document number, order reference, token identity, decimals, transaction, event index and token-transfer index.
- Booked rows contain signed receiver, payable and held deltas; observed rows leave all booked financial columns null.
- Expiry and reopening produce noncash allocation rows; summing receiver deltas never counts those allocations as new money.
- `GET /v1/profiles/{profileId}/payments.csv` exports the same records; `/{paymentId}/movements.csv` restricts them to one payment.
- CSV streams database rows into a bounded output buffer; more than 10000 records returns 422 `too_many_movements` before sending CSV.
- CSV headers include snapshot time and record count; text cells prevent spreadsheet formulas while signed financial numbers remain numeric.
- Movement pages are live views; booking can replace an observation between pages.
- Use CSV for a complete period from one consistent snapshot.
- Verification fields identify the confirmed block and hash of a deposit or receiver event.
- Internal allocation rows (expiry, reopen) carry no block or transaction identity.
- Missing cash sources leave source amount, destination and transaction identity unknown; only journal deltas remain summable.
- Movement dates filter the UTC day recorded in Forwend, not block time; `from` and `to` are inclusive.
- Block time remains a separate field; records discovered later enter later recorded periods.
- USD deltas use exact decimal units and the accepted stablecoin's nominal one-dollar value, without a market-price claim.
- `GET /v1/profiles/{profileId}/payments/reconciliation` returns opening balances, period changes, closing balances, settlements and returns by store, chain and token.
- `GET /v1/profiles/{profileId}/payments/{paymentId}/reconciliation` restricts that report to one payment.
- Reconciliation dates use journal recorded time; its response `to` is exclusive UTC midnight after the requested inclusive day.
- Opening plus changes equals closing; receiver equals merchant payable plus payer-held funds.
- Each asset row counts pending, unbooked, exceptional and other-asset movements, and the chain's confirmed head
  (`chainFinalizedBlock`).
- `checkpointBalance` and `checkpointDifference` are null: the scan keeps no balance per receiver (D-116).
  - The report sums the ledger. It compares no chain balance itself.
- `verifiedReceivers` counts receivers with nothing unbooked, no balance alert and no negative balance.
  - The others are `unreconciledReceivers`; the two add up to `receiverCount`.
- `scanCurrent` is false while the chain's scan is over 45 minutes behind the clock.
  - A deposit the scan has not read is in no count, so the report is not verified then.
- `unprovedDeposits` counts receivers whose balance at the confirmed head holds more than every recorded deposit.
  - That is a deposit the scan missed, until `ops deposit` records it.
- The chain's scan reads each address's deposits from its creation until 30 days after its settle deadline.
  - It reads them longer while a deposit to the address is still detected, until that deposit confirms.
  - It reads the receiver's own events for as long as the receiver holds booked money.
- Missing source evidence stays explicit; financial journals and immutable source records remain independently inspectable.
- Every operation uses one repeatable-read database snapshot; CSV snapshot headers identify its cutoff.
- Wallet transaction exports and statements also read their records-currency setting inside the same snapshot as their rows.

## Payment links

R-140, R-163, D-54, D-94; openapi.yaml owns the schema. Members use `invoices.read` and `invoices.write` (D-93).

- A link is a reusable offer at `/l/<slug>`; opening it creates nothing.
- `feesPaidBy` (null: the profile's choice) sets who pays its invoices' fees; a change to it is a new revision (R-163).
- Its profile, store, mode and slug never change, and a link is never deleted, so its slug never passes to another payee.
- `slug` is optional on creation; left out, it is 12 random letters and digits.
  - A chosen one has 3–40 lowercase letters and digits, with single hyphens between them. The pay page also opens it in capitals.
  - One in use by any profile, in either mode, is 409 `link_address_taken`, also when two saves race.
  - A reserved word, or any slug with `forwend` in it, is 422. So is a lookalike, such as `supp0rt` or `log-in`.
  - A slug other than its own for a saved link is 409 `link_address_fixed`.
- Keys create and read links only in their mode; owner creates choose live mode when enabled live tokens exist.
- Owner edits preserve mode; missing `storeId` preserves the original store.
- `GET /v1/profiles/{profileId}/links` lists newest first; scoped members see only their stores.
  - It reads one page: `limit` (1–100, default 50) and `cursor`, and `nextCursor` continues it.
  - `paid` counts canonically paid purchases, including settled purchases.
  - `reserved` counts canonical detected and partly paid purchases.
  - It also counts open ones with a deposit seen or under 15 minutes old ([capacity](money-safety.md#reusable-link-capacity)).
  - `ready` requires billing details, a wallet and an accepted watched token in the link's mode.
  - A row has no `storeId`, `feesPaidBy`, `createdAt` or `updatedAt`; the link's own read has them.
- `GET /v1/profiles/{profileId}/links/{linkId}` reads one; another profile's or inaccessible store's link returns 404 `link_not_found`.
- `PUT /v1/profiles/{profileId}/links/{linkId}` saves a caller-chosen lowercase UUID and answers 204, on creation and on replace.
  - `title` is 1–200 characters of plain text on one line.
  - Fixed links send `amountUsd`; open links omit it and may send `minUsd` and `maxUsd`. Each is at least 1.00.
  - USD amounts have at most two decimals, above zero; minimum cannot exceed maximum.
  - Optional `endsAt` stops new purchases; `maxPayments`, from 1–1000000, limits paid plus reserved purchases.
  - `active` defaults true; activation requires readiness, otherwise 409 `link_not_ready`.
  - Inactive drafts need no readiness; personal profiles return 409 `personal_profile`.
  - New merchant links default to the first accessible store; freelancer links have no store.
  - Changing an existing store returns 422; use another link for another store.
- Public routes require no sign-in; malformed or unknown slugs return 404.
  - `GET /v1/links/{slug}` returns title, payee, store branding, amounts and decimal-string `version`.
  - State is `on`, `off`, `ended`, `full` or `not_ready`; only `on` starts new purchases.
  - Version changes with offer terms or availability settings; visits and identical saves leave it unchanged.
  - `POST /v1/links/{slug}/visits` counts a load and returns 204.
  - `POST /v1/links/{slug}/pay` creates document-free checkout: 201, or 200 when replaying the same request.
  - It answers the invoice as `GET /v1/invoices/{payToken}` reads it, plus `payToken`; `/pay/<token>` remains its hosted checkout.
  - The pay page then opens without reading the invoice again.
  - Open links require `amountUsd` within limits; fixed links omit it. Invalid amounts return 422.
  - Optional `expectedAmountUsd` and `expectedVersion` bind a purchase to the displayed offer.
  - A changed quote returns 409 `link_changed`; an already committed request replays its original terms first.
  - The idempotency key, at most 200 bytes, is isolated from owner keys and other links.
  - Original input and quotes are immutable; reusing a key with different input returns 409 `idempotency_conflict`.
  - Existing requests replay even after disabling, expiry, capacity exhaustion or template changes.
  - New closed requests return `link_off`, `link_ended`, `link_full` or `link_not_ready`, without creating anything.
  - Checkout keeps the link's store, mode, title, accepted tokens and store close default; no invoice number is allocated.
- Creation reserves capacity transactionally; rejected reservations spend no shared creation budget.
- Canonical expiry releases unused reservations.
  - An open purchase with no deposit seen also releases its slot 15 minutes after creation; its checkout stays open.
  - Elapsed wall time alone does not release a purchase with a deposit seen.
- Reopening a legacy partly paid purchase also reserves capacity; unavailable capacity returns 409 `link_full`.
- Legacy requests preserve hashes and documents; supplied amounts must match original terms.
- Legacy storage cannot prove omitted fixed/open input or old offer versions; new request metadata provides that guarantee.

## API keys

R-144, D-95; the full schema is in openapi.yaml. Owners and Admins manage keys with the `keys` permission (D-93).

- `GET /v1/profiles/{profileId}/keys` lists the working keys, newest first: a key past its overlap or revoked is gone.
  - Each has its `keyId`, `name`, `last4`, `storeId`, `scopes`, `livemode`, `lastUsedAt` and `expiresAt`.
  - `lastUsedAt` is kept to the minute; `expiresAt` is set once the key was rolled.
- `POST /v1/profiles/{profileId}/keys` makes a key and needs a fresh sign-in (D-63). It answers 201 with `{secret}` only.
  - The `secret` is in that answer alone; only its SHA-256 is kept.
  - The role is checked again as the key is written: a request checked before a removal or a role change is 403.
  - It is `fw_test_` in Developer mode or `fw_live_` in live mode (D-120), 30 random base62 characters and a 6-character CRC32 of the rest.
  - `name` is 1–100 characters of plain text; `scopes` are one or more of the four D-95 names.
  - A merchant key needs `storeId`, one of the profile's stores. A freelancer's key has none; a personal profile is 409.
- A key reaches only invoices of its own mode (D-87, R-156).
  - Its lists, reads, actions, activity, owed and webhook events leave out the other mode; such an invoice is 404.
  - Its creates are of its mode: a token of the other mode is 422, and a replay of another mode's create is 409.
  - A Revise of the other mode's invoice is 404. A Revise or a retainer's later month keeps the mode it follows.
  - A payer-chooses invoice's options are all of one mode.
  - An unscoped USD create takes the key's mode, or the profile's from the app, before profile and store token preferences.
  - Filtering out every token of that mode returns 422; it never falls back to the other mode.
- `POST /v1/profiles/{profileId}/keys/{keyId}/roll` makes its new key, with a fresh sign-in, and answers 201 with its `{secret}`.
  - `overlapHours` (0–168, default 24) is how long the old key keeps working. A key rolls once.
- `DELETE /v1/profiles/{profileId}/keys/{keyId}` revokes the key at once (204). An unknown or stopped key is 404.

## Agent payments (x402)

R-260, D-129; the full schema is in openapi.yaml. A merchant's server charges AI agents per request through these routes.

- `GET /v1/profiles/{profileId}/x402/requirements?price=0.01` answers `{x402Version: 2, accepts}`.
  - Each item is an x402 `exact` requirement: USDC on one network, paid to the profile wallet.
  - Networks: the caller's mode, the profile's and the key's store's tokens, and the facilitator's `/supported` list.
  - A token takes x402 only with its EIP-712 domain in `tokens.eip3009_name` and `eip3009_version`.
  - `price` is 0.001 to 100 USD, at most 6 decimals; anything else is 422 `invalid_value`.
- The server answers an unpaid request 402, with `accepts` in the `PAYMENT-REQUIRED` header.
- `POST /v1/profiles/{profileId}/x402/payments` takes `{paymentSignature, price, resource}` and an Idempotency-Key.
  - `paymentSignature` is the agent's `PAYMENT-SIGNATURE` header: base64 of an x402 v2 payload.
  - The payment must match one requirement for the price, field by field. Extra may carry more than the domain.
  - The authorization must pay `payTo` exactly the amount and be valid now.
  - It must stay valid for at least 6 more seconds and at most 2 minutes.
  - Then the facilitator verifies the signature. A refusal is 422 `payment_invalid`, its message the x402 reason.
  - The facilitator gets the payload as Forwend read it, never the agent's own bytes.
  - A verified payment reserves its EIP-3009 nonce: the same signature again is 409 `payment_used`.
  - It answers 201 with the payment, `status: verified`. The same key and body answer it again with 200.
  - A replay of another mode's payment is 409 and shows nothing of it, as with invoices.
- `POST .../x402/payments/{agentPaymentId}/settle` runs once the handler answered below 400.
  - It first marks the payment `settling`, so a second settle or a release never runs beside it.
  - Then the facilitator sends the transfer and waits for it to be mined, at most 25 seconds.
  - The facilitator is called once, outside any database transaction.
  - It answers the payment, `settled` with `txHash` or `failed` with `failure`, and `paymentResponse`.
  - `paymentResponse` is the `PAYMENT-RESPONSE` header for the agent. Unless `settled`, the server answers the agent 402.
  - A settle that started is finished and recorded even when the server's request goes away.
- A payment stays `settling` while the facilitator's answer is pending or lost: the transfer may have gone out.
  - Its `paymentResponse` names `settlement_pending`.
  - A later settle reads the chain at one head, and never asks the facilitator again.
  - Only a transaction that moved the amount from the payer to `payTo` makes it `settled`.
  - That is the pending answer's transaction, or the one whose `AuthorizationUsed` log spent the nonce.
  - The transfer must be the token's next log after that nonce's `AuthorizationUsed`, so one transfer settles one payment.
  - A nonce spent another way, a cancel or another transfer, makes it `failed` with `authorization_used_elsewhere`.
  - An authorization expired unused makes it `failed` with `authorization_expired`.
- `POST .../x402/payments/{agentPaymentId}/release` frees a verified payment whose handler failed (204).
  - Nothing moved, so the signature can pay again.
  - A settling, settled or failed payment is 409 `agent_payment_settled`.
- `GET /v1/profiles/{profileId}/x402/payments` lists settling and settled payments newest first, with `limit` and `cursor`.
- `GET /v1/profiles/{profileId}/x402/summary` sums settled payments for today, 7 and 30 UTC days, today included (R-261).
  - Each period and route has its payment count and `amounts`: one per token, in base units.
  - `routes` are the 5 routes paid most in 30 days, with the newest payment's description.
    - A route is the resource without its query and fragment, which are the agent's input.
  - It reads daily sums that a database trigger adds to as each payment settles, so its cost doesn't grow with volume.
- Every route takes a key or a person with `invoices.read` or `invoices.write`.
  - A store key's payments carry its store. Another store's key or member gets 404 `agent_payment_not_found`.
  - A key or person sees only payments of its mode: another mode's is 404 `agent_payment_not_found`.
- Without `X402_FACILITATOR_URL`, requirements, pay and settle answer 503 `x402_unavailable`.
  - So does a facilitator that doesn't answer. Release and the list need no facilitator.
- `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET` sign each facilitator call with a 2-minute JWT, as CDP's SDKs do.
  - The secret is an Ed25519 key in base64 or an EC P-256 key in PEM.
- `sh scripts/with-env.sh go test -tags x402live ./internal/x402/` settles 0.01 test USDC on Base Sepolia.
  - The executor key pays a key derived from it. `X402_FACILITATOR_URL` picks the facilitator; x402.org's is the default.

## Webhooks

R-146, D-96; the full schema is in openapi.yaml. Owners and Admins manage them with the `webhooks` permission (D-93).

- Without `WEBHOOK_SECRET_KEY` (32 bytes in base64) the api keeps no secret.
  - Saving an endpoint, and revealing or rotating its secret, then answer 503 `webhooks_not_configured`.
  - The list and a delete still work.
- `GET /v1/profiles/{profileId}/webhooks` lists the endpoints, newest first.
  - Each has `lastDelivery`: the newest delivery's `status` and `createdAt`, or null before the first.
  - One query reads them all, so the Developers page needs no deliveries call per endpoint.
- `PUT /v1/profiles/{profileId}/webhooks/{endpointId}` creates or replaces one by a lowercase UUID, with a fresh sign-in.
  - It answers 204. The first save gives it its first secret, which only the secret route shows.
  - The role is checked again as it is written, as for keys.
  - Another profile's id is 404 `endpoint_not_found`.
  - A profile has at most 16 endpoints: a 17th is 422 `invalid_value`. Each event writes a delivery per endpoint inside
    the money transaction that raised it.
  - `url` is https, at most 2048 characters, with no credentials and no fragment.
  - Its host must be public: no localhost, `.local` or `.internal` name, and no private, loopback, link-local or CGNAT address.
  - A name must be ASCII, in its punycode form, and can't end in a number: resolvers read `127.1` as 127.0.0.1.
  - IPv6 that carries an IPv4 address (IPv4-compatible, NAT64, 6to4) is refused too.
  - A host name is not resolved here; deliveries check its addresses after DNS ([delivery](#delivery)).
  - `events` are one or more of `invoice.detected`, `invoice.partially_paid`, `invoice.paid`, `invoice.settled`,
    `invoice.expired`, `invoice.canceled`, `invoice.held`, `invoice.open` and `invoice.reopened`.
  - `storeId` (optional) narrows a merchant's endpoint to one store; a freelancer's has none. `enabled` defaults to on.
- `DELETE /v1/profiles/{profileId}/webhooks/{endpointId}` removes it and its secrets (204).
- `GET /v1/profiles/{profileId}/webhooks/{endpointId}/secret` reveals the working secrets, newest first, with a fresh sign-in.
  - A secret is `whsec_` and the base64 of 32 random bytes (Standard Webhooks). It is kept sealed, never as text.
- `POST /v1/profiles/{profileId}/webhooks/{endpointId}/secret/rotate` makes a new secret (201, with a fresh sign-in).
  - The old one keeps its `expiresAt`, 24 hours on, and signs until then.

### Events

R-147, D-97; the body is `WebhookEvent` under `webhooks` in openapi.yaml.

- `history.Add` writes an event for each change an event type names, in the change's transaction.
  - A status change writes its type; an expiry with money paid is `invoice.expired`.
  - A cancel, also by a Revise, is `invoice.canceled`.
  - Money held for the payer is `invoice.held`, one event per reason in a run.
  - A reorg that takes away the payment an invoice was detected with is `invoice.open`: it waits for payment again.
- `invoice.paid` means the money is at or below its chain's confirmed head (D-45).
  - On Base that is `safe`: the deposit's batch is on Ethereum, not yet finalized there.
  - On Arbitrum it is `safe`, or sooner once the batch has 12 Ethereum confirmations.
  - On Tempo and Arc it is `finalized`. An option of 10,000 USD or more always waits for `finalized`.
  - A rollback below that head halts the chain; an `invoice.paid` already sent is not taken back.
  - An owner's reopen of an expired, partly paid invoice is `invoice.reopened` (R-130).
- Each event gets a delivery for each endpoint, fixed at the commit.
  - The endpoint is the invoice's profile's, of the same `livemode`, on, and takes the type.
  - A store's endpoint takes only that store's invoices.
- The body is `{id, type, livemode, sequence, timestamp, data: {invoice, held}}`.
  - `id` is `evt_` and 32 hex digits. It stays the same for every endpoint.
  - `sequence` counts the invoice's events from 1, in commit order. A receiver can skip a change older than one it has.
  - `data.invoice` is the invoice when the event is sent: `WebhookInvoice` in openapi.yaml.
    - It has every field of the owner's read and of the pay page's read, and more.
    - Such as `purpose`, `netAmount`, `refundStatus`, `wallet`, `settlementTxHash` and each deposit's `from`.
    - Its types are apart from the API answers' (`invoiceapi/webhook.go`), so a changed answer never changes a delivery.
  - `data.held` is null except on `invoice.held`: `amount` in base units, `reason`, and `optionId` on a payer-chooses invoice.
  - A held `reason` is `overpaid` (more than the amount, or after paid), `late` (after the checkout closed), or `expired`.
  - It can also be `canceled`, or `other_option` (sent to an option the payer did not choose, D-76).
- A legacy payment-link invoice's `invoice.detected` can come before it has a number (R-141).

### Events list

R-153, D-102. `GET /v1/profiles/{profileId}/webhook-events` needs `invoices.read`, so a key can read it too.

- It lists the profile's invoice events of the last 30 days, newest first.
- A page holds `limit` events, 1 to 100 and 50 by default, and `nextCursor`, null on the last page.
  - Pass `cursor` for the next page. A page never repeats an event.
  - An event that commits while you page can be missed: to catch it, start again from the first page.
- `type` keeps one event type. A wrong `limit`, `type` or `cursor` is 422 `invalid_value`.
- Each item is the body a webhook would carry now, with the same full invoice.
- A store's member or key sees only its stores' events. Test events are not listed.

### Delivery

R-148, D-98. `cmd/webhooks` sends each delivery as a `POST` of the event's body, `Content-Type: application/json`.

- Standard Webhooks headers: `webhook-id` (the event's id), `webhook-timestamp` (Unix seconds) and `webhook-signature`.
  - The signature is `v1,` and the base64 HMAC-SHA256 of `id.timestamp.body`, keyed by the secret's bytes after `whsec_`.
  - It holds one such entry per working secret, space-separated: during a rotation's 24 hours, the new and the old.
- Sender workers share capacity fairly across profiles, with at most two active attempts per profile and one per endpoint (R-175).
  - A slow endpoint leaves capacity available for other profiles.
- Only a 2xx answer within 15 seconds counts. A 3xx fails: no redirect is followed.
- The client refuses an address that is not public, checked on the address it connects to after DNS.
  - That covers this machine, private networks, link-local and cloud metadata addresses, and a name that rebinds to one.
- A failure retries after 5 s, 5 min, 30 min, 2 h and 5 h, then every 10 h: 12 attempts in about 3 days.
  - Every retry sends the body built for the first attempt, signed again with its own timestamp.
  - A request Forwend can't prepare is a failed attempt with no status code, such as an event body it can't build.
    - It follows the retry schedule, but its last failure doesn't turn the endpoint off: the endpoint isn't to blame.
    - So it never holds its endpoint's queue for good.
- A `410`, or a delivery's last failure, turns the endpoint off (`enabled` false).
  - The profile owner gets one email naming the endpoint's host, whatever the profile's email setting.
  - Its waiting deliveries go out once the owner turns it on again; events from while it was off are not sent to it.
- Each attempt is kept with its status code, a short error without the URL or our own addresses, and how long it took.

### Deliveries

R-149, D-99. These need the `webhooks` permission and no fresh sign-in: they send only where the endpoint already sends.

- `GET /v1/profiles/{profileId}/webhooks/{endpointId}/deliveries` lists the 50 newest, each with every attempt.
  - A delivery has its event's type, the invoice and its number, `status`, and `nextAttemptAt` while pending.
  - An attempt has its time, `statusCode` (null with no answer), `error` and `durationMs`.
- `POST .../deliveries/{eventId}/resend` starts the delivery again from a first attempt, with its first body (204).
  - Another endpoint's or profile's delivery is 404 `delivery_not_found`.
- `POST .../deliveries/resend-failed` with `since` (RFC 3339) does that for every delivery that failed since then.
  - It answers `{resent}`, how many.
- `POST .../test` queues a `webhook.test` event for this endpoint alone and answers 204.
  - Its body is `{id, type, livemode, timestamp, data: {}}`: no invoice and no sequence.
- A resend or test waits while the endpoint is off, and goes once it is on.
- An attempt in flight when a resend lands is logged, but its answer does not undo the resend.
- Tests and resends share a limit of 32 pending deliveries per profile (R-175).
  - A full queue returns 429 `webhook_queue_full`. Automatic financial events remain unrestricted.
  - Bulk resend queues only the available capacity and returns the actual count.
  - Resending an already pending delivery preserves its active lease.
- Without `WEBHOOK_SECRET_KEY` nothing can be signed, so the test and both resends answer 503.

## Invoices

R-19 and R-42; the full schema is in openapi.yaml.

- Webhooks carry immutable `purpose` (`invoice`, `checkout`, `request`) and `documentKind` (`invoice`, `request`, `none`).
  - The pay page's read carries `documentKind`.
- The owner's invoice read includes `linkId` when a reusable link created the attempt.
- Link attempts made as invoices keep their invoice documents and delayed numbering, unnumbered ones included.
- Checkout operations create document-free attempts; deposits never assign them an invoice number.
- `invoice.pdf` returns 404 for document-free checkout; paid receipts remain available.
- A checkout's request hash is kept apart from invoice creates' hashes.
- A new invoice or request asks for at least 1.00 USD (R-56): `amountUsd` at least `1.00`, or `amount` at least one
  whole token. Less is 422 `invalid_value`. Links, checkouts and job payments follow the same minimum.
- `livemode` is the invoice's chain's mode (D-87, R-143): false on a testnet, whose tokens have no value.
  - Both PDFs of a test-mode invoice show a Testnet badge beside the header logo.
- `number` is an integer per profile: 1, 2, … in creation order (D-50).
  - The API never formats it; the web shows `INV-` and at least 4 digits (`INV-0001`).
  - The insert takes it from the profile's counter row (`profiles.invoice_seq`) in the invoice's own transaction.
  - So a failed create uses no number, and a repeated Idempotency-Key returns the stored one.
- A legacy payment-link invoice gets its `number` when the ledger books its first deposit, in that transaction (R-141).
  - Until then the pay page's read shows `number: null`, and the PDF has no number.
  - The owner's routes with an `{invoiceId}` answer 404 `invoice_not_found` for it, as does `replaces`.
  - The invoice list, search, Owed and Activity leave it out, with its deposits.
  - Transactions shows money from its address as not from an invoice. The balance's pending still counts its deposits.
  - Its history gets `invoice.numbered` by `system` when the number comes.
- The optional create fields and their limits are `CreateInvoiceRequest` in [openapi.yaml](../../apps/backend/api/openapi.yaml).
  - Empty means none and is returned as null. A broken rule is 422 `invalid_value`.
  - The fields are part of the idempotency hash; those below marked "when set" only when set.
  - `dueDate` is shown only: payment still closes at `expiresAt`.
    - The web form sets `expiresAt` to the due date plus 60 days, at most 364 days from today, unless the owner picks another (D-80).
  - `supplyDate` is the day the work was done or delivered (R-89); when set.
  - `reference` is the client's PO number or their reference (R-90); when set. The invoice list search finds it.
  - `senderName` is the name the payer sees on a request from a profile without billing details (D-52).
  - `returnUrl` is an `https` link with a host and no user or password; the pay page offers it once paid (R-58). When set.
  - `client` follows a saved client's rules (R-86). Its `country` and `taxId` count only when set.
- A `dueDate` with no `expiresIn` (R-152) closes the checkout at the end of the 60th UTC day after it (D-80).
  - The close stays 15 minutes to 365 days from now, and a store's `defaultExpiresIn` doesn't apply.
  - The idempotency hash takes the due date and 3600 for the missing `expiresIn`, so a later retry returns the same invoice.
  - So does the same key with `expiresIn: 3600`, as with a store's default.
- Optional `metadata` (R-151, D-101): the creator's own keys and values, set at create only.
  - An object of up to 20 keys; a key is 1 to 40 letters, digits, `_` or `-`.
  - A value is plain text on one line of up to 500 characters. Any other shape is 422 `invalid_value`.
  - The owner's reads, lists and webhook bodies return it, `{}` when none was sent.
  - The pay page's GET and the PDFs never show it.
  - It is part of the idempotency hash only when set, whatever the order of its keys.
  - A retainer's later months keep it; a Revise takes only the metadata its own create sends.
- Optional `storeId` (R-134): a merchant invoice's store, the profile's first store when left out.
  - A personal or freelancer profile's, or one that is not the profile's store, is 422.
  - Without `expiresIn` or a `dueDate` the checkout closes after the store's `defaultExpiresIn`.
  - `returnUrl` must start with one of the store's `allowedOrigins`; a store without origins takes no return link.
  - The idempotency hash has `storeId` only when sent, and 3600 for a missing `expiresIn`, whatever the store's default.
  - The store never changes (a trigger). The owner's reads return `store` `{storeId, name}`; others leave it out.
  - The owner's list returns `store` `{name}`.
  - Edit checks a changed `returnUrl` against the store's origins; an unchanged link stays.
  - A retainer's later month keeps the first month's `returnUrl`, also after the store drops its origin.
- Optional `reminders: true` (R-97) turns payment reminders on with the invoice, as the reminders route does.
  - It needs `dueDate` and `client.email`, otherwise 422 `invalid_value`.
  - It is part of the idempotency hash only when true.
- Optional `repeat` `{ endDate? }` (R-98, D-58) makes the invoice repeat every month: a retainer.
  - It needs `dueDate` and `client.email`; `endDate` is a date on or after `dueDate`. Otherwise 422 `invalid_value`.
  - The invoice and its `retainers` row are saved together. A profile has at most 50 running retainers, then 422.
  - It is part of the idempotency hash only when set.
- A freelancer or merchant profile saves its billing details first (R-92, D-83).
  - Without them create is 409 `billing_details_required` and makes nothing.
  - So every business invoice names who bills the client.
  - A personal profile's request needs none and names its sender (D-52).
- Optional `agreedValue` `{ currency, amount, date }` (R-93): the price agreed with the client in fiat.
  - The owner types it; there is no exchange-rate API.
  - `currency` is EUR or one the ECB publishes a daily reference rate for (D-82, `invoice.AgreedCurrencies`).
  - `amount` is above 0 with at most 12 whole digits and the currency's ISO 4217 decimals.
  - `date` is the day it was agreed.
  - It is stored in minor units and read back as `{ currency, amount, decimals, date }`, `amount` in minor units.
  - It is part of the idempotency hash only when set. The PDFs show it in the hero sub-caption or facts row.
- Optional `lines` (R-88, at most 100): `{ description, quantity, unitPrice }`, adding up exactly to `amount` or `amountUsd`.
  - `unitPrice` is in the amount's own unit: base units with `amount`, a USD decimal with `amountUsd`.
  - `quantity` is above 0 and at most 1,000,000, with up to 2 decimals.
  - Each unit price, and each quantity times it, must be a whole number of the token's smallest unit.
  - A broken rule is 422 `invalid_value`. They are part of the idempotency hash.
  - Reads return them as `lines` in the base units of the invoice's first option, `quantity` with 2 decimals.
  - Postgres refuses a changed, removed or later line, and lines that don't add up to the invoice's amount at commit.
- The number, these fields and `issuer` never change, like the terms: a database trigger rejects any update.
- A webhook's `settlementTxHash` identifies the actual booked receiver settlement, including an authority settlement outside the signer.
  - Deposit activity preserves gross observed movements; net liabilities come from `amounts`.
- An invoice carries `confirming` when an on-time transfer awaits finality or credit after confirmation. A
  `partially_paid` invoice keeps that status while the rest confirms, so readers show it as confirming (R-69).
- The owner's invoice read also has `paidAt` and `settledAt`, null until reached; the pay page's read has `paidAt`.
  - `paidAt` identifies the completed payment; `settledAt` uses the actual settlement block time.
  - Legacy settlement records without source evidence retain their recorded ledger time.
- Invoices, payments and each option carry the option's fees (R-228), in its token's base units.
  - `networkFee` and `platformFee` are in its contract terms; settlement pays them out of `amount` (R-226).
  - `netAmount` is `amount` less both fees: what the owner receives.
    - Webhooks and the checkout-sessions list carry it; invoice and payment reads leave it out.
  - `feesPaidBy` is `owner` (deducted at settlement) or `client` (added on top of the price, D-122).
- Detail reads and payment reads expose `amounts` in the selected option's base units.
  - `receiver`, `payable` and `held` are current net balances; `settled`, `fees` and `refunded` are booked outflow totals.
  - `settled` is what the recipient got; `fees` is what settlement paid the settler and the refund authority.
  - The invoice reads leave out `receiver`, `settled`, `fees` and `refunded`.
    - Payment list rows carry `payable`, `held`, `settled`, `fees` and `refunded`; a payment's own read carries `held`.
    - `receiver` is only in webhooks and the checkout-sessions list.
  - `observedRefunded` and `lastReturnTxHash` expose confirmed returns, including returns still awaiting financial attribution.
  - `unreconciled` means a movement waits for booking, an outflow was refused, or a balance can't be explained.
  - Negative legacy balances remain visible.
  - `hasPolicyException` identifies an authority movement outside ordinary allocation policy, even when its accounting fully reconciles.
  - Each option carries its own `amounts` and effective `closesAt`.
- Detail `deposits` previews contain at most 100 transfers per option, in chain order, excluding reorged transfers (R-174).
  - Previews include 95 recent transfers and transfers needed for first-payment choice, confirmation progress, booking delays and receipt links.
  - `depositSummary` counts all transfers and sums `onTimeAmount`, `lateAmount` and `pendingAmount` in base units.
  - `pendingAmount` includes on-time transfers without a deposit or reopen booking.
  - The owner's read has only `onTimeAmount` and `lateAmount`.
  - The summary is omitted when no transfers exist. Use summary totals, never preview sums, when it is present.
  - Checkout, owner pages and receipt PDFs identify incomplete transaction lists; their totals remain complete.
- Each of its `deposits` has the amount, `status`, `late`, the booked `paid` part and the blocks and seconds left.
  - The pay page's read adds `txHash`, `logIndex`, `blockNumber` and `blockTime` (the block's time, RFC 3339 UTC).
  - Payments and webhooks also add the sender `from` (lowercase hex, as stored).
- `GET /v1/profiles/{profileId}/invoices?limit=&cursor=&status=&state=&q=`: the list format above, highest number (newest)
  first. Members reach it with `invoices.read`, Developer and Finance for their stores (D-93).
  - Each item is a short row; `InvoiceSummary` in openapi.yaml lists its fields.
- `GET /v1/profiles/{profileId}/invoices/{invoiceId}`: the invoice with `client`, `settlementWait`, `history` and `views`,
  but not the pay page's terms. Another profile's invoice is 404 (`invoice_not_found`), also when the same user owns both.
  - `history` (R-124) is every `history_events` row of the invoice, newest first, also in create and the other
    owner answers.
  - A row is `{id, kind, actor, at, step, field, from, to, until, related}`; the last six are null when the row has none.
  - A webhook's row also has `optionId`, `amount`, `asset` and `txHash`, and its `related` adds `invoiceId` and `payToken`.
  - The worker writes a row for each Send to client, reminder and receipt it sends or gives up on (R-126).
  - By is who asked: the owner for Send to client, `system` for a retainer month, reminders and receipts.
  - Reminders on and off, the client's stop link and Stop repeating write a row only when they change something.
  - A webhook's `amount` is in the token of `optionId`, or of the shown option when `optionId` is null.
- `PUT /v1/profiles/{profileId}/invoices/{invoiceId}/details` (R-127, R-128) replaces what the owner may edit:
  `memo`, `clientEmail` and `returnUrl` at any time; `reference`, `note` and `dueDate` before any payment.
  - It answers 204.
  - A change to the last three needs every option open, the checkout open and no transfer seen; else 409
    `invoice_not_editable`. It locks the rows the ledger locks, in its order and mode, as cancel does.
  - A new `dueDate` lies between today and the day the checkout closes (UTC).
  - A due date's history row has `from` and `to`.
  - The database refuses these changes once money was seen.
  - The pay page's read returns `updates`, newest first: `{at, field, from, to}` for these three fields (the payer's
    view of them).
  - A missing, null or blank field clears it.
  - They are checked as on create; the memo is at most 2000 characters.
  - Each field that changes writes one `invoice.edited` history row with `field`, never the value.
  - The memo is the owner's own note: only the owner's reads return `memo`, and no pay page, PDF or email shows it.
  - It changes this invoice only: a retainer's later months keep the details it started with.
- `GET /v1/invoices/{payToken}/embed?origin=…` (R-168) answers `{"allowed": bool}`; the web app asks it before `/embed`.
  - true only for an origin exactly as a browser writes it, on the list of the store the invoice records.
  - A live invoice takes https origins only; a test-mode invoice also takes the store's loopback http origins.
  - An invoice without a store is never framed. An unknown token is 404; the store's origins are never listed.
- Cross-chain limits (D-123) per invoice are in `internal/httpapi/invoiceapi/crosschain.go`.
  - Tokens 10 at once, then one every 2 s; prices 20 at once, then one a second.
  - Quotes 5 at once, then one every 10 s, apart from the 20 an hour kept in Postgres.
  - Anyone can make pay tokens from a public link, so all invoices also share a budget of 1Click calls.
  - Prices 20 at once, then one a second; new quotes 10 at once, then one every 5 s.
  - Each owner's invoices spend the owner's own budget first, so one account can't empty the shared one.
    - Prices 12 at once, then one every 2 s; new quotes 8 at once, then one every 10 s.
  - Both are spent only when 1Click is asked: a kept price or quote costs nothing.
- `POST /v1/invoices/{payToken}/views` (R-125) counts one pay page load and answers 204.
  - The page sends it once per load, not with each status refresh.
  - The pay page links on the owner's invoice and payment pages add `?preview=1`; the page then sends none (R-125).
  - `invoice_views` keeps a count, the first time and the last time; never an IP or user agent.
  - The owner's reads return `views` `{count, firstAt, lastAt}`; the times are null before the first load.
  - The R-51 canary blocks it, so its checks are not counted.
- Create with `replaces` (R-129) is a Revise: it makes the new invoice and cancels the old one in one transaction.
  - The old one is canceled with Cancel's checks and locks; otherwise 409 `invoice_not_cancelable` and nothing is made.
  - Another profile's or an unknown invoice is 404. `replaces` is part of the idempotency hash only when set.
  - The new invoice keeps the old one's mode (R-156): a token of the other mode is 422, and a key's other-mode invoice 404.
  - The owner's read of the old invoice returns `replacedBy` `{invoiceId, number}`.
  - The pay page's read of it returns `replacedBy` `{number, payToken}`, the new one's pay link.
  - The owner's reads of the new one return `replaces` `{invoiceId, number}`.
  - History: `invoice.replaced` on the old one and the new one's `invoice.created` name each other in `related`.
- `POST /v1/profiles/{profileId}/invoices/{invoiceId}/reopen` (R-130) reopens an invoice that closed partly paid.
  - Only once, and a day or more before its receiver's settle deadline.
  - That deadline is the settle deadline, or 30 days after an early receiver deploy if sooner.
  - Confirmed refunds or settlements prevent reopening. Every movement of the option must be booked first.
  - Missing evidence returns 409 `payment_reconciliation_pending`; any other refusal is 409 `invoice_not_reopenable`.
  - So does a halted chain ([halt](architecture.md#confirmed-head-and-halt)): 409 `payment_reconciliation_pending` until the
    halt is cleared.
  - Its checkout opens again until a day before that deadline, at the same address and terms.
  - It locks the rows the ledger locks, in its order.
  - `ledger.Reopen` books the reopen ([invoice states](architecture.md#invoice-states)).
  - `closesAt` includes an earlier operational close after verified early deployment, leaving one day before settlement ends.
  - Signed terms and receive addresses remain unchanged.
  - Before a choice, the group stays open while any option remains open; each option retains its own deadline.
  - The owner's reads return `reopenUntil`: the close a reopen would give now, or null.
  - History gets `invoice.reopened`, its `until` the new close.
- `POST /v1/profiles/{profileId}/invoices/{invoiceId}/cancel` (R-79, D-79) cancels the invoice and every option of it.
  - Only while all are open, the checkout is open and no transfer was ever seen; otherwise 409 `invoice_not_cancelable`.
  - It locks the rows the ledger locks.
  - The watcher records transfers without that lock, so a transfer seen in the same moment can land on a canceled invoice.
    It is held like any later deposit.
  - Canceled is final and sets `canceledAt`. The ledger holds any later deposit for the payer (D-26).
  - `invoice.pdf` then drops the pay link and code.
- `POST /v1/profiles/{profileId}/invoices/{invoiceId}/send` (R-94) queues one `invoice.sent` email to the invoice's
  client email. It needs an Idempotency-Key; the same key again answers 200 and queues nothing.
  - Only while the payer can still pay it (the `open` status filter); otherwise 409 `invoice_closed`.
  - Without a client email: 409 `client_email_required`. A key used for another invoice: 409 `idempotency_conflict`.
  - One send per invoice in 24 hours, within the client email cap (R-116).
  - Sends share the limit for everyone with the payer's receipt address. Past any limit: 429 with Retry-After.
  - The owner's reads return `sends`, oldest first: `{requestedAt, sentAt, failedAt}`. The bell leaves sends out.
- `PUT /v1/profiles/{profileId}/invoices/{invoiceId}/reminders` (R-96, D-69) takes `{"on": true|false}`.
  - On needs the `open` status filter, a due date and a client email. Otherwise 409 `invoice_closed`,
    `due_date_required` or `client_email_required`.
  - After the client stopped them, on is 409 `reminders_stopped`. Off always works.
  - The first call, or a create with `reminders: true` (R-97), makes the row in `invoice_reminders`.
  - The row holds a random 32-byte stop token.
  - It answers 204.
  - The owner's reads return `reminders`: `{on, stoppedAt, emails}`, each email with its `step`.
- `POST /v1/profiles/{profileId}/invoices/{invoiceId}/repeat/stop` (R-98) stops the invoice's retainer.
  - It answers 204, the same when already stopped or not repeating. Invoices already made stay.
  - The owner's reads return `retainer` on each of its invoices, else null.
  - `retainer` is `{endDate, nextDueDate, nextOn, stoppedAt}`; the next two are null once it ended or stopped.
- `POST /v1/reminders/{token}/stop` is public: the client's stop link and one-click List-Unsubscribe-Post.
  - It reads no body, sets `stopped_at` once and answers `{number, from}`, the same when already stopped.
  - An unknown token is 404 `invoice_not_found`.
- `GET /v1/profiles/{profileId}/owed` (R-95) lists what customers still owe, for the Owed to you panel.
  - Rows: payments under the `open` status filter that are overdue or partly paid.
  - Numbered invoices and requests count, and so do checkout sessions: `number` null, with their `reference`.
  - Overdue means the due date is before today's UTC date; `daysLate` counts whole UTC days.
  - `amount` is what is left: the amount less the `recipient_payable` credits. No settlement runs before it is all in.
  - A row with nothing left is left out: all of it is booked and waits for the balance check at the confirmed head.
  - Held money is the payer's and never owed (D-114), so no row has kind `held`.
    - Balances show it as `held`, and each payment shows its own.
  - Order: overdue (most days late first), then partly paid.
  - `items` holds the first `limit` rows (1–100, default 50). `count` and per-token `totals` cover every row.
  - A total is `{decimals, amount}`: what is left in one token, in its base units.
  - The read adds up every row. The open filter keeps them within three times `MaxOpen` receive addresses.
    - Invoices, link payments and checkout sessions each have their own `MaxOpen` ([errors](#errors)).
- `settlementWait` (owner reads and create only) says why a paid invoice's money has not reached the profile wallet (R-54).
  - It is null when the invoice is not paid or already settled.
  - It is `{kind, until, secondsLeft}`; `kind` is `signing`, `finalizing`, `retrying`, `dailyLimit` or `refused`.
  - For `finalizing`, `secondsLeft` estimates the chain time until the chain's confirmed head (D-45) passes the settle.
  - `retrying` and `dailyLimit` carry `until`, the next try. `dailyLimit`: the user's sponsored settlements for 24 hours are used up.
  - It comes from the intent's status and the wait kind the signer stores with it, never from log text.
- Payer chooses (R-56, D-75, D-76): create with `amountUsd` alone (a decimal like `"12.50"`) instead of `chainId`,
  `token` and `amount`.
  - The invoice accepts every enabled token on every enabled chain the worker already watches; others would miss payments.
  - All its tokens are of one mode (R-156). It leaves out the tokens the profile or its store has off (R-136).
  - Each is at 1 USD per token: the amount in the token's decimals, 422 when they can't hold it exactly.
  - Each option is an `invoices` row with its own on-chain id, terms and receive address.
    - The first id is random; the others are `keccak256(abi.encode(first id, chain id, token))`, so the pay page can tie them to the link.
    - So the watcher, ledger and signer treat each option as any invoice.
  - The first row is the invoice: its token is the pay link, and its number and details are the invoice's.
  - Each option counts toward the profile's open and daily limits.
  - Reads add `optionCount` and, on a read alone, `optionId` (the on-chain id in the shown terms), `optionLocked` and `options`.
  - Each of `options` has `optionId`, `chainId`, `token`, `symbol`, `decimals`, `amount`, its fees and `deposits`.
    - The pay page's read adds `receiveAddress` and `closesAt`; a webhook also adds `network`.
  - Deposits on an option other than the shown one are held for the payer.
  - Until an option has money the terms shown are the first option's.
  - The first option whose confirmed payments add up to a tenth of the amount, at most 1.00 USD, becomes the invoice's for
    good (`chosen_id`, R-119). A halted chain's payments choose nothing.
  - A smaller deposit before the choice is held for the payer. Once its option is chosen, it pays the creator too.
  - On-time dust on an open invoice sends no email or webhook.
  - Dust doesn't stop cancel or the edits the payer sees: only a payment that can choose an option does.
  - No other chain is waited for. Money on any other option is booked to `payer_held`.
  - The owner's GET with an option's id answers its invoice; the public routes don't take ids.
  - Lists, activity and search show each invoice once, with the current option (`invoices_current` view).
- The pay link carries `payToken` (D-86, R-114): 32 random bytes in lowercase hex, kept on the main row
  (`invoices.pay_token`). The invoice's `invoiceId` is keccak256 of it.
  - The chain shows `invoiceId` and option ids (`ReceiverDeployed`, `Settled`, the deploy calldata), so no public route
    takes them: an id there is 404 `invoice_not_found`.
  - Create, the owner's list and reads, and a job's payments in the client's read give `payToken`.
  - An invoice without one (`null`) has no public route.
    - Its Send to client, reminder and receipt emails are dropped: they would link nowhere.
- The public `GET /v1/invoices/{payToken}` has no `client`: the token is a bearer link (OWASP API Security Top 10 2023, API3).
  - It returns only what the payer needs, listed once in `getInvoice` in [openapi.yaml](../../apps/backend/api/openapi.yaml).
  - Create, list and the profile's GET, which only the owner calls, include `client`.

## Invoice and receipt PDFs

R-47 and D-51. This section has the full layout. `getInvoicePdf` and `getReceiptPdf` in openapi.yaml also list what each
PDF prints, so a change updates both. Both are public like `GET /v1/invoices/{payToken}` and answer 404
`invoice_not_found` the same way.

- `internal/document` draws them with `codeberg.org/go-pdf/fpdf` in a fixed layout, from `invoice.Get` only.
  - No templates, network or file reads.
  - The font is Noto Sans, embedded (`internal/document/fonts`, SIL OFL 1.1). Its digits share one width, so amounts align.
  - Long texts wrap and are cut with "…"; amounts and item descriptions are never cut.
  - Characters above U+FFFF (emoji) print as "?".
- Both look like the product (R-61): near-black ink, neutral greys and hairline rules, so they print in black and white.
  - The header has the Forwend mark (`internal/document/logo.path`, a copy of `packages/ui-web/src/icons/logo-data.ts`).
  - Beside it are the kind, the number (`INV-0001`) and the reference under it (R-90).
  - A test-mode document shows a Testnet badge beside the header logo (R-143).
  - An accent rule separates the header from an unboxed 52/48 hero row with the title, status and large tabular figure.
  - On receipts, the sub-caption under the figure names the cross-chain NEAR Intents conversion or the payment network.
  - Then From (the issuer's copy, left out without one) and Billed to: the client's name, address, country and tax ID.
  - A detail that is empty is left out, never printed as a bare label.
  - Billed to never shows the client's email: the token is a bearer link.
  - Then a compact row of non-duplicated metadata: Issued, Supply date (R-89), Window closes (`closesAt`), or Agreed value (R-93).
  - Then the line table: Description, Qty, Unit price and Amount per item (R-88).
  - Without items it has one row: the title (or "Payment") and the amount.
  - The table header repeats on every page it continues on.
  - The last row moves with the totals, so totals never start a page alone.
  - Totals add Received and Left to pay when partial, and Received when expired partially paid (R-195).
  - A faint divider sits above the final total row only when preceding rows (Subtotal, fees or Received) are present.
  - Every page's footer shows the document name, Page X of Y and the invoice id, separated by whitespace.
- Network names and explorers are a copy of `apps/web/src/shared/constants/chains.ts`.
  - A test fails when either copy changes alone.
  - The `chains` table holds only slugs, so it can't be the source of display names.
  - A chain neither copy names prints "Chain <id>", as in the app.
- `invoice.pdf` states the status in the app's status words.
  - Open invoices show the due date (or "Payable on receipt") in the hero row, or "Overdue" past the due date.
  - Confirming: money before the close is not confirmed yet.
  - Partially paid, with Received and Left to pay.
  - Under review: payment records need review, with no pay box.
  - Paid; Canceled, saying who canceled it; Expired, or Expired, partially paid.
  - Status timestamps sit in the hero row and never repeat in the facts row.
  - Received counts as the pay page does: booked to the creator, plus money still confirming, or plus held money once closed.
- `invoice.pdf` asks for money only while the pay page would show the address.
  - That is: not paid, canceled or closed, records not in review, and something left to pay.
  - Then it has a box with the pay link `PUBLIC_WEB_URL/pay/<payToken>` and its QR code (drawn as vector modules).
  - The box says the exact amount left, the token, the network with its chain ID and the token contract.
  - A payer-chooses invoice is in USD and lists each accepted token with its networks instead (R-70).
  - Paid, canceled and expired invoices have no pay link and no QR code.
- `receipt.pdf`: 409 `invoice_not_paid` until `paymentStatus` is `paid` (it stays paid once settled).
  - Its hero row shows the paid time, the amount paid and the payment network or NEAR Intents conversion.
  - Payments received lists every transfer on any option, oldest first.
  - Each row has the block time, network and amount received.
  - An Applied column shows only when a transfer wasn't applied whole (R-121, R-195).
  - Then a transfer the ledger hasn't booked reads Pending; held money is applied as 0 (D-26).
  - Under each row are the full tx hash and a "View on <explorer>" link.
  - The totals per option: Received, Applied to this invoice, Held for payer and Returned to payer.
  - They show only beside the Applied column: transfers applied whole need no totals.
  - Received is payable + held + settled + refunded, as Payments counts it; Returned to payer is the ledger's `refunded`.
  - The latest return's transaction follows them.
  - It ends with the pay link and its QR code, since a PDF can be edited.
  - It says nothing about the settlement, the creator's business (R-61).
  - The paid time is the block time of the last deposit the ledger booked to `recipient_payable`: the one that
    completed the amount.
- The same data gives the same bytes (creation date = created or paid time, sorted catalog), so the `ETag` is a hash of
  the file.
  - `invoice.pdf` also changes when its due date passes, since it then says Overdue.
  - `Cache-Control: private, no-cache`: a client revalidates and gets 304 while the file is unchanged.
  - Settling leaves the receipt unchanged; a later transfer or return adds to it.
  - `Content-Disposition: attachment; filename="forwend-INV-0001-invoice.pdf"` (or `-receipt.pdf`).

## Jobs

R-100, D-81; the full schema is in openapi.yaml. A job is a quote with a payment schedule; each payment becomes an invoice.

- `POST /v1/profiles/{profileId}/jobs` needs an Idempotency-Key, like invoice create.
  - Body: `title` (≤ 200), optional `scope` (≤ 5000, with line breaks), `client` and 1 to 10 `payments`.
  - `client` follows a saved client's rules (R-86), and needs `name` and `email`: payments are billed there.
  - Each payment has a `title` (≤ 100), `amountUsd` (at least 1.00, at most 2 decimals) and `dueDays` (0 to 90).
  - Only the first may have `onAccept: true`: the deposit. The total is the sum.
  - The same body again replays (200); amounts compare in cents. Other values under the key are 409.
  - It copies the billing details as `issuer`, so no billing details is 409 `billing_details_required`.
  - The job gets a random 32-byte link token. A profile has at most 1000 jobs.
- `GET /v1/profiles/{profileId}/jobs` lists them newest first, with the total and how many payments are paid.
  - Only jobs of the profile's mode (D-120). A job keeps the mode it was quoted in, and its invoices are of it (R-221).
    - Reads and changes by id answer 404 for the other mode's job, and a replayed create of it is 409 `idempotency_conflict`.
    - The client's link works in any mode.
  - It reads one page: `limit` (1–100, default 50) and `cursor`, and `nextCursor` continues it.
  - `q` matches the title or the client's name in any letter case.
- `GET /v1/profiles/{profileId}/jobs/{jobId}` reads one: the client, the token, and each payment's invoice.
  - The owner's job answers have no `issuer`, and their payments no `payToken`; the client's read has both.
  - A payment's `invoiceId`, `number` and `status` (the invoice's status filter) are null until it is made.
  - For the job's record (R-104), `invoicedAt` is when its invoice was made.
  - `paidAt` is the invoice's `paidAt`: the block time of the transfer that completed it, null until paid.
- `DELETE /v1/profiles/{profileId}/jobs/{jobId}` (R-101) deletes a job the client has not accepted: 204, and its link
  stops working. An accepted job is 409 `job_accepted`. An accept that read the job just before makes no invoice.
- `POST /v1/profiles/{profileId}/jobs/{jobId}/payments/{position}/done` (R-103) marks a step done.
  - It makes that payment's invoice like the deposit, due `dueDays` after the UTC day, with the key `job:<jobId>:<position>`.
  - It takes an optional https `deliveryLink` (D-66), kept with the time; both show in the owner's and the client's read.
  - After acceptance only (409 `job_not_accepted`), in order (409 `payment_out_of_order`).
  - A payment that has its invoice answers the same; clicks at once replay one invoice.
  - The last payment's invoice note gives the job's total and each earlier payment, its invoice, amount and if it is paid.
  - The final payment waits until no change does: while one waits it is 409 `change_pending` (R-105).
  - Its invoice locks the job, so a change proposed meanwhile makes it read the job again.
  - Nothing is emailed: the job page then calls Send to client, with its limits (R-94).
- `POST /v1/profiles/{profileId}/jobs/{jobId}/payments` (R-105) proposes a scope change, with an Idempotency-Key.
  - Body: `title`, `amountUsd` and `dueDays`, as a payment. It goes at the end of an accepted job's schedule.
  - A job not accepted yet is 409 `job_not_accepted`; past 10 payments it is 422.
  - One change waits at a time: another before the client accepts it is 409 `change_pending`.
  - The client gets an email about it (R-107).
  - A replay sends no second email.
  - Once the last payment is done, the job is finished: a change is 409 `job_finished`.
  - A job paid in full by its deposit never finishes this way: the deposit is invoiced at acceptance, not marked done.
  - A withdrawn change keeps its key: the same request again answers 200 and adds nothing.
  - Until the client accepts it, marking it done is 409 `change_not_accepted`, and it doesn't count in the total.
- `POST /v1/jobs/{token}/payments/{position}/accept` is the client's accept of a change: `{name, email, proposedAt}`.
  - `proposedAt` is the change's, with its microseconds, so consent can't land on a change proposed after it.
  - It keeps the name, email and time once. Another change, or a payment that is not one, is 404 `job_not_found`.
  - It answers 204; the page reads the job again.
- `DELETE /v1/profiles/{profileId}/jobs/{jobId}/payments/{position}` withdraws the change waiting for the client.
  - It is always the last payment, so positions keep no gap. Anything else is 409 `payment_not_withdrawable`.
  - A position that doesn't exist is 404 `job_not_found`.
- Each payment has `proposedAt`, `acceptedName` and `acceptedAt`, null for the quote's payments.
  - The owner's read adds `acceptedEmail`; the client's read never shows it.
  - The owner's read also adds `clientEmailed`: whether an email about the change was queued (R-107).
- `GET /v1/jobs/{token}` is the client's read, public like the checkout: no client block, typed email, job id or token.
- `POST /v1/jobs/{token}/accept` is public: `{name, email}`, typed by the client.
  - It keeps them with the time, once, and answers 204; an accepted job answers the same, whoever accepts again.
  - With a deposit it makes the deposit invoice in the same transaction, with the key `job:<jobId>:1`.
  - The invoice is payer chooses, with the job's title and client and one line for the payment.
  - It is due `dueDays` after the UTC day, and its checkout closes `dueDays` + 61 days after the accept (D-80).
  - Clicks the same UTC day send the same request, so they replay one invoice.
  - A click just after midnight has another due date: its key is taken, so it makes no second invoice.
  - Nothing is emailed: the client is on the page, which links the invoice.

## Wallet transactions and balance history

Both read the transfers the worker records for profile wallets (R-38); the full schema is in openapi.yaml.

- `GET /v1/profiles/{profileId}/transactions?limit=&cursor=&direction=&q=`: the list format above.
  - Newest block time first; reorged transfers are left out.
  - An item is `Transaction` in [openapi.yaml](../../apps/backend/api/openapi.yaml).
  - `counterparty` is the sender for money in and the receiver for money out. `status` is as for deposits.
  - An incoming transfer under 0.10 USD is left out, unless it is a settlement or comes from another of the user's
    profiles (R-38). The CSV export keeps every transfer.
  - An AI agent's settled x402 payment is listed however small (R-260): its transaction is a settled agent payment.
- Records (R-108): each transaction adds `classification`, and `invoice` for an invoice payment.
  - Its USD value, in the CSV and statement, is the amount at 1 USD per USD stablecoin (D-75, D-82).
  - `invoice` and document-free `payment` require exact booked settlement evidence, including chain, token, transaction and transfer log.
  - `payment` references the source payment ID; billing documents retain `invoice` details.
  - Policy exceptions or unresolved attribution produce `payment_exception`, requiring review.
  - A refund sent to the merchant wallet is `refund`, not income.
  - An AI agent's settled x402 payment to the profile is `agent_payment` (R-260): same transaction, token, sender and amount.
  - Money between the user's own profiles is `own_transfer`, either way.
  - Other money out is `sent`.
  - Other money in is `income`.
  - A type the user saved before stays: `income`, `own_transfer`, `refund` or `other`.
- `GET /v1/profiles/{profileId}/transactions.csv?from=&to=` exports every transaction in those UTC days, newest first.
  - Both days are optional and included.
  - A bad day, or from after to, is 422.
  - More than 10000 transactions in the days is 422 `too_many_transactions` (R-118): dust can't make it grow.
  - Rows go into the file as the database sends them; the request never holds every transfer.
  - Columns: date (UTC), direction, amount, token, network, counterparty, transaction, status, USD value.
  - Then the classification, invoice number and client; `Payment ID` follows any optional currency columns.
  - `Settlement fees` last: what the settlement behind an incoming transfer paid out of the payment (R-228), else empty.
  - A cell starting like a formula gets a leading apostrophe.
  - So does a formula start right after a `;`, also after quotes: a spreadsheet set for a `;` list separator (de-DE,
    fr-FR) starts a cell there.
  - With a records currency it adds `<currency> value` and `ECB rate date` columns (R-110).
- `GET` and `PUT /v1/profiles/{profileId}/records-currency` read and set `{"currency": ...}` (R-110); `PUT` answers 204.
  - It is EUR or a currency the ECB publishes a rate for, other than USD; null clears it.
  - Another value is 422 `invalid_value`.
- `GET /v1/profiles/{profileId}/statement.pdf?from=&to=` is the profile's income statement for those UTC days (R-112).
  - Both days are required and included; a missing or bad day, or from after to, is 422.
  - More than 10000 transactions in the days is 422 `too_many_transactions`; only income lines are kept (R-118).
  - Income is confirmed money in classified `invoice`, `payment` or `agent_payment`, or money in the user labelled `income` before, oldest first.
  - Each line has its UTC time, what it was, token amount, network and transaction.
    - What it was: the invoice and client, Payment, AI agent payment or Income.
  - AI agent payments are one line per UTC day, network and token, rounded once.
    - A line of several names their count instead of a transaction; the CSV lists each one.
  - It opens with the account holder and the total income, then sums each month when the income covers two or more.
    - A month without income between two with it reads 0.
  - It has the USD value to the cent and the records currency's value; totals add the rounded lines.
  - A line without a rate leaves out the other total, and a note says why.
  - The billing details are the account holder; without them it is 404 `billing_details_not_found`.
  - A note counts the other confirmed payments in that it leaves out: they match no invoice, checkout or
    AI agent payment, or need review.
- Each transaction adds `recordsValue` `{currency, amount, rateDate}`, null without a currency or a rate.
  - `rateDate` is the latest ECB day on or before the transfer's UTC day, within 7 days; an older rate gives null.
  - Until the ECB publishes a day's rates and the worker reads them, that day's transfers use the day before.
  - `amount` is the USD value / USD rate × the currency's rate, rounded half up to its decimals; EUR's rate is 1.
- `GET /v1/profiles/{profileId}/balance-history?days=N`: N is 1–365, default 30 (not a number: 400; out of range: 422).
  - The shape is `BalanceHistory` in [openapi.yaml](../../apps/backend/api/openapi.yaml): one point per UTC day, today included, oldest first.
  - Each token array holds one base-unit string per point.
  - `at` is the end of the day (00:00 UTC of the next day). The last point is now.
  - The last balance is the wallet balance `/balances` reads at the chain's confirmed head (D-45).
  - An earlier balance undoes the confirmed transfers after it: not reorged, at or below that block.
  - `received` and `sent` sum them per day, today's without an end.
  - The database sums them per token and day, so dust doesn't make the read grow (R-118).
  - The app values the token arrays at market prices (R-178).
  - A missing wallet balance makes that token's arrays null.
  - `transfersIn` counts the incoming transfers since the first day began, as the transactions list shows them.
    - Dust is left out, and a missing wallet balance changes nothing.
    - Only the newest 100 incoming transfers are looked at, so a wallet sprayed with dust stays cheap to read.
    - `transfersInMore` is true when older incoming transfers in the range were not looked at: there are at least
      `transfersIn`.
  - Money moved without a token `Transfer` log is not undone: Arc native-coin sends, fees paid in the token.
  - A balance below 0 shows 0.

- `GET /v1/profiles/{profileId}/balances` splits each token's `pending` into exact parts (D-114).
  - `settling`: owed to the creator on paid payments, waiting for the wallet transfer.
  - `confirming`: deposits not booked yet, and full payments waiting for the balance check at the confirmed head.
  - `partial`: owed to the creator on partly paid payments; held for the payer if the checkout closes first.
  - `held` stays apart: it is the payer's money.
  - Only the profile's mode is listed, so a total never adds testnet tokens to real money (D-120).

## Sends and transfers

A send moves a token out of a profile wallet (R-211, R-212, D-119). The schema is in openapi.yaml.

- Only the owner sends: `money.move` belongs to no role and no key (D-61).
- The browser signs with Privy; the server never signs for a user wallet (D-46).
  - A paymaster send's browser signs a Privy request, which the server only sends on (R-225).
- `POST /v1/profiles/{profileId}/sends` checks a send for the review. It needs no fresh sign-in: nothing moves yet.
  - `to` is an outside address; `toProfileId` is another of the owner's profiles. The server finds that wallet itself.
  - A pasted address of another of the owner's profiles counts as a transfer.
  - It refuses an invalid checksum, the zero address, any token contract and the sender's own wallet.
  - It reads the wallet's balance and dry-runs the token transfer from the wallet at the latest block.
  - A token revert is `transfer_refused`; a chain that can't be read is 503 `network_unavailable`.
    - Its message adds only a decoded revert reason: a provider's error text can name its URL or key.
  - Warnings: `contract` (the recipient has code that isn't an EIP-7702 delegation) and `newRecipient`.
  - The wallet pays its fee from the token it sends (D-121). Only a `native_gas` or `fee_asset` token offers Send.
  - `networkFee.paidBy` says how: `wallet` for a `native_gas` token, `paymaster` for a `fee_asset` token.
    - `forwend`, with 0, marks a send Forwend sponsored. Forwend sponsors no new send (D-121).
  - A `native_gas` token is its chain's gas coin (Arc USDC, Tempo OUSD; R-216, R-223).
    - The server estimates the gas and a fifth more, at the fee cap of `chain.Fees` (R-189).
    - Amount plus fee must fit the wallet's gas-coin balance; on Tempo, its token balance (its native balance is a placeholder).
    - On Tempo a wallet that chose another fee token in the fee manager can't send: its fee would leave in that token.
    - `gas` gives the limit and fee caps the browser signs with, so the fee never exceeds `networkFee`.
  - A `fee_asset` token pays through Privy's paymaster, in that Privy asset (USDC on Base and Arbitrum, testnets too; R-225).
    - `networkFee` is Forwend's estimate: the transfer's gas plus 400,000 for the user operation, at the fee cap.
    - It is priced in dollars by the chain's Chainlink ETH/USD feed (`chain.EthUSD`). Privy quotes none.
    - A price the fee quote refuses (stale, or the sequencer down) makes the send 503 `network_unavailable`.
    - Amount plus that fee must fit the token balance. `gas` is null.
  - Tempo's fee manager is refused as a recipient: a send there would read as its own fee.
    - The watcher records every transfer to the fee manager; it also swaps and takes liquidity.
    - Only a send's own fee is no money out (`chain.TempoFee`): at most the fee it was signed for, in the
      transaction whose hash the browser reported for it. Until it reports one, a transaction since the approval
      that moves exactly the send counts: Tempo blocks are final at once. It hides from Transactions and tells nobody (D-49).
  - The send keeps what the wallet really paid once it is mined or reverted, from its receipt (R-224).
    - For a paymaster send it is what else of the token left the wallet in that transaction, less what came back.
    - It is 0 for a send Forwend sponsored, and unknown until the receipt is read.
    - A transactions row of an outgoing transfer carries it as `feePaid`.
  - `GET .../sends/fee?chainId=&token=&to=` answers that fee now as `{amount}`, for the amount step's fee and Max.
    - It prices every amount byte as non-zero, so it covers a send of any amount, Max too.
    - It reads the gas price (and ETH/USD) before the gas estimate.
      - The RPC budget holds each call for the cost of the calls before it, and the estimate costs most.
- `POST .../sends/{sendId}/approve` needs a fresh sign-in (D-49) and approves a `prepared` send once: it answers `approved`.
  - A user whose MFA methods Forwend recorded passes without one: Privy asks for one as it signs.
  - Recorded means each of Privy's `mfa_methods`, as `type:verified_at`, is in `users.two_step_methods`.
  - The browser asks it after the owner holds Send, and signs only a send it answered `approved`.
  - A second approve answers 409 `send_approved`: the first may have been signed though its answer was lost.
  - A paymaster send's answer carries `privyRequest`: Privy's `eth_sendTransaction` for the review's transfer.
    - Its body has `sponsor` and `sponsor_options.asset`. Its headers have the send's id as idempotency key.
    - It expires with the approval's 2-minute hold, so Privy refuses it once the wallet may have moved on.
    - The browser checks it moves what the review showed, then signs it with `useAuthorizationSignature`.
  - A send no longer prepared, such as one past its 10 minutes, comes back as it is.
- `PUT /v1/me/two-step` records the user's MFA methods at Privy, behind a fresh sign-in (R-219).
  - Its body names the types the user just set up: `{"methods": ["passkey", "totp"]}` (passkey, totp or sms).
  - Privy can answer without a new method for a moment, so it reads again until Privy lists each type.
  - It answers 204, 400 for another body, or 409 `two_step_not_set_up` when Privy never lists them.
  - Setting a method up again at Privy changes its `verified_at`, so it needs recording again.
  - Only the web's setup records them, never a send: a send would record a method a stolen session set up.
- One unsigned send per wallet and chain: a new prepare cancels it. A signed one still on its way gives 409
  `send_in_progress`.
  - So does an approved one never reported, for 2 minutes: the watcher may yet record its transfer, which then becomes
    its hash.
  - It holds until the watcher has read the chain past those 2 minutes, so a transfer it hasn't read yet still counts.
  - It also holds while the wallet has a transaction no block holds yet: a new send would go out after it.
  - That check reads the wallet's nonce, so it may not see a paymaster transaction a bundler sends.
- `GET .../sends` lists the signed sends the watcher hasn't recorded yet (R-215). It needs `money.read`.
  - The money lists show them first, until the transfer's own row takes their place.
  - Each has only what such a row shows: network, token, amount, recipient, hash and when it was made.
- `POST .../sends/{sendId}/submit` takes `txHash`, the hash Privy returned, or `signature` for a paymaster send.
  - A paymaster send refuses a hash. With a signature the server sends the approve's request to Privy once.
  - Privy answers a transaction id. The hash comes only from Privy's `GET /v1/transactions/{id}`.
    - Submit asks for it for 10 s, then each read asks.
    - Privy's answer counts only when its wallet, `caip2` and `reference_id` are the send's.
    - A transfer on the chain never gives it: one with the same amount and recipient may be a theft's (D-49).
    - Until it has a hash, the send explains its own transfer to the outflow notice for 30 minutes, as an approved one does.
    - Submit finishes within 25 s even if the browser goes away: once Privy has it, the money moves.
  - Privy's `failed` or `provider_error` with no hash, or no hash 30 minutes after Privy last answered, fails it as `dropped`.
    - While Privy can't be read it may still have sent it, so the wallet waits 24 hours (`RelayGiveUp`) instead.
    - Reads keep asking Privy: a hash that comes later, or one that replaced the first, makes it a send mined late.
    - A replacing hash gets its own 30 minutes on the chain.
  - A paymaster fee is an outflow to anyone but the recipient in the send's transaction (`chain.PaymasterFee`).
    - All such outflows together must be at most 3 times its quoted fee, and the transaction must also move the send.
    - Anything else is no fee: it shows in Transactions and tells the owner. A reverted send counts no fee.
  - The browser keeps the signature and sends it again, one try at a time, while the send reads approved or expired.
    - Submit refuses it with 422 once the request expired by the server's clock, which ends the tries.
- `POST .../cancel` gives up an unsigned send.
- `GET .../sends/{sendId}` brings the status up to date on each read:
  - `sending` until the watcher records a wallet transfer that matches hash, wallet, token, recipient and amount.
  - `sent` once it does: the transfer is in a block. `final` once that transfer is confirmed and can't change.
  - A reorged transfer goes back to `sending`; it is `sent` again when the transaction is mined again.
  - `failed` `reverted`: the receipt has no such transfer.
    The receipt is read at the latest block, so a reorg can still mine it with the transfer: then it becomes `sent`.
  - The chain is asked for a send's receipt from 15 s after submit, at most once every 5 s per api process.
  - `failed` `dropped`: no receipt 30 minutes after submit, and the node no longer knows the transaction.
    A dropped send that is mined later becomes `sent`.
  - `expired`: never approved within 10 minutes, or approved and never reported once the hold ended.
    Nothing is ever sent again on its own.
- A submit takes a hash only for an approved send, including one whose hold ended while the browser signed.
  - Other sends answer 422: the browser signs only after the approve.
  - A hash belongs to one send of its wallet.

## Idempotency

- Every `POST` that creates something or moves money needs an `Idempotency-Key` header. Exceptions: `POST /v1/me`
  (signup) and `POST /v1/me/onboarding` happen once per user, so the user's token is the key.
- `POST /v1/profiles/{profileId}/sends` takes no key: it moves nothing, and a new prepare replaces the wallet's unsigned
  send. Money moves only when the browser signs, and each hash is kept once.
- `POST /v1/jobs/{token}/accept` is public and takes no key: a job is accepted once, and its deposit has the key
  `job:<jobId>:1`.
- First call: 201. Same key and body again: 200 with the same resource. Same key, other body: 409.
- Keys are unique per profile (per user for `POST /v1/profiles`), 1–255 bytes of UTF-8; a missing or longer key is 400.
- The server stores a SHA-256 of the normalized values, never the body.
  - So field order, spacing and address letter case don't matter.
- A request that fails validation stores nothing. Two requests with one key at once get one resource.
- A key starting `job:`, `link:` or `retainer:` is 400: Forwend makes invoices under those keys in the profile's key space.

## Auth

- `Authorization: Bearer <Privy access token>`, checked by middleware on every route not marked `security: []`.
- Every signed-in route refuses a token issued before the user's `sessions_revoked_at` with 401 (R-137).
  - `POST /v1/me/sign-out-everywhere` freezes and unfreezes the user at Privy, then sets it to now.
  - Privy goes first: when the freeze fails, the cutoff is not set and the answer is 500.
  - The unfreeze is always sent, as a failed freeze may still have landed and a frozen user can't sign in.
  - Once the freeze worked, the cutoff is set even if the unfreeze failed. A disconnect stops neither.
- `mid.RequireFreshSignIn` (the `FreshSignIn` guard) protects the changes D-63 names.
  - They are giving a role, making or rolling an API key, saving a webhook endpoint, and revealing or rotating its secret.
  - The `SigningCheck` guard runs it for a send's approve; `FreshSignedIn` runs it for `PUT /v1/me/two-step`.
  - It passes when its Privy session (`sid`) confirmed Forwend's code in the last 15 minutes (D-49).
  - Or when it is at most 15 minutes old (`auth.FreshWindow`) and its `iat` equals the `latest_verified_at` of the
    user's email or passkey account, read from Privy then.
  - Otherwise 401 `reauth_required`; when Privy can't answer, 500, and nothing runs.
- Confirm it's you (R-137): Privy keeps the session and the sign-in time when someone signs in again while signed in.
  - So the web asks `POST /v1/me/fresh-sign-in`: the api emails a 6-digit code to the login email at once.
  - One per session per 30 s (429 `code_sent_recently`: the code sent is still the one to enter).
  - 10 never confirmed per user per hour (429 `too_many_codes`). Both give Retry-After.
    - A confirmed code proves the inbox is the owner's, so it doesn't count: guessing and flooding stay capped.
  - `API_CODES_PER_HOUR` raises the 10. Only the live e2e sets it (1000): its one account confirms on every run (D-85).
  - No login email: 409 `no_login_email`.
  - A send locks the user's row, so requests at once send one email.
  - A code whose email fails is dropped: it counts toward neither limit.
  - The code is stored hashed with its row id, lasts 10 minutes and allows 5 tries.
  - `POST /v1/me/fresh-sign-in/verify` with the code: 204 confirms that session; else 422 `wrong_code`.
    - A value that isn't 6 digits uses no try.
  - `GET /v1/me/fresh-sign-in` is 204 for a fresh session, else 401 `reauth_required` (R-217).
    - Privy adds and removes a passkey in the browser, so Forwend's screens ask here first.
    - It stops a stale browser left signed in from changing passkeys in Forwend.
    - It doesn't stop a stolen session calling Privy's API itself: that risk stays open as Q-13.
  - Without an email key the api sends nothing (503 `code_unavailable`): a full sign-in is the only proof then.
- A secret API key (R-144) goes in the same header: `Authorization: Bearer fw_test_…`.
  - It works only on its profile's routes whose permission is in its scopes, and only for its store's invoices.
  - It never passes a `FreshSignIn` route (403), and `/v1/me` and the other routes for a person answer 401.
  - An unknown, revoked or expired key is 401 `invalid_api_key`; each key has its own rate limit, as a user has.
- Public routes (checkout reads) are marked `security: []` in the spec. No other route is public by default.
  - `/healthz` is also public and uses its own status response. `GET /v1/status` is public too.
- Profile-scoped routes let in the profile's owner and its members (R-138), and give anyone else 403.
  - An unknown or malformed profile ID is 403 too, so callers can't probe which profiles exist.
  - Each route asks for one permission from the map in `internal/auth/access.go`, never a role name (D-93).
  - A member whose role lacks the permission gets 403. The owner has every permission.
  - Developer and Finance members reach only their assigned stores for the invoice and store permissions.
  - Their store and invoice lists, events and Owed leave the other stores out.
  - Another store's invoice is 404 `invoice_not_found`, and another store is 404 `store_not_found`.
  - Their create takes their first store by default; another store, or none to take, is 422.
  - A Revise of another store's invoice is 404 `invoice_not_found`.
  - A member without `tokens.write` who changes a store's `tokensOff` gets 403.
  - `GET /v1/me` lists the user's own profiles, then the ones they are a member of, each with `role`.
  - Each profile also lists its `permissions`, so the app shows only what the role can use.
- `GET /v1/records/{kind}/{recordId}` names the person's profile that holds a record, and the record's `livemode` (R-269).
  - It reads both modes, so the app can offer the right profile or Developer mode for a link.
  - `kind` is a page of the app: `invoices`, `payments`, `links`, `jobs`, `clients` or `stores`.
  - A record that the person's role or stores can't reach is 404 `record_not_found`, like one that doesn't exist.
- `internal/auth` verifies the token locally.
  - ES256 only, issuer `privy.io`, audience = app ID, `exp` required, `sub` = the user's Privy DID.
  - It needs a `sid` with no `linked_accounts`: Privy signs identity tokens for the app too, and they must not work as bearer tokens.
  - The key is the one the token's `kid` names among those at `PRIVY_JWKS_URL`, loaded at startup (R-29).
  - Privy publishes more than one key. `PRIVY_JWKS_URL` must be https.
  - An unknown `kid` fetches the keys again at most once a minute.
  - A known one makes no network call while the list is younger than an hour.
  - An older list is fetched again first, so a key Privy withdrew stops verifying (R-30).
  - If Privy is unreachable, the last list verifies for 10 more minutes (`KeyGrace`), then nothing does.
  - The Privy Go SDK (D-12) has no local token check, so this uses `golang-jwt/jwt/v5`, as in
    [Privy's Go guide](https://docs.privy.io/authentication/user-authentication/access-tokens).
- `mid.RequireUser` (or `mid.RequireKey` for a key) and `mid.RequireAccess` wrap the protected handlers.
  - They run through the `mid.Guards` (`SignedIn`, `Can`, `FreshSignIn`, `SigningCheck`, `FreshSignedIn`) each module's `routes.go` applies.
  - `/v1/me` and `POST /v1/profiles` act only for the token's user.
  - `profileRoutes` in `internal/httpapi/tests/profiles_test.go` lists every `{profileId}` route.
    It checks that another user gets 403 on each.

## Errors

- One shape: `{ "error": { "code": "invoice_not_found", "message": "…" } }`. Codes are snake_case and listed in the spec.
  - `TestOpenAPIErrorCodesMatchTheAPI` keeps the spec's `Error.code` enum to the codes the API writes.
- 400 malformed, 401 no or bad token, 403 not yours, 404 missing, 409 conflict, 422 invalid value, 429 too many requests.
- 503: something the request needs is not ready or can't be reached now; the same request can try again.
  - Examples: a network the worker has not scanned yet (`network_not_ready`), or a fee that can't be priced (`network_fee_unavailable`).
- 500 anything else.
- A profile's invoices have at most 1,000 receive addresses open at once and 500 made a day: 422 above (`invoice.MaxOpen`, `invoice.MaxPerDay`).
  - Each option of a payer-chooses invoice counts.
  - Its payment links' payments and its checkout sessions have the same limits, each counted apart (R-188).
  - So that traffic never blocks the owner.
  - A link payment or checkout session that expired unpaid leaves the day's count.
- A 500 never shows internal details. `httpio.WriteError` maps sentinel errors to codes in one place.

## Rate limits

The buckets are in `internal/httpapi/mid/ratelimit.go`. Per-route limits are constants in their module's `routes.go`
(cross-chain's in `internal/httpapi/invoiceapi/crosschain.go`).

- Each caller has a token bucket: a request takes a token, and tokens come back at a fixed rate up to the burst size.
- An empty bucket answers 429 `rate_limited` with `Retry-After` in whole seconds, when the next token is back.
  It runs nothing else.
- A domain's "too soon" error (`invoice.TooSoonError`) answers the same 429 through `httpio.WriteError`.
- Routes that need a token: per Privy user or per API key, after it is checked; 2 requests a second, 60 at once.
  - `API_USER_BURST` raises the 60. Only the live e2e sets it (1000): all its tests sign in as one user (D-85).
- `POST /v1/invoices/{payToken}/recheck` (Check status, R-55) reads a chain RPC, so it is limited in the api.
  - One check per invoice every 5 minutes, kept in Postgres so every replica agrees (`invoice_rechecks.checked_at`).
  - The invoice read gives `nextCheckAt`, so a reloaded page still waits.
  - A per-process bucket of 1 a second, 10 at once, serves everyone together.
  - Each owner's invoices (one user, all profiles) take from the owner's own bucket first: 3 at once, then one every 5 s.
    So one account can't empty the shared one.
  - Both answer 429 with `Retry-After`. A chain that can't be read answers 503 `network_unavailable`.
  - Until an option has money it checks every option's address: the payer may have paid any.
  - The answer is an option holding more than recorded, else the shown one.
  - An option whose network does not answer is listed in `unreadable`; the others are still checked.
  - When the shown option can't be read and no other holds unrecorded money, it is 503.
    Another option's empty read never answers for it.
  - A rescan is asked only when the address holds more than is recorded and no rescan finished in the last 10 minutes.
    So money no log explains doesn't start a full rescan on every press.
- `POST /v1/invoices/{payToken}/views` (R-125): per link, 5 at once, then one every 5 s. It slows a run-up of one link's
  count; it can't stop one.
- `POST /v1/links/{slug}/visits` (R-142): per link, 5 at once, then one every 5 s.
- `POST /v1/links/{slug}/pay` makes a checkout, so it has its own limits (R-142).
  - Per payer: 5 at once, then one every 10 s. The payer is the last `X-Forwarded-For` address when
    `TRUST_PROXY_HEADER=1`, which a proxy in front (Traefik on staging) sets. Without it every caller looks alike, so
    the budget is per link.
  - Per owner: 12 at once, then one every 2 s, so one account can't empty the budget of all links.
  - For all links together: 20 at once, then one a second.
  - The last two are spent only by a Pay that makes an invoice (R-117).
  - It is asked just before the insert, so any Pay that makes no invoice spends none, a repeated key included.
- `POST /v1/jobs/{token}/accept` makes an invoice, so it has its own limits. Accepting a change has its own per-link
  limit and shares the one for everyone.
  - Per link: 3 at once, then one every 10 s.
  - For everyone together: 20 at once, then 5 a second, spent only by an accept that changes a job (R-117).
  - A bad body, an unknown link or a job already accepted answers before it.
- The other public routes have no limit in the api.
  - They are `GET /v1/invoices/{payToken}`, its `/embed` check, `GET /v1/jobs/{token}`, `GET /v1/links/{slug}`,
    both PDFs, `GET /v1/stores/{storeId}/logo.png` and `POST /v1/reminders/{token}/stop`.
  - Next's `/api` rewrite adds no `X-Forwarded-For` of its own and passes a client's header through unchanged.
  - So the api sees one address for every payer and cannot trust the header.
  - Limit them per IP at the load balancer or edge (Q-8), and keep the api reachable only through it.
  - `/healthz` has no limit. `GET /v1/status` has none either: each api reads it at most every 15 s.
- The buckets live in each api process (D-72): with N replicas behind a load balancer a caller gets up to N times the rate.
  - [Scaling](architecture.md#scaling) covers moving them to a shared store.
- A key over 128 characters, or a new one once 100,000 buckets are held, shares one overflow bucket.
  - A public route's key comes from its path, which anyone can make up.
- How the web handles 429: [web architecture](../web/architecture.md).

## Handlers and tests

- Module layout: [rules.md](rules.md). Handlers hold no SQL and no business rules. API tests go through the whole
  router in `internal/httpapi/tests/`, one file per feature.
- Each route has a test for success and for every error code it can return, on real Postgres.
