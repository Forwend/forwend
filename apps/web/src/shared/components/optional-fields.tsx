"use client";

import { Button } from "@forwend/ui-web";
import { Plus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export interface OptionalFieldsProps {
  label: string;
  needed: boolean; // something in them is filled in or wrong
  className?: string;
  children: ReactNode;
}

/** Fields few people need, behind one button on phones. They stay in the form, and wide screens always show them. */
export function OptionalFields({ label, needed, className, children }: OptionalFieldsProps) {
  const [opened, setOpened] = useState(false);
  const open = opened || needed;
  const fields = useRef<HTMLDivElement>(null);
  // The button leaves the page when it is pressed: focus goes on to the first field it showed.
  useEffect(() => {
    if (opened) fields.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, [opened]);
  return (
    <>
      {open ? null : (
        <Button
          variant="secondary"
          className="self-start sm:hidden"
          onClick={() => setOpened(true)}
        >
          <Plus aria-hidden className="size-[var(--fw-icon-sm)]" />
          {label}
        </Button>
      )}
      <div ref={fields} className={`${className} ${open ? "" : "max-sm:hidden"}`}>
        {children}
      </div>
    </>
  );
}
