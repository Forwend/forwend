"use client";

import { iconButtonClasses } from "@forwend/ui-web";
import { Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

const SLOT = "phone-bar-action";

/** Where a page's own action sits in the phone's top bar, before search and the bell. */
export function PhoneBarSlot({ inert }: { inert: boolean }) {
  return <div id={SLOT} inert={inert} className="contents sm:hidden" />;
}

/** Puts a page's action in the phone's top bar; from small screens up the page shows its own. */
export function PhoneBarAction({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setSlot(document.getElementById(SLOT)), []);
  return slot ? createPortal(children, slot) : null;
}

/** A list's create action in the phone's top bar: a plus named for what it makes. */
export function PhoneBarCreate({ href, label }: { href: string; label: string }) {
  return (
    <PhoneBarAction>
      <Link href={href} aria-label={label} className={iconButtonClasses("md")}>
        <Plus aria-hidden className="size-[var(--fw-icon-md)]" />
      </Link>
    </PhoneBarAction>
  );
}
