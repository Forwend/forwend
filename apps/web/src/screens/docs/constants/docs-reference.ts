import type { DocsArticle } from "../types/docs";

export const REFERENCE_PAGES: readonly DocsArticle[] = [
  {
    slug: "reference/errors",
    group: "Reference",
    title: "Errors",
    description: "Use stable error codes to decide whether to retry or fix a request.",
    sections: [
      {
        id: "shape",
        title: "Error response",
        paragraphs: [
          "Errors have an HTTP status and {error: {code, message}}. The message is for people and can change. Act on the code.",
        ],
        code: {
          language: "JSON",
          code: '{\n  "error": {\n    "code": "idempotency_conflict",\n    "message": "The idempotency key was used for a different request"\n  }\n}',
        },
      },
      {
        id: "codes",
        title: "Common status codes",
        fields: [
          {
            name: "400 malformed_request",
            type: "fix request",
            description:
              "Malformed JSON or a missing/invalid required header. Some invalid list parameters also return 400.",
          },
          {
            name: "401 unauthorized / invalid_api_key",
            type: "fix authentication",
            description: "Missing Bearer credentials, or an invalid, revoked or expired key.",
          },
          {
            name: "403 forbidden",
            type: "fix access",
            description: "Wrong profile or missing scope.",
          },
          {
            name: "404 invoice_not_found / payment_not_found / store_not_found",
            type: "check identity",
            description: "No such object in the profile, store and mode the key can read.",
          },
          {
            name: "409 idempotency_conflict",
            type: "resolve conflict",
            description:
              "A reused key came with different purchase terms. Don’t just switch to a new key.",
          },
          {
            name: "409 billing_details_required",
            type: "complete setup",
            description: "Save profile billing details in the app before creating a payment.",
          },
          {
            name: "422 invalid_value",
            type: "fix value",
            description: "A field, token choice or store breaks the operation’s rules.",
          },
          {
            name: "429 rate_limited",
            type: "retry later",
            description: "Wait the seconds provided in Retry-After.",
          },
          {
            name: "500 internal",
            type: "retry carefully",
            description:
              "Unexpected server error. Retry creates with the original idempotency key.",
          },
          {
            name: "503 network_not_ready",
            type: "retry later",
            description: "The network is not ready yet.",
          },
        ],
      },
      {
        id: "retries",
        title: "Retry without duplicating an order",
        paragraphs: [
          "After a timeout or a failure you can retry, reuse the original idempotency key. Before you create another attempt for an order, read its saved session.",
          "Don’t retry a validation failure unchanged. Keep server secrets out of logs and error messages.",
        ],
        links: [{ label: "Idempotency rules", slug: "reference/request-rules" }],
      },
    ],
  },
  {
    slug: "reference/request-rules",
    group: "Reference",
    title: "Idempotency, pages and metadata",
    description: "Rules for safe retries, pages, metadata and money.",
    sections: [
      {
        id: "idempotency",
        title: "Idempotency",
        paragraphs: [
          "Idempotency stops a retried request from making a duplicate. Create requests need an Idempotency-Key header of 1 to 255 UTF-8 bytes.",
          "The same profile, key and normalized request return the existing object with HTTP 200. A changed body returns 409 idempotency_conflict. New objects return 201.",
          "Save one key for each purchase attempt. A new random key on every retry turns this protection off.",
        ],
      },
      {
        id: "pagination",
        title: "Pagination",
        paragraphs: [
          "Invoice, checkout-session and webhook-event lists return {items, nextCursor}, newest first. limit accepts 1–100 and defaults to 50.",
          "Pass nextCursor as cursor for the next request. A null nextCursor means there are no more pages. Keep any filters the same while paging.",
          "The store and token endpoints return the whole list at once, without pages.",
        ],
        code: { language: "JSON", code: '{\n  "items": [],\n  "nextCursor": null\n}' },
      },
      {
        id: "metadata",
        title: "Metadata",
        paragraphs: [
          "Attach your own order identifier with metadata at create time. You can set up to 20 keys, each 1–40 letters, digits, underscores or hyphens.",
          "Values are one line of plain text, up to 500 characters. Metadata can’t be changed later. It shows in owner reads and webhooks, and defaults to {}.",
          "Pay pages and PDFs don’t show metadata. Keep credentials, secrets and payment authorizations out of it.",
        ],
      },
      {
        id: "money",
        title: "Money representation",
        paragraphs: [
          "amountUsd is an exact decimal string such as 1250.00. amount is an integer string in token base units. Never use floating-point math for money.",
          "With six decimals, 1250 tokens are 1250000000 base units. Use bigint for math and keep amounts as strings in JSON.",
          "Identify a token by chainId and contract address together, never by its symbol or icon.",
        ],
        links: [{ label: "Tokens reference", slug: "api/tokens" }],
      },
    ],
  },
  {
    slug: "reference/networks",
    group: "Reference",
    title: "Networks and tokens",
    description: "Live and test networks, with their exact chain IDs.",
    sections: [
      {
        id: "live",
        title: "Live networks",
        paragraphs: [
          "Live mode takes real money on these networks. A profile accepts what it has turned on; read it from the API.",
        ],
        fields: [
          {
            name: "Base · 8453",
            type: "USDC · 6 decimals",
            description: "USDC at 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913.",
          },
          {
            name: "Arbitrum · 42161",
            type: "USDC · 6 decimals",
            description:
              "Native USDC at 0xaf88d065e77c8cC2239327C5EDb3A432268e5831. Bridged USDC.e is not accepted.",
          },
          {
            name: "Arc · 5042",
            type: "USDC · 6 decimals",
            description: "USDC at 0x3600000000000000000000000000000000000000, also Arc’s gas.",
          },
          {
            name: "Tempo · 4217",
            type: "OUSD · 6 decimals",
            description:
              "OUSD at 0x20c0000000000000000000006a37da5c996874be. Off by default for profiles.",
          },
        ],
      },
      {
        id: "pairs",
        title: "Test networks (Developer mode)",
        paragraphs: ["Developer mode uses these networks. Their tokens have no value."],
        fields: [
          {
            name: "Base Sepolia · 84532",
            type: "USDC · 6 decimals",
            description: "Read the enabled token contracts from the API.",
          },
          {
            name: "Arbitrum Sepolia · 421614",
            type: "USDC · 6 decimals",
            description: "Read the enabled token contracts from the API.",
          },
          {
            name: "Arc Testnet · 5042002",
            type: "USDC · 6 decimals",
            description: "Read the enabled token contracts from the API.",
          },
          {
            name: "Tempo Moderato · 42431",
            type: "OUSD · 6 decimals",
            description: "OUSD is off by default for profiles. Turn it on to use it.",
          },
        ],
      },
      {
        id: "enabled",
        title: "Check what your integration accepts",
        paragraphs: [
          "Call GET /v1/profiles/{profileId}/tokens with tokens.read. It lists the enabled tokens, each with the profile’s on switch.",
          "A store can turn more tokens off. A payment’s options list the token and network pairs it really accepts.",
          "A USDT logo or metadata does not mean USDT payments are on.",
        ],
        links: [
          { label: "Token API", slug: "api/tokens" },
          { label: "Developer mode", slug: "start/test-mode" },
        ],
      },
    ],
  },
  {
    slug: "updates/versions",
    group: "Updates",
    title: "Packages and compatibility",
    description: "Published packages and the API’s change policy.",
    sections: [
      {
        id: "packages",
        title: "Verified package versions",
        fields: [
          {
            name: "forwend",
            type: "0.3.2, Node ≥20",
            description:
              "Checkout sessions, payments, invoices, stores, webhook events, AI agent payments and signature verification. No runtime dependencies.",
          },
          {
            name: "@forwend/js",
            type: "0.1.1, browser",
            description: "mountCheckout, payUrl and linkUrl.",
          },
          {
            name: "@forwend/react",
            type: "0.1.2, React 18 / 19",
            description: "Checkout, PaymentElement and PayButton.",
          },
        ],
        paragraphs: ["Checked against the packages published on npm."],
      },
      {
        id: "policy",
        title: "Compatibility policy",
        paragraphs: [
          "Each /v1 answer carries only the fields readers use. New fields, optional parameters, event types and error codes may appear; ignore fields you do not recognize.",
          "A field can be removed from /v1. The changelog lists each removal on the day it ships. Webhook payloads keep their shape.",
        ],
        links: [{ label: "Changelog", slug: "updates/changelog" }],
      },
    ],
  },
  {
    slug: "updates/changelog",
    group: "Updates",
    title: "Changelog",
    description: "Verified releases, newest first.",
    sections: [
      {
        id: "2026-12-23",
        title: "2026-12-23, Transaction types",
        points: [
          "Money in from outside Forwend is classified income in GET /v1/profiles/{profileId}/transactions and transactions.csv; the value unclassified is gone. A payment sent back to the profile's own wallet is refund.",
          "Removed: PUT /v1/profiles/{profileId}/transactions/{chainId}/{txHash}/{logIndex}/label, the transaction field labelable, and the error codes transaction_not_found and not_labelable. Types saved before still show.",
        ],
      },
      {
        id: "2026-12-21",
        title: "2026-12-21, SDK patch releases",
        points: [
          "forwend 0.3.2 hardens forwend/x402 (releasing on post-header errors, disconnects and buffer overflow, deduplicating requirement fetches, failing fast without an API key, and isolating throwing callbacks), streams verifyWebhook HMAC, adds retry jitter, and syncs CrossChain types with the API.",
          "@forwend/react 0.1.2 updates Checkout and PaymentElement title in place without reloading the frame when title, initialHeight or readyTimeout changes.",
        ],
      },
      {
        id: "2026-12-02",
        title: "2026-12-02 · Agent payments",
        points: [
          "New x402 routes charge AI agents per request: GET /v1/profiles/{profileId}/x402/requirements, POST and GET /v1/profiles/{profileId}/x402/payments, and POST …/x402/payments/{agentPaymentId}/settle and …/release.",
          "forwend 0.3.0 adds forwend/x402 with paid() and Forwend.x402, and types the smaller API answers.",
          "Agent payments take prices from 0.001 USD, in the API and in forwend 0.3.1.",
        ],
        links: [{ label: "Charge AI agents", slug: "collect/ai-agents" }],
      },
      {
        id: "2026-12-01",
        title: "2026-12-01 · Smaller answers",
        points: [
          "Answers are gzip-compressed when the client sends Accept-Encoding: gzip. Webhook payloads are unchanged.",
          "invoices.list returns short rows. The invoice reads (get, create, cancel, reopen, send) no longer carry purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, crossChainOn or updates; their options drop receiveAddress, network and closesAt.",
          "The pay page read (GET /v1/invoices/{payToken}) drops purpose, payToken, supplyDate, netAmount, refundStatus, settlementTxHash, settledAt and canceledAt. Invoice events drop purpose, documentKind and token. Owed drops purpose and documentKind, and its totals drop chainId, token and symbol. The fees preview drops feesPaidBy, and its options drop chainId and token.",
          "payments.list rows drop networkFee, platformFee, netAmount, feesPaidBy, purpose, refundStatus, hostedUrl and payToken; crossChain is true or false. payments.get drops customerName and customerEmail (read customer), purpose, token, networkFee, platformFee, netAmount, feesPaidBy, refundStatus, dueDate, deliveries, deliveryCount, deliveriesTruncated and snapshotAt; its options drop netAmount, receiveAddress, closesAt, paymentStatus, refundStatus and coverage.",
          "checkoutSessions.create returns sessionId and a short payment, without status; checkoutSessions.get returns payment.paymentStatus and payment.reference; checkoutSessions.expire answers 204.",
          "These answer 204 with no body: saving a client, store, store logo (and removing it), link or webhook endpoint; a webhook test; invoice reminders, details and stop repeat; the records currency; accepting a job or a job change. Saving a member answers {} or {toRoll}; an invite answers {email}; creating or rolling a key answers {secret}.",
          "Balances, balance history, activity, transactions, prices and sends drop fields no reader uses, such as estimatedUsdTotal, per-day USD figures, a transaction's usdValue and a price's stale flag. The next forwend release (0.3.0) types the new answers; forwend 0.2.1 still types the old ones.",
        ],
      },
      {
        id: "2026-12-01-removed",
        title: "2026-12-01 · Every removed field",
        paragraphs: [
          "Each route below lost these answer fields. A field under a removed object is not listed again.",
        ],
        points: [
          "POST /v1/profiles/{profileId}/checkout-sessions: status, payment.receipts, payment.customerName, payment.customerEmail, payment.amounts.reconciliationStatus, payment.amounts.hasPolicyException, payment.amounts.receiver, payment.amounts.payable, payment.amounts.settled, payment.amounts.fees, payment.amounts.refunded, payment.amounts.observedRefunded, payment.amounts.lastReturnTxHash, payment.amounts.unreconciled, payment.optionId, payment.decimals, payment.source, payment.purpose, payment.documentKind, payment.storeId, payment.linkId, payment.token, payment.amount, payment.networkFee, payment.platformFee, payment.netAmount, payment.feesPaidBy, payment.settlementStatus, payment.refundStatus, payment.wallet, payment.dueDate, payment.createdAt, payment.crossChain.",
          "GET /v1/profiles/{profileId}/checkout-sessions/{sessionId}: sessionId, status, payment.receipts, payment.customerName, payment.customerEmail, payment.amounts, payment.paymentId, payment.optionId, payment.optionLocked, payment.optionCount, payment.symbol, payment.decimals, payment.source, payment.purpose, payment.documentKind, payment.number, payment.storeId, payment.storeName, payment.linkId, payment.livemode, payment.title, payment.chainId, payment.token, payment.amount, payment.networkFee, payment.platformFee, payment.netAmount, payment.feesPaidBy, payment.settlementStatus, payment.refundStatus, payment.state, payment.wallet, payment.dueDate, payment.confirming, payment.closed, payment.createdAt, payment.closesAt, payment.hostedUrl, payment.payToken, payment.crossChain.",
          "POST /v1/profiles/{profileId}/checkout-sessions/{sessionId}/expire: now answers 204 with no body.",
          "GET /v1/profiles/{profileId}/payments: items[].receipts[].token, items[].receipts[].held, items[].amounts.reconciliationStatus, items[].amounts.hasPolicyException, items[].amounts.receiver, items[].amounts.observedRefunded, items[].amounts.lastReturnTxHash, items[].amounts.unreconciled, items[].purpose, items[].documentKind, items[].storeId, items[].linkId, items[].token, items[].networkFee, items[].platformFee, items[].netAmount, items[].feesPaidBy, items[].refundStatus, items[].dueDate, items[].closesAt, items[].hostedUrl, items[].payToken, items[].crossChain.provider, items[].crossChain.quoteId, items[].crossChain.assetId, items[].crossChain.blockchain, items[].crossChain.symbol, items[].crossChain.decimals, items[].crossChain.depositAddress, items[].crossChain.refundTo, items[].crossChain.amountIn, items[].crossChain.minAmountIn, items[].crossChain.amountOut, items[].crossChain.status, items[].crossChain.deposited, items[].crossChain.delivered, items[].crossChain.refunded, items[].crossChain.refundReason, items[].crossChain.originTxs, items[].crossChain.destinationTxs, items[].crossChain.shownUntil, items[].crossChain.deadline, items[].crossChain.createdAt, items[].crossChain.depositSeenAt, items[].crossChain.convertedAt, items[].crossChain.signed.",
          "GET /v1/profiles/{profileId}/payments/{paymentId}: receipts[].chainId, receipts[].token, receipts[].symbol, receipts[].decimals, customerName, customerEmail, amounts.reconciliationStatus, amounts.hasPolicyException, amounts.receiver, amounts.payable, amounts.settled, amounts.fees, amounts.refunded, amounts.observedRefunded, amounts.lastReturnTxHash, amounts.unreconciled, purpose, token, networkFee, platformFee, netAmount, feesPaidBy, refundStatus, dueDate, crossChain.provider, crossChain.quoteId, crossChain.assetId, crossChain.depositAddress, crossChain.refundTo, crossChain.minAmountIn, crossChain.amountOut, crossChain.delivered, crossChain.refundReason, crossChain.destinationTxs[].explorerUrl, crossChain.shownUntil, crossChain.deadline, crossChain.createdAt, crossChain.signed, deliveryCount, deliveriesTruncated, snapshotAt, options[].netAmount, options[].receiveAddress, options[].closesAt, options[].paymentStatus, options[].refundStatus, options[].amounts.reconciliationStatus, options[].amounts.hasPolicyException, options[].amounts.receiver, options[].amounts.held, options[].amounts.fees, options[].amounts.observedRefunded, options[].amounts.lastReturnTxHash, options[].amounts.unreconciled, options[].coverage, options[].settlement.attempts, options[].settlement.createdAt, options[].settlement.nextAttemptAt, options[].settlement.blockNumber, options[].deposits[].from, options[].deposits[].blockNumber, options[].depositsTruncated, deliveries, problems[].asset.chainId, problems[].asset.token.",
          "GET /v1/profiles/{profileId}/payments/attention: snapshotAt, items[].receipts[].token, items[].receipts[].held, items[].amounts.reconciliationStatus, items[].amounts.hasPolicyException, items[].amounts.receiver, items[].amounts.observedRefunded, items[].amounts.lastReturnTxHash, items[].amounts.unreconciled, items[].purpose, items[].documentKind, items[].storeId, items[].linkId, items[].token, items[].networkFee, items[].platformFee, items[].netAmount, items[].feesPaidBy, items[].refundStatus, items[].dueDate, items[].closesAt, items[].hostedUrl, items[].payToken, items[].crossChain.provider, items[].crossChain.quoteId, items[].crossChain.assetId, items[].crossChain.blockchain, items[].crossChain.symbol, items[].crossChain.decimals, items[].crossChain.depositAddress, items[].crossChain.refundTo, items[].crossChain.amountIn, items[].crossChain.minAmountIn, items[].crossChain.amountOut, items[].crossChain.status, items[].crossChain.deposited, items[].crossChain.delivered, items[].crossChain.refunded, items[].crossChain.refundReason, items[].crossChain.originTxs, items[].crossChain.destinationTxs, items[].crossChain.shownUntil, items[].crossChain.deadline, items[].crossChain.createdAt, items[].crossChain.depositSeenAt, items[].crossChain.convertedAt, items[].crossChain.signed, items[].problems[].asset.chainId, items[].problems[].asset.token, items[].problems[].action, items[].problems[].optionId, items[].problems[].endpointId, items[].problems[].eventId, webhooks[].storeId, webhooks[].enabled, webhooks[].livemode, webhooks[].lastProblemAt, webhooks[].action.",
          "POST /v1/me: profiles[].createdAt.",
          "GET /v1/me: profiles[].createdAt.",
          "POST /v1/me/onboarding: profiles[].createdAt.",
          "GET /v1/prices: prices[].symbol, prices[].coinId, prices[].sourceUpdatedAt, prices[].fetchedAt, prices[].stale.",
          "POST /v1/profiles: createdAt.",
          "GET /v1/profiles/{profileId}/events: items[].purpose, items[].documentKind, items[].token.",
          "GET /v1/profiles/{profileId}/owed: items[].purpose, items[].documentKind, totals[].chainId, totals[].token, totals[].symbol.",
          "GET /v1/profiles/{profileId}/fees: feesPaidBy, options[].chainId, options[].token.",
          "GET /v1/profiles/{profileId}/billing-details: updatedAt.",
          "PUT /v1/profiles/{profileId}/billing-details: updatedAt.",
          "GET /v1/profiles/{profileId}/clients: items[].updatedAt.",
          "PUT /v1/profiles/{profileId}/clients/{clientId}: now answers 204 with no body.",
          "PUT /v1/profiles/{profileId}/tokens: tokens[].network.",
          "PUT /v1/profiles/{profileId}/stores/{storeId}: now answers 204 with no body.",
          "PUT /v1/profiles/{profileId}/stores/{storeId}/logo: now answers 204 with no body.",
          "DELETE /v1/profiles/{profileId}/stores/{storeId}/logo: now answers 204 with no body.",
          "GET /v1/profiles/{profileId}/invoices: items[].amounts, items[].purpose, items[].documentKind, items[].optionId, items[].optionLocked, items[].pickedOptionId, items[].supplyDate, items[].reference, items[].agreedValue, items[].senderName, items[].returnUrl, items[].brand, items[].issuer, items[].livemode, items[].networkFee, items[].platformFee, items[].netAmount, items[].feesPaidBy, items[].recipient, items[].factory, items[].receiveAddress, items[].expiresAt, items[].settleDeadline, items[].settlementStatus, items[].refundStatus, items[].settlementTxHash, items[].createdAt, items[].linkId, items[].client.address, items[].client.country, items[].client.taxId, items[].store.storeId, items[].wallet.",
          "POST /v1/profiles/{profileId}/invoices: amounts.receiver, amounts.settled, amounts.fees, amounts.refunded, purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, depositSummary.count, depositSummary.pendingAmount, deposits[].txHash, deposits[].logIndex, deposits[].from, deposits[].blockNumber, deposits[].blockTime, options[].amounts.receiver, options[].amounts.settled, options[].amounts.fees, options[].amounts.refunded, options[].closesAt, options[].network, options[].netAmount, options[].receiveAddress, options[].depositSummary, options[].deposits[].txHash, options[].deposits[].logIndex, options[].deposits[].from, options[].deposits[].blockNumber, options[].deposits[].blockTime, replacedBy.payToken, crossChain.provider, crossChain.quoteId, crossChain.assetId, crossChain.depositAddress, crossChain.refundTo, crossChain.minAmountIn, crossChain.amountOut, crossChain.delivered, crossChain.refunded, crossChain.refundReason, crossChain.originTxs, crossChain.destinationTxs, crossChain.shownUntil, crossChain.deadline, crossChain.createdAt, crossChain.depositSeenAt, crossChain.convertedAt, crossChain.signed, crossChainOn, updates, history[].optionId, history[].amount, history[].asset, history[].txHash, history[].related.invoiceId, history[].related.payToken, replaces.payToken.",
          "GET /v1/profiles/{profileId}/invoices/{invoiceId}: amounts.receiver, amounts.settled, amounts.fees, amounts.refunded, purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, depositSummary.count, depositSummary.pendingAmount, deposits[].txHash, deposits[].logIndex, deposits[].from, deposits[].blockNumber, deposits[].blockTime, options[].amounts.receiver, options[].amounts.settled, options[].amounts.fees, options[].amounts.refunded, options[].closesAt, options[].network, options[].netAmount, options[].receiveAddress, options[].depositSummary, options[].deposits[].txHash, options[].deposits[].logIndex, options[].deposits[].from, options[].deposits[].blockNumber, options[].deposits[].blockTime, replacedBy.payToken, crossChain.provider, crossChain.quoteId, crossChain.assetId, crossChain.depositAddress, crossChain.refundTo, crossChain.minAmountIn, crossChain.amountOut, crossChain.delivered, crossChain.refunded, crossChain.refundReason, crossChain.originTxs, crossChain.destinationTxs, crossChain.shownUntil, crossChain.deadline, crossChain.createdAt, crossChain.depositSeenAt, crossChain.convertedAt, crossChain.signed, crossChainOn, updates, history[].optionId, history[].amount, history[].asset, history[].txHash, history[].related.invoiceId, history[].related.payToken, replaces.payToken.",
          "POST /v1/profiles/{profileId}/invoices/{invoiceId}/cancel: amounts.receiver, amounts.settled, amounts.fees, amounts.refunded, purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, depositSummary.count, depositSummary.pendingAmount, deposits[].txHash, deposits[].logIndex, deposits[].from, deposits[].blockNumber, deposits[].blockTime, options[].amounts.receiver, options[].amounts.settled, options[].amounts.fees, options[].amounts.refunded, options[].closesAt, options[].network, options[].netAmount, options[].receiveAddress, options[].depositSummary, options[].deposits[].txHash, options[].deposits[].logIndex, options[].deposits[].from, options[].deposits[].blockNumber, options[].deposits[].blockTime, replacedBy.payToken, crossChain.provider, crossChain.quoteId, crossChain.assetId, crossChain.depositAddress, crossChain.refundTo, crossChain.minAmountIn, crossChain.amountOut, crossChain.delivered, crossChain.refunded, crossChain.refundReason, crossChain.originTxs, crossChain.destinationTxs, crossChain.shownUntil, crossChain.deadline, crossChain.createdAt, crossChain.depositSeenAt, crossChain.convertedAt, crossChain.signed, crossChainOn, updates, history[].optionId, history[].amount, history[].asset, history[].txHash, history[].related.invoiceId, history[].related.payToken, replaces.payToken.",
          "POST /v1/profiles/{profileId}/invoices/{invoiceId}/send: amounts.receiver, amounts.settled, amounts.fees, amounts.refunded, purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, depositSummary.count, depositSummary.pendingAmount, deposits[].txHash, deposits[].logIndex, deposits[].from, deposits[].blockNumber, deposits[].blockTime, options[].amounts.receiver, options[].amounts.settled, options[].amounts.fees, options[].amounts.refunded, options[].closesAt, options[].network, options[].netAmount, options[].receiveAddress, options[].depositSummary, options[].deposits[].txHash, options[].deposits[].logIndex, options[].deposits[].from, options[].deposits[].blockNumber, options[].deposits[].blockTime, replacedBy.payToken, crossChain.provider, crossChain.quoteId, crossChain.assetId, crossChain.depositAddress, crossChain.refundTo, crossChain.minAmountIn, crossChain.amountOut, crossChain.delivered, crossChain.refunded, crossChain.refundReason, crossChain.originTxs, crossChain.destinationTxs, crossChain.shownUntil, crossChain.deadline, crossChain.createdAt, crossChain.depositSeenAt, crossChain.convertedAt, crossChain.signed, crossChainOn, updates, history[].optionId, history[].amount, history[].asset, history[].txHash, history[].related.invoiceId, history[].related.payToken, replaces.payToken.",
          "PUT /v1/profiles/{profileId}/invoices/{invoiceId}/reminders: now answers 204 with no body.",
          "POST /v1/profiles/{profileId}/invoices/{invoiceId}/reopen: amounts.receiver, amounts.settled, amounts.fees, amounts.refunded, purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, depositSummary.count, depositSummary.pendingAmount, deposits[].txHash, deposits[].logIndex, deposits[].from, deposits[].blockNumber, deposits[].blockTime, options[].amounts.receiver, options[].amounts.settled, options[].amounts.fees, options[].amounts.refunded, options[].closesAt, options[].network, options[].netAmount, options[].receiveAddress, options[].depositSummary, options[].deposits[].txHash, options[].deposits[].logIndex, options[].deposits[].from, options[].deposits[].blockNumber, options[].deposits[].blockTime, replacedBy.payToken, crossChain.provider, crossChain.quoteId, crossChain.assetId, crossChain.depositAddress, crossChain.refundTo, crossChain.minAmountIn, crossChain.amountOut, crossChain.delivered, crossChain.refunded, crossChain.refundReason, crossChain.originTxs, crossChain.destinationTxs, crossChain.shownUntil, crossChain.deadline, crossChain.createdAt, crossChain.depositSeenAt, crossChain.convertedAt, crossChain.signed, crossChainOn, updates, history[].optionId, history[].amount, history[].asset, history[].txHash, history[].related.invoiceId, history[].related.payToken, replaces.payToken.",
          "PUT /v1/profiles/{profileId}/invoices/{invoiceId}/details: now answers 204 with no body.",
          "POST /v1/profiles/{profileId}/invoices/{invoiceId}/repeat/stop: now answers 204 with no body.",
          "POST /v1/profiles/{profileId}/jobs: issuer, payments[].payToken.",
          "GET /v1/profiles/{profileId}/jobs/{jobId}: issuer, payments[].payToken.",
          "POST /v1/profiles/{profileId}/jobs/{jobId}/payments/{position}/done: issuer, payments[].payToken.",
          "POST /v1/profiles/{profileId}/jobs/{jobId}/payments: issuer, payments[].payToken.",
          "GET /v1/profiles/{profileId}/balances: tokens[].livemode, tokens[].finalizedBlock, estimatedUsdTotal.",
          "GET /v1/profiles/{profileId}/activity: items[].token, items[].settlementStatus, items[].purpose, items[].documentKind.",
          "GET /v1/profiles/{profileId}/transactions: items[].token, items[].blockNumber, items[].usdValue, items[].payment.purpose, items[].payment.documentKind.",
          "PUT /v1/profiles/{profileId}/records-currency: now answers 204 with no body.",
          "GET /v1/profiles/{profileId}/balance-history: points[].estimatedUsd, points[].receivedUsd, points[].sentUsd, tokens[].symbol, tokens[].livemode.",
          "POST /v1/jobs/{token}/accept: now answers 204 with no body.",
          "POST /v1/jobs/{token}/payments/{position}/accept: now answers 204 with no body.",
          "GET /v1/invoices/{payToken}: amounts.receiver, amounts.settled, amounts.fees, amounts.refunded, purpose, payToken, supplyDate, issuer.address, issuer.country, issuer.taxId, issuer.email, netAmount, refundStatus, settlementTxHash, settledAt, canceledAt, deposits[].from, options[].amounts.receiver, options[].amounts.settled, options[].amounts.fees, options[].amounts.refunded, options[].network, options[].netAmount, options[].deposits[].from, replacedBy.invoiceId, crossChain.provider, crossChain.depositAddress, crossChain.minAmountIn, crossChain.amountOut, crossChain.refundReason, crossChain.destinationTxs[].explorerUrl, crossChain.createdAt.",
          "GET /v1/invoices/{payToken}/crosschain/tokens: tokens[].contract.",
          "GET /v1/invoices/{payToken}/crosschain/price: quoteId, token, depositAddress, amountOut, refundTo, shownUntil, deadline, createdAt, signed.",
          "POST /v1/invoices/{payToken}/crosschain/quotes: token, depositAddress, amountIn, minAmountIn, amountOut, amountInUsd, amountOutUsd, refundFee, timeEstimate, refundTo, deadline, createdAt.",
          "GET /v1/profiles/{profileId}/members: members[].toRoll, members[].createdAt, invites[].createdAt.",
          "PUT /v1/profiles/{profileId}/members/{memberId}: memberId, email, role, stores, createdAt.",
          "POST /v1/profiles/{profileId}/invites: inviteId, role, stores, createdAt, expiresAt.",
          "GET /v1/profiles/{profileId}/links: links[].storeId, links[].feesPaidBy, links[].createdAt, links[].updatedAt.",
          "PUT /v1/profiles/{profileId}/links/{linkId}: now answers 204 with no body.",
          "POST /v1/links/{slug}/pay: paymentId, sessionId.",
          "GET /v1/profiles/{profileId}/sends: sends[].sendId, sends[].feePaid, sends[].token, sends[].from, sends[].status, sends[].final, sends[].failure, sends[].networkFee, sends[].gas, sends[].warnings, sends[].privyRequest.",
          "POST /v1/profiles/{profileId}/sends: feePaid, toProfileId, createdAt.",
          "GET /v1/profiles/{profileId}/sends/fee: paidBy.",
          "GET /v1/profiles/{profileId}/sends/{sendId}: feePaid, toProfileId, createdAt.",
          "POST /v1/profiles/{profileId}/sends/{sendId}/approve: feePaid, toProfileId, createdAt.",
          "POST /v1/profiles/{profileId}/sends/{sendId}/submit: feePaid, toProfileId, createdAt.",
          "GET /v1/profiles/{profileId}/keys: keys[].createdAt.",
          "POST /v1/profiles/{profileId}/keys: keyId, name, storeId, livemode, last4, scopes, createdAt, lastUsedAt, expiresAt.",
          "POST /v1/profiles/{profileId}/keys/{keyId}/roll: keyId, name, storeId, livemode, last4, scopes, createdAt, lastUsedAt, expiresAt.",
          "GET /v1/profiles/{profileId}/webhooks: endpoints[].createdAt, endpoints[].updatedAt.",
          "PUT /v1/profiles/{profileId}/webhooks/{endpointId}: now answers 204 with no body.",
          "POST /v1/profiles/{profileId}/webhooks/{endpointId}/test: now answers 204 with no body.",
        ],
      },
      {
        id: "2026-11-11",
        title: "2026-11-11 · Fees, cross-chain payments and full invoice types",
        points: [
          "forwend 0.2.1: networkFee, platformFee, netAmount and feesPaidBy on invoices, payments and their options.",
          "Payments through NEAR Intents carry crossChain; every invoice and payment-option field is typed.",
          "TypeScript only: Invoice and PaymentOption no longer accept unknown keys.",
        ],
      },
      {
        id: "2026-11-08",
        title: "2026-11-08 · Packages match the API",
        points: [
          "forwend 0.2.0: checkout sessions, payment details, stores, invoice cancel, reopen and send, and safe retries.",
          "@forwend/js and @forwend/react 0.1.1 accept only an https base URL, or http on localhost.",
          "Payment reads include payToken, the public token the browser packages take.",
        ],
      },
      {
        id: "2026-10-31",
        title: "2026-10-31 · Browser checkout",
        points: [
          "@forwend/js and @forwend/react 0.1.0 published under the MIT license.",
          "Embedded checkout supports store allowed origins and a full checkout or payment-only layout.",
          "Checkout-session HTTP operations create, read, list and expire store-scoped purchase attempts.",
        ],
      },
      {
        id: "2026-10-26",
        title: "2026-10-26 · Server integration",
        points: [
          "forwend 0.1.0 published for Node, with invoice methods, webhook-event listing and verification.",
          "Webhook-event listing covers 30 days; invoice creates accept immutable metadata.",
          "invoice.open and invoice.reopened events describe removed or reopened payment states.",
        ],
      },
      {
        id: "2026-10-25",
        title: "2026-10-25 · Keys and webhooks",
        points: [
          "Test-mode API keys available in Developers.",
          "Signed webhook delivery, retry history and endpoint signing secrets available.",
        ],
      },
    ],
  },
];
