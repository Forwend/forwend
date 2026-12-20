"use client";

import { Button, buttonClasses, Logo, Sheet, ThemeSwitch } from "@forwend/ui-web";
import { Menu } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";
import { SITE_COPY } from "@/shared/constants/site-copy";
import styles from "./docs.module.css";

// Search and navigation stay server-composed slots so legal pages ship no docs search or corpus code.
export interface DocsHeaderProps {
  area: "docs" | "legal";
  search?: ReactNode;
  mobileNav: ReactNode;
}

export function DocsHeader({ area, search, mobileNav }: DocsHeaderProps) {
  const legal = area === "legal";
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
          {search ?? null}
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
        {/* biome-ignore lint/a11y/noStaticElementInteractions: catches link clicks bubbling from server-rendered navigation */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard activation on links dispatches click */}
        <div
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a")) close();
          }}
        >
          {mobileNav}
        </div>
      </Sheet>
    </header>
  );
}
