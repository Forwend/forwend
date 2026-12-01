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
            type: "0.2.1 · Node ≥20",
            description:
              "Checkout sessions, payments, invoices, stores, webhook events and signature verification. No runtime dependencies.",
          },
          {
            name: "@forwend/js",
            type: "0.1.1 · browser",
            description: "mountCheckout, payUrl and linkUrl.",
          },
          {
            name: "@forwend/react",
            type: "0.1.1 · React 18 / 19",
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
        id: "2026-12-01",
        title: "2026-12-01 · Smaller answers",
        points: [
          "Answers are gzip-compressed when the client sends Accept-Encoding: gzip. Webhook payloads are unchanged.",
          "invoices.list returns short rows. The invoice reads (get, create, cancel, reopen, send) no longer carry purpose, documentKind, pickedOptionId, brand, netAmount, recipient, factory, receiveAddress, settleDeadline, refundStatus, settlementTxHash, wallet, crossChainOn or updates; their options drop receiveAddress, network and closesAt.",
          "The pay page read (GET /v1/invoices/{payToken}) drops purpose, payToken, supplyDate, netAmount, refundStatus, settlementTxHash, settledAt and canceledAt. Invoice events drop purpose, documentKind and token. Owed drops purpose and documentKind, and its totals drop chainId, token and symbol. The fees preview drops feesPaidBy, and its options drop chainId and token.",
          "payments.list rows drop networkFee, platformFee, netAmount, feesPaidBy, purpose, refundStatus, hostedUrl and payToken; crossChain is true or false. payments.get drops customerName and customerEmail (read customer), purpose, token, networkFee, platformFee, netAmount, feesPaidBy, refundStatus, dueDate, deliveries, deliveryCount, deliveriesTruncated and snapshotAt; its options drop netAmount, receiveAddress, closesAt, paymentStatus, refundStatus and coverage.",
          "checkoutSessions.create returns sessionId and a short payment, without status; checkoutSessions.get returns payment.paymentStatus and payment.reference; checkoutSessions.expire answers 204.",
          "These answer 204 with no body: saving a client, store, store logo (and removing it), link or webhook endpoint; a webhook test; invoice reminders, details and stop repeat; the records currency; accepting a job or a job change. Saving a member answers {} or {toRoll}; an invite answers {email}; creating or rolling a key answers {secret}.",
          "Balances, balance history, activity, transactions, prices and sends drop fields no reader uses, such as estimatedUsdTotal, per-day USD figures, a transaction's usdValue and a price's stale flag. The next forwend release types the new answers; forwend 0.2.1 still types the old ones.",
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
