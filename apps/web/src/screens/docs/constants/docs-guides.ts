import { APP_ROUTES } from "@/shared/config/routes";
import type { DocsArticle } from "../types/docs";
import {
  API_ADDRESS,
  CHECKOUT_REQUEST,
  INVOICE_REQUEST,
  REACT_CHECKOUT,
  WEBHOOK_VERIFY,
  X402_PAID,
} from "./docs-examples";

export const GUIDE_PAGES: readonly DocsArticle[] = [
  {
    slug: "start/choose-an-integration",
    group: "Start here",
    title: "Choose an integration",
    description: "Start with the way you collect payments. Add code only when you need it.",
    next: "start/first-test-payment",
    sections: [
      {
        id: "without-code",
        title: "Collect payments without code",
        paragraphs: [
          "Freelancers can invoice a client for a job or share a payment link. The customer pays on a Forwend payment page and needs no Forwend account.",
          "Businesses can use the same tools. In a merchant profile, a store groups its branding, invoices, checkout sessions and accepted tokens.",
        ],
        links: [
          { label: "Create an invoice", slug: "collect/invoices" },
          { label: "Share a payment link", slug: "collect/payment-links" },
        ],
      },
      {
        id: "with-code",
        title: "Connect your business",
        paragraphs: [
          "Your server creates a checkout session for each purchase attempt. Send the customer to its hosted URL, or embed checkout in your site.",
          "Start with hosted checkout. Before you fulfill orders, add signed webhooks and a status check on your server.",
        ],
        links: [
          { label: "Make a first test payment", slug: "start/first-test-payment" },
          { label: "Embed checkout", slug: "collect/embedded-checkout" },
        ],
      },
      {
        id: "boundaries",
        title: "Profiles, stores and settlement",
        paragraphs: [
          "Each profile has its own wallet. All stores in a merchant profile pay into that wallet. Stores organize sales and permissions; they have no wallets of their own.",
          "A marketplace can use Forwend as a business. Stores do not split payments, pay out to sellers or hold money in escrow.",
          "Agentic payments, bank withdrawals and card payments are planned, not available yet.",
        ],
      },
    ],
  },
  {
    slug: "start/first-test-payment",
    group: "Start here",
    title: "Your first test payment",
    description:
      "Create a hosted checkout, pay with test tokens, and verify the result on your server.",
    previous: "start/choose-an-integration",
    next: "integrate/webhooks",
    sections: [
      {
        id: "prerequisites",
        title: "1. Prepare a merchant profile",
        points: [
          "Sign in, choose business payments or integration, and complete your profile’s billing details.",
          "Create a store. Check that your profile wallet and at least one test token are ready.",
          "Turn on Developer mode in the profile’s settings. Open Developers and create a key for that store with invoices.write and invoices.read. In Developer mode it is a test key. Save the profile ID and store ID.",
          "Get test tokens, and the network’s fee token, for your payer wallet. Use exactly the network checkout shows. Never send real money.",
        ],
        links: [
          { label: "Keys and permissions", slug: "integrate/authentication" },
          { label: "Networks and tokens", slug: "reference/networks" },
        ],
      },
      {
        id: "credentials",
        title: "2. Set server credentials",
        paragraphs: [
          "Put these values in your server’s environment. Use the API address below, not the docs or app address.",
          "The same API address serves live and test mode; the key decides which. For local development, use http://localhost:8080.",
        ],
        code: {
          language: "Shell",
          code: `export FORWEND_API_URL=${API_ADDRESS}\nexport FORWEND_API_KEY=fw_test_replace_on_your_server\nexport FORWEND_PROFILE_ID=replace_with_your_profile_id\nexport FORWEND_STORE_ID=replace_with_your_store_id`,
        },
      },
      {
        id: "request",
        title: "3. Create the purchase attempt",
        paragraphs: [
          "Save this as create-checkout.mjs and run node create-checkout.mjs with Node 20 or later. Take the price from your own order records, never from the browser.",
          "Retry with the same idempotency key. Use a new key for a new purchase attempt.",
        ],
        code: {
          language: "JavaScript",
          code: `${CHECKOUT_REQUEST}\nconsole.log(JSON.stringify({ sessionId: session.sessionId, hostedUrl, livemode: session.payment.livemode }, null, 2));`,
        },
      },
      {
        id: "response",
        title: "4. Open the hosted checkout",
        paragraphs: [
          "The script prints sessionId, hostedUrl and livemode. Save the sessionId in your terminal with export SESSION_ID=the_returned_id. A new attempt returns HTTP 201. An exact retry returns HTTP 200 with the original attempt.",
        ],
        fields: [
          { name: "sessionId", type: "string", description: "Save this ID beside your order." },
          {
            name: "payment.hostedUrl",
            type: "string | null",
            description: "The customer’s payment page. Use this URL; don’t build one yourself.",
          },
          {
            name: "payment.livemode",
            type: "boolean",
            description: "Must be false for this test.",
          },
        ],
        points: [
          "Open payment.hostedUrl in your browser.",
          "Pick a network and token, then send the exact test amount to the address shown.",
          "Wait for confirmation; the time depends on the network. A detected transfer is not a paid order.",
        ],
      },
      {
        id: "completion",
        title: "5. Verify completion on your server",
        paragraphs: [
          "Read the session again with the same store key. A redirect or a browser callback is not proof of payment.",
          "The answer is {payment: {paymentStatus, reference}}. Check the reference against your saved order.",
          "Fulfill the order once, only after paymentStatus is paid.",
          "To fulfill orders automatically, verify each signed webhook, save it to a queue that survives restarts, skip event IDs you have seen, and read the session again before fulfilling. Settlement, the move to your wallet, is a separate step.",
        ],
        code: {
          language: "Shell",
          code: `curl "$FORWEND_API_URL/v1/profiles/$FORWEND_PROFILE_ID/checkout-sessions/$SESSION_ID" \\\n  -H "Authorization: Bearer $FORWEND_API_KEY"`,
        },
        links: [
          { label: "Set up and verify webhooks", slug: "integrate/webhooks" },
          { label: "Payment status", slug: "integrate/payment-status" },
        ],
      },
    ],
  },
  {
    slug: "start/test-mode",
    group: "Start here",
    title: "Developer mode",
    description: "Try the full payment flow on test networks before you take real money.",
    sections: [
      {
        id: "availability",
        title: "Live mode and Developer mode",
        paragraphs: [
          "Each profile has a Developer mode switch in its settings. When it is off, the profile works in live mode on Base, Arbitrum, Arc and Tempo, with real money.",
          "When it is on, the profile works in test mode on Base Sepolia, Arbitrum Sepolia, Arc Testnet and Tempo Moderato. Test objects have livemode: false, and test tokens have no value.",
          "The dashboard shows one mode at a time. A key, invoice, link or checkout session stays in the mode it was made in.",
        ],
        links: [{ label: "Networks and tokens", slug: "reference/networks" }],
      },
      {
        id: "isolation",
        title: "Keep test and live data separate",
        points: [
          "A key takes the profile’s mode when it is made: fw_test_ in Developer mode, fw_live_ in live mode.",
          "A key cannot read another mode’s invoices; those reads return 404.",
          "An invoice cannot mix token options from different modes.",
          "A test payment proves your integration works; only a live payment moves real money.",
        ],
      },
    ],
  },
  {
    slug: "collect/invoices",
    group: "Collect payments",
    title: "Invoices",
    description: "Ask a client to pay for a job, with a PDF and a payment page.",
    sections: [
      {
        id: "create",
        title: "Create one in the app",
        points: [
          "Open Invoices in a freelancer or merchant profile and choose New invoice.",
          "Fill in your billing details, add the client and amount, and choose the tokens you accept.",
          "Add line items, a due date or a note when needed. Create the invoice and share its payment link.",
          "The client needs a wallet or exchange that can send that token on the network shown. They need no Forwend account.",
        ],
        paragraphs: [
          `The New invoice page is ${APP_ROUTES.newInvoice}. You need to sign in to use it.`,
        ],
      },
      {
        id: "follow",
        title: "Follow the payment",
        paragraphs: [
          "The invoice shows three steps apart: money detected on the network, the payment confirmed, and the money in your profile wallet. Partial, late and extra payments are handled separately.",
          "The due date is when the client should pay. Checkout expiry is when a transfer stops counting toward the payment. They are different fields.",
        ],
      },
      {
        id: "api",
        title: "Create from your server",
        paragraphs: [
          "The forwend Node package can create, read and list invoices. Keep the API key on your server.",
        ],
        code: { language: "TypeScript", code: INVOICE_REQUEST },
        links: [{ label: "Invoice API reference", slug: "api/invoices" }],
      },
    ],
  },
  {
    slug: "collect/payment-links",
    group: "Collect payments",
    title: "Payment links",
    description: "Share one payment link in a message or on your website.",
    sections: [
      {
        id: "create",
        title: "Create and share",
        points: [
          "Open Payment links in your profile and choose New payment link.",
          "Add a title and choose a fixed amount, or let the payer enter an amount within your limits.",
          "For a merchant link, choose a store and check its accepted tokens and billing details.",
          "Share the link’s /l/ address. Each purchase creates its own checkout attempt.",
        ],
        paragraphs: [
          "A link can have an end date or a limit on payments. Turning a link off stops new purchases; past payments stay as they are.",
        ],
      },
      {
        id: "payments",
        title: "Keep purchases separate",
        paragraphs: [
          "A payment link is an offer, not one shared invoice. Each purchase is its own payment; follow each one in the app. An open purchase can reserve a place while it waits for payment.",
          "Prices, store and mode belong to the offer and its purchase terms. A retry must not silently charge a changed price.",
        ],
        links: [
          { label: "Hosted checkout for server-created orders", slug: "collect/hosted-checkout" },
        ],
      },
    ],
  },
  {
    slug: "collect/hosted-checkout",
    group: "Collect payments",
    title: "Hosted checkout",
    description: "Send customers to a Forwend payment page for one purchase attempt.",
    next: "collect/embedded-checkout",
    sections: [
      {
        id: "create",
        title: "Create on the server",
        paragraphs: [
          "Create a checkout session with a store, an amount your server calculates and your order reference. The response includes payment.hostedUrl.",
          "A checkout session has no invoice number or invoice PDF. Save the session ID with your order.",
        ],
        code: { language: "JavaScript", code: CHECKOUT_REQUEST },
      },
      {
        id: "return",
        title: "Return and confirm",
        paragraphs: [
          "Send the customer to the hosted URL. A returnUrl brings them back after checkout. It must use HTTPS and one of the store’s allowed origins.",
          "A return is not proof of payment. Before you ship, verify the signed payment events and read the status from the API on your server.",
        ],
        links: [
          { label: "First test payment", slug: "start/first-test-payment" },
          { label: "Checkout-session reference", slug: "api/checkout-sessions" },
        ],
      },
    ],
  },
  {
    slug: "collect/embedded-checkout",
    group: "Collect payments",
    title: "Embedded checkout",
    description: "Place the full checkout or just the payment panel inside your site.",
    previous: "collect/hosted-checkout",
    next: "collect/ai-agents",
    sections: [
      {
        id: "origins",
        title: "Allow your application origin",
        paragraphs: [
          "Before you embed, add your site’s exact origin in the store settings. It must use HTTPS, except localhost in test mode.",
          "Create the session on your server. Pass only its public payment.payToken to the browser.",
          "The iframe stays on Forwend’s origin. The browser packages check each message’s origin and source, but a message only updates the display.",
        ],
      },
      {
        id: "react",
        title: "Use the React components",
        paragraphs: [
          "Checkout includes the order summary. PaymentElement shows only the payment panel, for use beside your own summary. PayButton opens the hosted page.",
        ],
        code: { language: "TSX", code: REACT_CHECKOUT },
        links: [{ label: "Browser package details", slug: "integrate/browser-packages" }],
      },
      {
        id: "trust",
        title: "Keep fulfillment on your server",
        paragraphs: [
          "An onStatus callback can update your page. It must never mark an order paid by itself.",
          "Verify a signed invoice.paid event and read the session again from the API. Check its store, order reference, mode and amount, then fulfill the order once.",
        ],
      },
    ],
  },
  {
    slug: "integrate/authentication",
    group: "Integrate",
    title: "Authentication and keys",
    description: "Give your server only the permissions its integration needs.",
    next: "integrate/server-setup",
    sections: [
      {
        id: "create",
        title: "Create a secret key",
        paragraphs: [
          "In a freelancer or merchant profile, open Developers and create a key. You may need to sign in again. The secret shows once: copy it and store it on your server.",
          "Send Authorization: Bearer fw_live_… (or fw_test_… in Developer mode) with each API request. Never put this key in browser code, source control or a public environment variable.",
        ],
        fields: [
          {
            name: "invoices.read",
            type: "scope",
            description: "Read invoices, checkout sessions, payments and webhook events.",
          },
          {
            name: "invoices.write",
            type: "scope",
            description: "Create invoices and checkout sessions; expire unpaid checkout attempts.",
          },
          { name: "stores.read", type: "scope", description: "Read permitted stores." },
          {
            name: "tokens.read",
            type: "scope",
            description: "Read enabled token choices and profile switches.",
          },
        ],
      },
      {
        id: "scope",
        title: "Profile, store and mode",
        paragraphs: [
          "A key belongs to one profile. A merchant key is scoped to one store and cannot read another store’s invoices or events.",
          "Keys cannot move money, edit billing details or manage the team. Create stores and change token settings in the app.",
        ],
      },
      {
        id: "rotate",
        title: "Replace or revoke a key",
        paragraphs: [
          "Roll a key to replace it; the old key keeps working for up to seven days. Revoke a key to stop it at once.",
          "An expired, revoked or incorrect key returns invalid_api_key. Missing permissions return forbidden.",
        ],
      },
    ],
  },
  {
    slug: "collect/ai-agents",
    group: "Collect payments",
    title: "Charge AI agents",
    description:
      "Charge an AI agent per request with x402, paid in USDC straight to your profile wallet.",
    previous: "collect/embedded-checkout",
    next: "integrate/webhooks",
    sections: [
      {
        id: "how",
        title: "How it works",
        paragraphs: [
          "An agent calls your route. Without a payment it gets 402 Payment Required, with the ways to pay in the PAYMENT-REQUIRED header.",
          "Its wallet signs a USDC transfer to your profile wallet and calls again. Forwend checks the payment, your handler runs, and the transfer settles.",
          "The money goes from the agent's wallet straight to yours. Forwend never holds it.",
        ],
      },
      {
        id: "setup",
        title: "Add a price to a route",
        paragraphs: [
          "forwend/x402 comes in the next release of forwend, 0.3.0; npm has 0.2.1, which doesn't include it yet. Then set FORWEND_API_KEY and FORWEND_PROFILE_ID on your server, and put paid() on each route you charge for.",
        ],
        code: { language: "TypeScript", code: X402_PAID },
      },
      {
        id: "rules",
        title: "What gets charged",
        points: [
          "A price is 0.01 to 100 USD.",
          "A test key takes USDC on Base Sepolia. A live key takes USDC on the live networks your profile accepts.",
          "Your handler runs only for a verified payment. One signed payment pays once.",
          "When your handler answers 400 or more, the payment is released and nothing is charged.",
          "When a payment doesn't settle, the agent gets 402 and your handler's answer is dropped. While Forwend can't be reached, it gets 502.",
          "A paid answer is marked private, so a shared cache never serves it to an agent that didn't pay.",
        ],
      },
      {
        id: "payments",
        title: "See the payments",
        paragraphs: [
          "forwend.x402.payments() lists settling and settled agent payments, newest first, with the payer, the resource and the transaction.",
        ],
      },
    ],
  },
  {
    slug: "integrate/server-setup",
    group: "Integrate",
    title: "Server setup",
    description: "Use the published Node package for invoices, or call the HTTP API directly.",
    previous: "integrate/authentication",
    next: "start/first-test-payment",
    sections: [
      {
        id: "install",
        title: "Install the Node package",
        paragraphs: [
          "forwend 0.2.1 requires Node 20 or later and has no runtime dependencies. It covers checkout sessions, payments, invoices, stores and webhook events, plus verifyWebhook.",
          "The base URL must be https, or http on localhost while you develop.",
        ],
        code: { language: "Shell", code: "npm install forwend@0.2.1" },
      },
      {
        id: "client",
        title: "Create an invoice",
        code: { language: "TypeScript", code: INVOICE_REQUEST },
      },
      {
        id: "errors",
        title: "Handle errors and pagination",
        paragraphs: [
          "The client throws ForwendError with status, code and retryAfter for API errors. Act on code, not message text.",
          "The client retries after a rate limit with a short Retry-After. It also retries reads and keyed creates when the answer is lost, with the same idempotency key.",
          "Lists are async iterables; for await fetches the next pages. When a create has no idempotency key, the client makes one. To retry safely across restarts, pass your own key for each order.",
        ],
        links: [
          { label: "Error reference", slug: "reference/errors" },
          { label: "Idempotency and pages", slug: "reference/request-rules" },
        ],
      },
    ],
  },
  {
    slug: "integrate/browser-packages",
    group: "Integrate",
    title: "Browser packages",
    description: "Public payment tokens belong in the browser. Secret API keys do not.",
    sections: [
      {
        id: "react",
        title: "React 18 and 19",
        paragraphs: ["@forwend/react 0.1.1 exports Checkout, PaymentElement and PayButton."],
        code: { language: "Shell", code: "npm install @forwend/react@0.1.1" },
        links: [{ label: "React component examples", slug: "collect/embedded-checkout" }],
      },
      {
        id: "javascript",
        title: "Plain JavaScript",
        paragraphs: [
          "@forwend/js 0.1.1 exports mountCheckout, payUrl and linkUrl. mountCheckout returns an instance with destroy() for cleanup.",
        ],
        code: {
          language: "JavaScript",
          code: `import { mountCheckout } from "@forwend/js";\n\nconst container = document.querySelector("#checkout");\nif (container) {\n  const checkout = mountCheckout(container, { payToken });\n  // When removing this view:\n  // checkout.destroy();\n}`,
        },
      },
      {
        id: "values",
        title: "Keep public and secret values separate",
        points: [
          "payToken names the hosted payment page. It is safe to give to a customer.",
          "The store’s allowed origins decide which sites may embed its checkout.",
          "FORWEND_API_KEY and FORWEND_WEBHOOK_SECRET stay on your server.",
          "Callbacks only update the page. Confirm payment from your server through the API.",
        ],
      },
    ],
  },
  {
    slug: "integrate/payment-status",
    group: "Integrate",
    title: "Payment status",
    description:
      "A transfer being seen, a payment being confirmed and money reaching your wallet are different facts.",
    sections: [
      {
        id: "states",
        title: "Read payment and settlement separately",
        fields: [
          {
            name: "paymentStatus",
            type: "string",
            description:
              "open, detected, partially_paid, paid, expired, expired_partially_paid or canceled.",
          },
          {
            name: "confirming",
            type: "boolean",
            description: "Money was seen and is waiting for network confirmation.",
          },
          {
            name: "settlementStatus",
            type: "string",
            description: "none, pending or settled: the move into the profile wallet.",
          },
          {
            name: "refundStatus",
            type: "string",
            description: "Held money and refunds, tracked apart. Never count it as revenue.",
          },
        ],
        paragraphs: [
          "Confirmed is a word the app shows. It is not a paymentStatus value, and there is no invoice.confirmed webhook. invoice.paid reports paid status; invoice.settled reports settlement.",
        ],
      },
      {
        id: "fulfillment",
        title: "Fulfill from verified state",
        points: [
          "Verify the signature and timestamp of each event before accepting it.",
          "Save event IDs where they survive a restart, and process each once. Events can arrive out of order.",
          "Read the matching invoice or checkout session from the API using your server key.",
          "Check your order’s ID, reference, store, mode and expected amount, then fulfill it once.",
          "Wait for paid; detected, confirming and partially_paid do not mean the order is fully paid.",
        ],
        paragraphs: [
          "A chain reorganization can remove a transfer that was seen. Late payments and extra money can be held for the payer instead of paid to you.",
        ],
      },
      {
        id: "other-chains",
        title: "Payments from other chains",
        paragraphs: [
          "On a live invoice that accepts USDC on Base, a customer can pay with another token on another chain. NEAR Intents converts it and sends exactly the amount due to the invoice's Base address.",
          "Nothing changes for your server. Paid still comes only from the USDC that arrives on Base, and the same webhooks follow. Read crossChain to see what the customer sent.",
        ],
        links: [{ label: "Cross-chain payments", slug: "payments/cross-chain" }],
        fields: [
          {
            name: "crossChain",
            type: "object | null",
            description:
              "In the read of one invoice or payment, and in webhooks, it holds the status, the token and chain the customer sent from, what was sent and refunded, and the transactions on both chains. When status is SUCCESS, it paid the payment if optionLocked is false or optionId is the Base USDC option. Otherwise money on another option was booked first, and the USDC is held for the customer. In a payments list, crossChain is true only while NEAR Intents converts or has converted the deposit, and no other option's money was booked first.",
          },
        ],
      },
    ],
  },
  {
    slug: "integrate/webhooks",
    group: "Integrate",
    title: "Webhooks and verification",
    description:
      "Receive signed payment events. Check the current payment status before you fulfill an order.",
    previous: "start/first-test-payment",
    next: "api/webhook-events",
    sections: [
      {
        id: "setup",
        title: "Register an endpoint",
        paragraphs: [
          "Open Developers, add an HTTPS endpoint and choose events. A merchant endpoint can cover one store or all its stores.",
          "To save an endpoint, show its secret or rotate it, you may need to sign in again. Keep the whsec_ secret on your server.",
        ],
      },
      {
        id: "verify",
        title: "Verify the unmodified request body",
        paragraphs: [
          "Read the raw body before you parse the JSON. verifyWebhook checks webhook-id, webhook-timestamp and webhook-signature with your signing secret.",
          "The signature is v1, followed by base64 HMAC-SHA256 of id.timestamp.body. The key is the base64 secret after whsec_. A timestamp more than five minutes from now is rejected.",
        ],
        code: { language: "TypeScript", code: WEBHOOK_VERIFY },
      },
      {
        id: "processing",
        title: "Acknowledge safely",
        points: [
          "The example only checks the signature. Before you use it for orders, add a queue that survives restarts and the fulfillment checks.",
          "Save event.id with a unique constraint. A retry is the same event, not another payment.",
          "Compare sequence per invoice. Never apply an older event over a newer one.",
          "An event’s invoice shows its state when the event was first sent. Retries send the same bytes. Read the current state from the API before fulfilling.",
          "Save the event, then answer with a 2xx status within 15 seconds.",
        ],
      },
      {
        id: "retries",
        title: "Retries and secret rotation",
        paragraphs: [
          "A failed response, timeout or redirect is retried after 5 seconds, 5 minutes, 30 minutes, 2 hours and 5 hours, then every 10 hours: 12 tries over about three days.",
          "HTTP 410, or the last failed try, turns the endpoint off. Fix the cause, check its deliveries and turn it back on in Developers.",
          "After you rotate a secret, the old one keeps working for 24 hours, and each delivery carries both signatures. Switch your verifier to the new secret before you remove the old one.",
        ],
        links: [{ label: "Event types and listing API", slug: "api/webhook-events" }],
      },
    ],
  },
];
