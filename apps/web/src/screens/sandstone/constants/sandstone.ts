import type { BrandIconName } from "@forwend/ui-web";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";

/** OKLCH hue of Forwend's olive accent (--fw-accent); the page's accent ramp is built on it. */
export const ACCENT = { hue: 125.4, chroma: 0.04 } as const;

export const GET_PAID = [
  {
    id: "invoices",
    title: "Invoices",
    menu: "Bill a client, with a PDF and reminders.",
    body: "Add the items, a due date and your billing details. Your client gets a link and a PDF.",
    link: { label: "How invoices work", slug: "collect/invoices" },
  },
  {
    id: "links",
    title: "Payment links",
    menu: "One link, paid many times.",
    body: "Set a fixed price or let people choose the amount. Every buyer gets their own checkout.",
    link: { label: "How payment links work", slug: "collect/payment-links" },
  },
  {
    id: "checkout",
    title: "Checkout",
    menu: "Hosted, or embedded in your site.",
    body: "Create a checkout on your server with one request. Send buyers to the hosted page or embed it in yours.",
    link: { label: "Make a first test payment", slug: "start/first-test-payment" },
  },
  {
    id: "agents",
    title: "Charge AI agents",
    menu: "A price per request, paid in USDC.",
    body: "Put a price on an API route. An agent pays per request in USDC, straight to your wallet.",
    link: { label: "How agent payments work", slug: "collect/ai-agents" },
  },
] as const;

export type GetPaidId = (typeof GET_PAID)[number]["id"];

export const NAV_LINKS = [
  { label: "Use cases", href: "#use-cases" },
  { label: "Docs", href: APP_ROUTES.docs },
] as const;

/** Real networks and tokens only: the brand marks live in @forwend/ui-web. */
export const NETWORKS: readonly { name: string; icon: BrandIconName }[] = [
  { name: "USDC", icon: "usdc" },
  { name: "OUSD", icon: "ousd" },
  { name: "Base", icon: "base" },
  { name: "Arbitrum", icon: "arbitrum" },
  { name: "Arc", icon: "arc" },
  { name: "Tempo", icon: "tempo" },
];

export const HERO_STATS = [
  { label: "Live networks", value: "4" },
  { label: "Stablecoins", value: "2" },
  { label: "Smallest agent charge", value: "$0.001" },
] as const;

export const USE_CASES = [
  {
    id: "freelancers",
    tab: "Freelancers",
    title: "Bill clients for your work.",
    body: "Send invoices with a PDF and save clients for next time. Reminders go out before and after the due date. A quote the client accepts becomes a job.",
    link: { label: "How invoices work", href: docsPath("collect/invoices") },
    steps: ["Quote accepted", "Invoice INV-0012 sent", "Paid 1,250.00 USDC"],
  },
  {
    id: "merchants",
    tab: "Merchants",
    title: "Take payments online and in person.",
    body: "Share payment links, add checkout to your site, or take payments at the counter. Stores and team roles split the work.",
    link: { label: "How payment links work", href: docsPath("collect/payment-links") },
    steps: ["Order 1042 at the counter", "Paid 89.00 USDC", "In your profile wallet"],
  },
  {
    id: "developers",
    tab: "Developers",
    title: "Build payments into your product.",
    body: "Use API keys, signed webhooks and the npm packages. Try every flow in Developer mode on testnets first.",
    link: { label: "Make a first test payment", href: docsPath("start/first-test-payment") },
    steps: [
      "POST /checkout-sessions",
      "Customer pays on the hosted page",
      "Signed webhook to your server",
    ],
  },
  {
    id: "personal",
    tab: "Personal",
    title: "Ask a friend to pay you back.",
    body: "Every account starts with a personal profile. Send a request with an amount and a note, see your balances and send money on.",
    link: { label: "Create account", href: APP_ROUTES.signIn },
    steps: ["Request for 40.00 USDC", "Paid from a wallet", "In your balance"],
  },
] as const;

/** The landing's questions, word for word. */
export const QUESTIONS = [
  {
    question: "Do my customers need a Forwend account?",
    answer:
      "No. They open the payment page and pay from a wallet or exchange. The page shows the token, network, address and amount to send.",
  },
  {
    question: "Can my customers pay with another token?",
    answer:
      "Yes, in live mode, if you accept USDC on Base. They can pick a token on another chain, such as ETH on Arbitrum or USDT on Tron. NEAR Intents converts it, and exactly the amount due arrives as USDC on Base. The customer sees the fee before paying. Bitcoin and networks that need a memo are not offered.",
  },
  {
    question: "Where does the money go?",
    answer:
      "To your profile wallet, after the payment is confirmed. Detected, confirmed and in your wallet are separate steps, and you see each one. Held money is shown separately.",
  },
  {
    question: "Is Forwend available on mainnet?",
    answer:
      "Yes. Payers pay real USDC or OUSD on Base, Arbitrum, Arc and Tempo. Turn on Developer mode in a profile's settings to try everything on test networks with free test tokens.",
  },
  {
    question: "Can I withdraw to my bank?",
    answer: "Not yet. Bank withdrawals come next.",
  },
  {
    question: "Can my customers pay by card?",
    answer:
      "Not yet. Card, Apple Pay and Google Pay are planned. The customer pays as usual, and you receive stablecoins. Today customers pay from a wallet or exchange.",
  },
] as const;

/** Tokens a customer can send from another chain; NEAR Intents converts them to USDC on Base. */
export const CROSS_CHAIN_SOURCES = [
  { token: "ETH", network: "Arbitrum" },
  { token: "USDT", network: "Tron" },
  { token: "SOL", network: "Solana" },
] as const;

/** Sample figures for the drawn dashboard and product drawings; none of them are real accounts. */
export const SAMPLE = {
  profile: "North & Co.",
  balance: { whole: "18,734", fraction: ".20" },
  receivedToday: "1,250.00",
  moving: "1,250.00",
  confirming: "450.00",
  usdc: "16,980.00",
  ousd: "1,754.20",
  sent: "600.00",
  // A month of received USD, by day, for the line chart.
  received: [
    120, 180, 160, 240, 210, 300, 280, 260, 340, 320, 410, 380, 360, 450, 430, 520, 480, 560, 540,
    610, 590, 680, 640, 720, 700, 790, 760, 840, 900, 980,
  ],
  sparkline: [40, 46, 44, 52, 50, 58, 61, 60, 68, 72],
  // Bar height and the direct share of it, in percent.
  days: [
    [34, 70],
    [48, 62],
    [40, 80],
    [62, 58],
    [55, 66],
    [72, 54],
    [66, 70],
    [80, 52],
    [74, 64],
    [88, 56],
    [82, 60],
    [100, 50],
  ],
  payments: [
    { title: "INV-0012", who: "Alex Morgan", amount: "1,250.00", state: "Paid", tone: "success" },
    {
      title: "Logo design",
      who: "Payment link",
      amount: "450.00",
      state: "Confirming",
      tone: "neutral",
    },
    {
      title: "INV-0009",
      who: "Bob Ltd",
      amount: "3,000.00",
      state: "12 days late",
      tone: "warning",
    },
    {
      title: "INV-0011",
      who: "Studio Nine",
      amount: "240.00",
      state: "Partially paid",
      tone: "warning",
    },
  ],
  link: "forwend.com/l/logo",
} as const;

/** From the docs' x402 example. */
export const AGENT_CODE = [
  [
    ["k", "import"],
    ["", " { paid } "],
    ["k", "from"],
    ["s", ' "forwend/x402"'],
    ["", ";"],
  ],
  [],
  [["c", "// Next.js, in app/api/weather/route.ts"]],
  [
    ["k", "export const"],
    ["", " GET = "],
    ["m", "paid"],
    ["", "("],
    ["s", '"$0.01"'],
    ["", ", () =>"],
  ],
  [
    ["", "  Response."],
    ["m", "json"],
    ["", "({ sunny: "],
    ["v", "true"],
    ["", " }),"],
  ],
  [["", ");"]],
] as const;

export const FOOTER_COLUMNS = [
  {
    title: "Product",
    links: GET_PAID.map((item) => ({ label: item.title, href: docsPath(item.link.slug) })),
  },
  {
    title: "Developers",
    links: [
      { label: "Docs", href: APP_ROUTES.docs },
      { label: "First test payment", href: docsPath("start/first-test-payment") },
      { label: "Webhooks", href: docsPath("integrate/webhooks") },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", href: APP_ROUTES.signIn },
      { label: "Create account", href: APP_ROUTES.signIn },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms", href: APP_ROUTES.terms },
      { label: "Privacy", href: APP_ROUTES.privacy },
    ],
  },
] as const;
