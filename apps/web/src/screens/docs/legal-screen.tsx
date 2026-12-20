import { ArticleOutline, MobileOutline } from "./article-outline";
import { ArticleSection } from "./article-section";
import styles from "./docs.module.css";
import { DocsHeader } from "./docs-header";
import { LegalNavigation } from "./legal-navigation";
import { PrelaunchNotice } from "./prelaunch-notice";
import type { LegalDocument } from "./types/docs";

export interface LegalScreenProps {
  doc: LegalDocument;
}

/** The Terms of Service and the Privacy Policy, in the docs layout under Forwend / Legal. */
export function LegalScreen({ doc }: LegalScreenProps) {
  return (
    <div className={styles.page}>
      <a href="#docs-content" className={styles.skipLink}>
        Skip to content
      </a>
      <DocsHeader area="legal" mobileNav={<LegalNavigation currentHref={doc.href} />} />
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <LegalNavigation currentHref={doc.href} />
        </aside>
        <main id="docs-content" tabIndex={-1} className={styles.content}>
          <header className={styles.intro}>
            <h1>{doc.title}</h1>
            <p>Last updated {doc.updated}</p>
          </header>
          <PrelaunchNotice />
          <MobileOutline sections={doc.sections} />
          <section aria-label="Introduction" className={styles.section}>
            <p>{doc.intro}</p>
          </section>
          {doc.sections.map((section) => (
            <ArticleSection section={section} key={section.id} />
          ))}
          <footer className={styles.articleFooter}>Forwend legal</footer>
        </main>
        <aside className={styles.rightOutline}>
          <ArticleOutline sections={doc.sections} />
        </aside>
      </div>
    </div>
  );
}
