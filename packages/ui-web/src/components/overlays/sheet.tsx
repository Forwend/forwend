"use client";

import { ArrowLeft, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { cx } from "../../lib/cx";
import { IconButton } from "../buttons/icon-button";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  onBack?: () => void;
  backLabel?: string;
  locked?: boolean;
  size?: "md" | "lg";
  children: ReactNode;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  onBack,
  backLabel = "Back",
  locked = false,
  size = "md",
  children,
}: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      // Opening focuses the close button, which then shows a focus ring before anyone used the keyboard.
      dialog.focus();
    }
    if (!open && dialog.open) {
      dialog.close();
      if (opener.current?.isConnected && document.activeElement === document.body) {
        opener.current.focus();
      }
      opener.current = null;
    }
  }, [open]);

  // Restore focus when a conditionally mounted sheet unmounts before dialog.close() runs.
  useEffect(() => {
    return () => {
      if (
        opener.current?.isConnected &&
        (!document.activeElement || document.activeElement === document.body)
      ) {
        opener.current.focus();
      }
      opener.current = null;
    };
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click only catches the backdrop; Escape is the keyboard way out
    <dialog
      ref={ref}
      aria-label={title}
      tabIndex={-1}
      // React hands a dialog's cancel and close to every enclosing one: a dialog opened inside answers its own.
      onCancel={(event) => {
        if (locked && event.target === ref.current) event.preventDefault(); // Escape
      }}
      onClose={(event) => {
        if (event.target !== ref.current) return;
        // A second Escape can't be prevented: a locked sheet opens again at once.
        if (locked) ref.current?.showModal();
        else onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === ref.current && !locked) onOpenChange(false); // a click on the backdrop
      }}
      className={cx(
        "mx-0 mt-auto mb-0 max-h-[92dvh] overflow-hidden open:flex open:flex-col outline-none w-full max-w-none rounded-t-lg border border-line bg-surface p-0 text-ink shadow-lg backdrop:bg-[var(--fw-scrim)] sm:m-auto sm:rounded-lg",
        size === "lg" ? "sm:max-w-2xl" : "sm:max-w-md",
        // Closing stays instant: an exit transition needs discrete display transitions, Chromium only.
        "max-sm:transition-[translate] max-sm:duration-[var(--fw-duration-base)] max-sm:ease-out max-sm:starting:open:translate-y-full",
        "max-sm:backdrop:transition-opacity max-sm:backdrop:duration-[var(--fw-duration-base)] max-sm:backdrop:ease-out max-sm:starting:open:backdrop:opacity-0",
        "sm:transition-opacity sm:duration-[var(--fw-duration-base)] sm:ease-out sm:starting:open:opacity-0 sm:backdrop:transition-opacity sm:backdrop:duration-[var(--fw-duration-base)] sm:backdrop:ease-out sm:starting:open:backdrop:opacity-0",
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-4 px-5 pt-4 pb-2">
        <div className="flex min-w-0 items-center gap-1">
          {onBack ? (
            <IconButton label={backLabel} size="md" onClick={onBack} className="-ml-2">
              <ArrowLeft aria-hidden className="size-[var(--fw-icon-md)]" />
            </IconButton>
          ) : null}
          <h2 className="truncate text-lg font-medium">{title}</h2>
        </div>
        <IconButton label="Close" size="md" disabled={locked} onClick={() => onOpenChange(false)}>
          <X aria-hidden className="size-[var(--fw-icon-md)]" />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
        {open ? children : null}
      </div>
    </dialog>
  );
}
