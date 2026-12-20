import Link from "next/link";
import { LEGAL_PAGES } from "./constants/legal-pages";
import styles from "./docs.module.css";

export interface LegalNavigationProps {
  currentHref: string;
}

export function LegalNavigation({ currentHref }: LegalNavigationProps) {
  return (
    <nav aria-label="Legal" className={styles.navigation}>
      <div className={styles.navGroup}>
        <h2>Legal</h2>
        {LEGAL_PAGES.map((page) => (
          <Link
            key={page.href}
            href={page.href}
            aria-current={currentHref === page.href ? "page" : undefined}
          >
            {page.title}
          </Link>
        ))}
      </div>
    </nav>
  );
}
