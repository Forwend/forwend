import Link from "next/link";
import { LEGAL_PAGES } from "./constants/legal-pages";
import styles from "./docs.module.css";

export interface LegalNavigationProps {
  currentHref: string;
  onNavigate?: () => void;
}

export function LegalNavigation({ currentHref, onNavigate }: LegalNavigationProps) {
  return (
    <nav aria-label="Legal" className={styles.navigation}>
      <div className={styles.navGroup}>
        <h2>Legal</h2>
        {LEGAL_PAGES.map((page) => (
          <Link
            key={page.href}
            href={page.href}
            aria-current={currentHref === page.href ? "page" : undefined}
            onClick={onNavigate}
          >
            {page.title}
          </Link>
        ))}
      </div>
    </nav>
  );
}
