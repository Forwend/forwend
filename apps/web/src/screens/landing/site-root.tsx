import "./site-root.css";
import { THEMES } from "@forwend/design-tokens";
import { cx } from "@forwend/ui-web";
import type { CSSProperties, ReactNode } from "react";

// OKLCH hue of Forwend's olive accent (--fw-accent); the accent ramp is built on it.
const ACCENT = { hue: 125.4, chroma: 0.04 } as const;

interface SiteRootProps {
  id?: string;
  className?: string;
  children: ReactNode;
}

/**
 * The root of the landing and sign-in. Its data-theme re-declares the light tokens for everything inside,
 * so these pages stay light whatever theme the visitor saved, and <html> keeps that theme for the app.
 */
export function SiteRoot({ id, className, children }: SiteRootProps) {
  return (
    <div
      id={id}
      className={cx("ss", className)}
      data-theme={THEMES.light}
      data-accent="custom"
      style={{ "--hue": ACCENT.hue, "--chroma": ACCENT.chroma } as CSSProperties}
    >
      {children}
    </div>
  );
}
