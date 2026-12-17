import type { BrandIconName } from "@forwend/ui-web";
import { Bot, FileText, Link2, ShoppingBag } from "lucide-react";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";

/** OKLCH hue of Forwend's olive accent (--fw-accent); the page's accent ramp is built on it. */
export const ACCENT = { hue: 125.4, chroma: 0.04 } as const;

/** The headline's two takes; the second's middle word sits on the snapped card. */
export const HERO_TAKES = {
  first: "Money moves.",
  second: ["You", "move", "forward."],
} as const;

/** The hero's sentence; the share image repeats it under the title. */
export const HERO = {
  title: "Get paid in stablecoins",
  body: "Send an invoice, share a payment link or add checkout to your site. Follow each payment until it reaches your wallet.",
} as const;

/** Each way keeps the app sidebar's icon (`NAV` in app-nav.ts). They are imported here directly, so the
 * landing's client code skips the app's navigation and copy modules. */
export const GET_PAID = [
  {
    id: "invoices",
    icon: FileText,
    title: "Invoices",
    menu: "Bill a client, with a PDF and reminders.",
    body: "Add the items, a due date and your billing details. Your client gets a link and a PDF.",
    link: { label: "How invoices work", slug: "collect/invoices" },
  },
  {
    id: "links",
    icon: Link2,
    title: "Payment links",
    menu: "One link, paid many times.",
    body: "Set a fixed price or let people choose the amount. Every buyer gets their own checkout.",
    link: { label: "How payment links work", slug: "collect/payment-links" },
  },
  {
    id: "checkout",
    icon: ShoppingBag,
    title: "Checkout",
    menu: "Hosted, or embedded in your site.",
    body: "Create a checkout on your server with one request. Send buyers to the hosted page or embed it in yours.",
    link: { label: "Make a first test payment", slug: "start/first-test-payment" },
  },
  {
    id: "agents",
    icon: Bot,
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
    body: "Send an invoice and get paid in stablecoins. Your client pays from a wallet or exchange, with no account.",
    points: [
      "A PDF and a payment page for each invoice",
      "Reminders before and after the due date",
      "Saved clients, and quotes that become jobs",
    ],
    link: { label: "How invoices work", href: docsPath("collect/invoices") },
  },
  {
    id: "merchants",
    tab: "Merchants",
    title: "Take payments online and in person.",
    body: "Share a link, add checkout to your site, or take payments at the counter.",
    points: [
      "Payment links with a fixed or open amount",
      "Checkout, hosted or embedded in your site",
      "Stores and team roles to split the work",
    ],
    link: { label: "How payment links work", href: docsPath("collect/payment-links") },
  },
  {
    id: "developers",
    tab: "Developers",
    title: "Build payments into your product.",
    body: "Create checkouts from your server and hear back when each payment moves.",
    points: [
      "API keys and the npm packages",
      "Signed webhooks, retried until they arrive",
      "Developer mode on testnets, with free test tokens",
    ],
    link: { label: "Make a first test payment", href: docsPath("start/first-test-payment") },
  },
  {
    id: "personal",
    tab: "Personal",
    title: "Ask a friend to pay you back.",
    body: "Every account starts with a personal profile, ready to receive.",
    points: [
      "A request with an amount and a note",
      "Your balances by token",
      "Send money on to any wallet",
    ],
    link: { label: "Create account", href: APP_ROUTES.signIn },
  },
] as const;

export type UseCaseId = (typeof USE_CASES)[number]["id"];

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
  { token: "ETH", network: "Arbitrum", icon: "ethereum", chain: "arbitrum" },
  { token: "USDT", network: "Tron", icon: "usdt", chain: "tron" },
  { token: "SOL", network: "Solana", icon: "solana", chain: "solana" },
] as const satisfies readonly CrossChainNode[];

export const CROSS_CHAIN_TARGET = {
  token: "USDC",
  network: "on Base",
  icon: "usdc",
  chain: "base",
} as const satisfies CrossChainNode;

interface CrossChainNode {
  token: string;
  network: string;
  icon: BrandIconName;
  chain: BrandIconName;
}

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
