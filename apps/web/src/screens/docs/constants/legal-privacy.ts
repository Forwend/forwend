import type { LegalDocument } from "../types/docs";
import { COMPANY, LEGAL_UPDATED } from "./legal-company";
import { LEGAL_LINKS } from "./legal-pages";

export const PRIVACY: LegalDocument = {
  ...LEGAL_LINKS.privacy,
  description: "What personal data Forwend keeps, why, who gets it and how to use your rights.",
  updated: LEGAL_UPDATED,
  intro: `This policy says what personal data ${COMPANY.name} ("Forwend", "we") keeps, why, and who gets it. We are the controller of this data. When you add your clients' details, we process them for you, to make and send your invoices.`,
  sections: [
    {
      id: "collect",
      title: "1. What we keep",
      paragraphs: [
        "Our servers read your IP address to limit abuse, but don't store it with your account. We keep these kinds of personal data:",
      ],
      points: [
        "Account: your email address. Privy keeps your sign-in methods, such as passkeys and authenticator apps, and the email and name Google shares if you sign in with Google.",
        "Profiles: names, business details, address, country, tax ID, contact email, stores, store logos and settings.",
        "Your clients: the names, emails, addresses, countries and tax IDs you add, and your invoices, quotes and jobs for them.",
        "Teams: the email addresses of people you invite, and their roles.",
        "Payers: the wallet address a payment came from and its transactions. The email a payer gives for a receipt. For a payment from another chain, the payer's refund address.",
        "Developers: API key names, webhook addresses and the AI agent payments your routes take. We keep only a hash of each key's secret.",
        "Support: what you send us, including the addresses and proof a payer sends to get held money back.",
      ],
    },
    {
      id: "not-collected",
      title: "2. What we don't do",
      paragraphs: [
        "Forwend runs no analytics, ads, tracking pixels or session recording.",
        "We don't sell personal data or share it for advertising.",
        "Fonts and images load from our own servers.",
      ],
    },
    {
      id: "use",
      title: "3. Why we use it",
      paragraphs: [
        "We use personal data for these purposes, each with its legal basis. We make no automated decisions about you that have legal effects.",
      ],
      points: [
        "To run your account and the payments you ask for. Legal basis: our contract with you.",
        "To send the emails you need: sign-in codes, invoices, reminders, receipts and notices about your money. Legal basis: our contract with you, or the payer's request for a receipt.",
        "To keep Forwend safe: rate limits, abuse checks and security logs. Legal basis: our legitimate interest in a safe service.",
        "To return held money and answer support. Legal basis: our contract, and our legitimate interest in returning money to its owner.",
        "To meet legal duties, such as bookkeeping and answering lawful requests. Legal basis: legal obligation.",
      ],
    },
    {
      id: "providers",
      title: "4. Who gets it",
      paragraphs: [
        "Payments on public blockchains are public, including a cross-chain payer's own chain. Anyone can read them, and no one can delete them. These parties also get personal data:",
      ],
      points: [
        "Privy: sign-in and the wallet of each profile. Gets your email, sign-in methods and wallets. Uses Cloudflare Turnstile to stop bots at sign-in. Its sign-in window also sends Privy technical data under Privy's own privacy policy.",
        "Resend: sends our emails. Gets each email's address and content.",
        "NEAR Intents (1Click): converts payments from other chains. Gets the payment's amounts, addresses and the refund address.",
        "Coinbase Developer Platform: checks and sends AI agent payments. Gets the signed payment and its wallet addresses.",
        "Network data providers (RPC): read and send transactions. Get wallet addresses and transactions.",
        `${COMPANY.host}: runs our servers and database.`,
        "The Forwend user a payer pays: the payment, the address it came from and any refund address.",
        "Authorities, when the law requires it.",
        "A buyer or successor of the business, under this policy.",
      ],
    },
    {
      id: "transfers",
      title: "5. Transfers outside your country",
      paragraphs: [
        "Some providers process data in the United States and other countries. Where the law asks, these transfers use the European Commission's standard contractual clauses or another lawful safeguard.",
      ],
    },
    {
      id: "retention",
      title: "6. How long we keep it",
      points: [
        "Account, profile and client data: while your account is open. After you close it, we delete it, except what the law makes us keep.",
        "Invoices and payment records: as long as bookkeeping and tax laws require.",
        "A payer's receipt email: on that invoice only, and deleted with it.",
        "Data on a blockchain: forever. No one can change or delete it.",
      ],
    },
    {
      id: "rights",
      title: "7. Your rights",
      paragraphs: [
        "You can ask to see, correct, delete or export your data, and to limit or object to how we use it.",
        "If you live in the EU, the EEA or the UK, you can also complain to your data protection authority.",
        "If you live in California, you can ask what we collect, and ask us to delete or correct it. We don't sell or share your data, and we never treat you differently for using your rights.",
        `To use a right, email ${COMPANY.privacyEmail}. We may check that the request is yours. If a Forwend user invoiced you, you can also ask them, since they decide how your details are used.`,
      ],
    },
    {
      id: "storage",
      title: "8. Cookies and browser storage",
      paragraphs: [
        "Forwend uses only the storage it needs to work. Privy keeps your sign-in in cookies and browser storage. The app keeps in your browser: your theme, the profile you chose, whether the sidebar is collapsed, when you last opened notifications, the tips you closed, the page to return to after setup, and an open pay page's state.",
        "So the app can draw its menu before your profiles load, it also keeps an outline of the open profile: its type, whether Developer mode is on, your role and permissions, and whether you can move money to another of your profiles. The outline has no name, email or wallet.",
        "There are no tracking cookies, so Forwend asks for no cookie consent.",
      ],
    },
    {
      id: "security",
      title: "9. Security",
      paragraphs: [
        "We use HTTPS everywhere. We keep API key secrets and confirmation codes only as hashes, and we limit who on our team can read data.",
        "No system is fully safe. If a breach puts your data at risk, we tell you and the authorities as the law requires.",
      ],
    },
    {
      id: "children",
      title: "10. Children",
      paragraphs: [
        `Forwend is for people 18 or older, and we don't knowingly collect data from children. If you think a child gave us data, email ${COMPANY.privacyEmail} and we delete it.`,
      ],
    },
    {
      id: "changes",
      title: "11. Changes to this policy",
      paragraphs: [
        "We post each new version here with its date, and email you about important changes.",
      ],
    },
    {
      id: "contact",
      title: "12. Contact",
      paragraphs: [`${COMPANY.name}, ${COMPANY.address}. Email: ${COMPANY.privacyEmail}.`],
    },
  ],
};
