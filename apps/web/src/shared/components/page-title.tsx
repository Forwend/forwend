import { cx } from "@forwend/ui-web";
import type { ReactNode } from "react";

export interface PageTitleProps {
  id?: string;
  className?: string;
  children: ReactNode;
}

/** An app page's heading; the phone's top bar and the large screen's breadcrumb name the page, so there it is read, not shown. */
export function PageTitle({ id, className, children }: PageTitleProps) {
  return (
    <h1
      id={id}
      className={cx(
        "text-2xl font-semibold tracking-tight text-ink max-sm:sr-only lg:sr-only",
        className,
      )}
    >
      {children}
    </h1>
  );
}
