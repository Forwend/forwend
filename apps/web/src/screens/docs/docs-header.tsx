"use client";

import { Button, buttonClasses, Logo, Sheet, ThemeSwitch } from "@forwend/ui-web";
import { Menu } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";
import { SITE_COPY } from "@/shared/constants/site-copy";
import styles from "./docs.module.css";
import { DocsNavigation } from "./docs-navigation";
import { DocsSearch } from "./docs-search";
import { LegalNavigation } from "./legal-navigation";
import type { DocsSearchEntry } from "./types/docs";

// The Terms and the Privacy Policy share the docs layout with their own navigation and no search.
export type DocsHeaderProps =
  | { area: "docs"; currentSlug?: string; index: readonly DocsSearchEntry[] }
  | { area: "legal"; currentHref: string };

export function DocsHeader(props: DocsHeaderProps) {
  const legal = props.area === "legal";
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  function close() {
    setOpen(false);
    trigger.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <div className={styles.brand}>
          <Link href={APP_ROUTES.site} aria-label={SITE_COPY.home}>
            <Logo />
          </Link>
          <span aria-hidden="true">/</span>
          <Link href={legal ? APP_ROUTES.terms : docsPath()} className={styles.docsIdentity}>
            {legal ? "Legal" : "Docs"}
          </Link>
        </div>
        <div className={styles.headerActions}>
          {legal ? null : <DocsSearch index={props.index} />}
          <ThemeSwitch />
          <Link
            href={APP_ROUTES.signIn}
            className={`${buttonClasses({ variant: "ghost" })} ${styles.appLink}`}
          >
            Open app
          </Link>
        </div>
      </div>
      <div ref={trigger} className={styles.mobileBar}>
        <Button variant="ghost" onClick={() => setOpen(true)} aria-expanded={open}>
          <Menu aria-hidden className="size-4" />
          Navigation
        </Button>
        <Link href={APP_ROUTES.signIn}>Open app</Link>
      </div>
      <Sheet
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={legal ? "Legal navigation" : "Documentation navigation"}
      >
        {legal ? (
          <LegalNavigation currentHref={props.currentHref} onNavigate={close} />
        ) : (
          <DocsNavigation currentSlug={props.currentSlug} onNavigate={close} />
        )}
      </Sheet>
    </header>
  );
}
