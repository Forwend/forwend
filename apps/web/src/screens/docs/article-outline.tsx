import { ChevronDown } from "lucide-react";
import styles from "./docs.module.css";
import type { DocsSection } from "./types/docs";

export interface ArticleOutlineProps {
  sections: readonly Pick<DocsSection, "id" | "title">[];
}

export function ArticleOutline({ sections }: ArticleOutlineProps) {
  return (
    <nav aria-label="On this page" className={styles.outline}>
      <p>On this page</p>
      {sections.map((section) => (
        <a href={`#${section.id}`} key={section.id}>
          {section.title}
        </a>
      ))}
    </nav>
  );
}

export function MobileOutline({ sections }: ArticleOutlineProps) {
  return (
    <details className={styles.mobileOutline}>
      <summary>
        On this page
        <ChevronDown aria-hidden className="size-4" />
      </summary>
      <ArticleOutline sections={sections} />
    </details>
  );
}
