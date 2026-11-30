import { Accordion } from "@forwend/ui-web";
import layout from "../landing.module.css";
import styles from "./faq.module.css";

export function Faq() {
  return (
    <section
      id="questions"
      className={`${styles.questions} ${layout.content}`}
      aria-labelledby="questions-title"
    >
      <h2 id="questions-title" className={layout.sectionTitle}>
        Questions
      </h2>
      <Accordion
        items={[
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
            answer: "Not yet. Bank withdrawals are planned after agentic payments.",
          },
          {
            question: "Can my customers pay by card?",
            answer:
              "Not yet. Card, Apple Pay and Google Pay are planned. The customer pays as usual, and you receive stablecoins. Today customers pay from a wallet or exchange.",
          },
        ]}
      />
    </section>
  );
}
