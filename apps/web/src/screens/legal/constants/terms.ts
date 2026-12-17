import type { LegalDocument } from "../types/legal";
import { COMPANY, LEGAL_UPDATED } from "./company";

const AGENT = COMPANY.copyrightAgent;

export const TERMS: LegalDocument = {
  title: "Terms of Service",
  description:
    "The rules for using Forwend: your account, your wallet, payments, fees and copyright.",
  updated: LEGAL_UPDATED,
  intro: `These terms are an agreement between you and ${COMPANY.name} ("Forwend", "we"). They cover the Forwend website, app, API and pay pages. The code of our npm packages has its own MIT license. By signing in or using Forwend, you accept these terms.`,
  sections: [
    {
      id: "eligibility",
      title: "Who can use Forwend",
      body: [
        "You must be 18 or older and able to make a binding contract.",
        "If you use Forwend for a business, you accept these terms for that business and confirm you may do so.",
        "You may not use Forwend if you, or the business you act for, are the target of sanctions, or if the law where you are forbids it.",
      ],
    },
    {
      id: "account",
      title: "Your account",
      body: [
        "Signing in creates your account and a personal profile with its own wallet.",
        "Keep your email, passkeys, authenticator app and API keys safe. You are responsible for what happens under your account, including what your team members and keys do.",
        `Tell us at once at ${COMPANY.email} if you think someone else can use your account.`,
      ],
    },
    {
      id: "wallet",
      title: "Your wallet and your money",
      body: [
        "Each profile has a wallet that our provider Privy creates. You control it, and Privy's own terms also apply to it. Forwend can't move money out of your wallet.",
        "Forwend is not a bank. It takes no deposits, and balances are not insured.",
        "Stablecoins can lose their value, and networks can stop or change. You carry these risks.",
        "Blockchain transactions are public and can't be reversed. Check every address before you send.",
      ],
    },
    {
      id: "payments",
      title: "How payments work",
      body: [
        "Each invoice and request, including each payment through a link or checkout, has its own receive address. The contract at that address can only pay the amount, less its fees, to your profile wallet, or return money through our refund authority.",
        "An AI agent's payment (x402) goes straight to your profile wallet.",
        "A payment counts only after the network confirms it.",
        "Money sent after the checkout closes, more than the amount, or in the wrong token or network is held for the payer.",
        "Held money goes back to the payer through support, to an address the payer shows is theirs. We try to return it, but we can't promise it.",
        "A payer on another chain pays through NEAR Intents, and its terms apply to that conversion.",
      ],
    },
    {
      id: "fees",
      title: "Fees",
      body: [
        "An invoice can carry a network fee and a platform fee. They are taken from the payment when it settles. You can add the fees to what your client pays.",
        "New invoice shows the fees and what you receive before you create it. The fees of an invoice don't change after that.",
        "We tell you before we change the fees of new invoices.",
        "A send from your wallet pays its own network fee, shown before you send.",
      ],
    },
    {
      id: "content",
      title: "What you add to Forwend",
      body: [
        "You keep the rights to what you add: names, invoices, client details, logos and notes.",
        "You let us store, use and show it as needed to run Forwend. For example, your store's name and logo show on its pay pages.",
        "You confirm you may share it, including your clients' personal data, and that you told them what the law asks you to tell them.",
      ],
    },
    {
      id: "rules",
      title: "What you must not do",
      body: [
        [
          "Sell or pay for anything illegal, or use Forwend for fraud, money laundering or terrorist financing.",
          "Break sanctions, or help someone else break them.",
          "Send spam or misleading invoices, requests or reminders.",
          "Upload content that you have no right to use.",
          "Probe, break or overload Forwend, its API or its contracts, or get around its limits.",
        ],
        "We may refuse or pause actions that break these rules.",
      ],
    },
    {
      id: "developers",
      title: "API and Developer mode",
      body: [
        "Keep API keys and webhook secrets on your server. Anyone with a key can act within its scopes.",
        "The API has rate limits. We may change or retire parts of it, and we try to give notice of breaking changes.",
        "Developer mode uses testnets. Test tokens have no value.",
      ],
    },
    {
      id: "copyright",
      title: "Copyright complaints",
      body: [
        "We respond to notices of copyright infringement under the US Digital Millennium Copyright Act (DMCA). If you think content on Forwend, such as a store logo, infringes your copyright, send our designated agent a notice with:",
        [
          "your physical or electronic signature;",
          "the copyrighted work you say is infringed;",
          "the content you say infringes it, and where it is, such as the pay page address;",
          "your name, address, phone number and email address;",
          "a statement that you believe in good faith that the law, the owner or its agent does not allow the use;",
          "a statement that the notice is accurate and, under penalty of perjury, that you are the owner or may act for the owner.",
        ],
        "Designated agent:",
        [
          AGENT.name,
          `${COMPANY.name}, ${AGENT.address}`,
          `Phone: ${AGENT.phone}`,
          `Email: ${AGENT.email}`,
        ],
        "We remove or disable the content and tell the person who added it.",
        "That person can send a counter-notice to the same agent with: their signature; the content removed and where it was; a statement under penalty of perjury that they believe in good faith it was removed by mistake or misidentification; and their name, address and phone number. They must also consent to the jurisdiction of the US federal district court for their address, or any district where we may be found if they live outside the US, and accept service from the person who sent the notice.",
        "We then send the counter-notice to the person who sent the notice. We restore the content in 10 to 14 business days, unless they tell us they have filed a court action.",
        "We close the accounts of users who infringe again and again.",
      ],
    },
    {
      id: "closing",
      title: "Pausing and closing accounts",
      body: [
        `You can stop using Forwend at any time. To close your account, email ${COMPANY.email}.`,
        "We may pause or close an account that breaks these terms, puts users or Forwend at risk, or when the law requires it.",
        "Closing a Forwend account doesn't take the money in its wallets. We tell you how to move it, unless the law forbids that.",
      ],
    },
    {
      id: "warranties",
      title: "No warranties",
      body: [
        'Forwend is provided "as is" and "as available". We don\'t promise it is always available, error-free or fit for a particular purpose.',
        "Networks, stablecoin issuers and our providers can fail, and we don't control them.",
      ],
    },
    {
      id: "liability",
      title: "Limits on our liability",
      body: [
        "As far as the law allows, we are not liable for indirect or consequential losses, lost profits or lost data.",
        "As far as the law allows, we are not liable for losses from networks, stablecoins, wallets, keys or providers we don't control.",
        "As far as the law allows, our total liability is the larger of the fees you paid us in the 12 months before the claim and 100 USD.",
        "Nothing in these terms limits a liability that the law doesn't let us limit, or your rights as a consumer.",
      ],
    },
    {
      id: "indemnity",
      title: "Claims caused by you",
      body: [
        "You cover our reasonable costs of claims that come from your breach of these terms, your misuse of Forwend or the content you add.",
      ],
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: [
        "We post each new version here with its date. We email you before an important change takes effect.",
        "If you keep using Forwend after a change takes effect, you accept the new terms.",
      ],
    },
    {
      id: "law",
      title: "Law and disputes",
      body: [
        `These terms follow ${COMPANY.law}. Disputes go to ${COMPANY.courts}.`,
        "If you are a consumer, you keep the protection of the law of the country where you live.",
      ],
    },
    {
      id: "contact",
      title: "Contact",
      body: [`${COMPANY.name}, ${COMPANY.address}. Email: ${COMPANY.email}.`],
    },
  ],
};
