"use client";

import { X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { usePhoneSheet } from "../../hooks/use-phone-sheet";
import { cx } from "../../lib/cx";
import { BUTTON_VARIANTS, Button, type ButtonVariant } from "../buttons/button";
import { IconButton } from "../buttons/icon-button";
import { PHONE_DIALOG_CLASSES, SHEET_CLOSE_CLASSES, SheetGrip } from "./phone-sheet";

// Opacity only: a transform would make the dialog the containing block of fixed popovers.
const DIALOG_ENTER =
  "transition-opacity duration-[var(--fw-duration-base)] ease-out starting:open:opacity-0 backdrop:transition-opacity backdrop:duration-[var(--fw-duration-base)] backdrop:ease-out starting:open:backdrop:opacity-0";

export interface DialogProps {
  triggerLabel: string;
  title: string;
  children: ReactNode;
  closeLabel?: string;
  triggerVariant?: ButtonVariant;
  triggerClassName?: string;
  trigger?: (open: () => void) => ReactNode;
  onClose?: () => void;
}

export function Dialog({
  triggerLabel,
  title,
  children,
  closeLabel = "Close",
  triggerVariant = BUTTON_VARIANTS.secondary,
  triggerClassName,
  trigger,
  onClose,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);
  const leave = usePhoneSheet({ ref, open: shown, onClose: () => ref.current?.close() });
  const open = () => {
    ref.current?.showModal();
    setShown(true);
  };
  return (
    <>
      {trigger ? (
        trigger(open)
      ) : (
        <Button variant={triggerVariant} className={triggerClassName} onClick={open}>
          {triggerLabel}
        </Button>
      )}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the click only catches the backdrop; Escape is the keyboard way out */}
      <dialog
        ref={ref}
        data-phone-sheet
        aria-label={title}
        onCancel={(event) => {
          if (event.target !== ref.current) return;
          event.preventDefault();
          leave();
        }}
        // React hands a dialog's close to every enclosing one: a dialog opened inside closes alone.
        onClose={(event) => {
          if (event.target !== ref.current) return;
          setShown(false);
          onClose?.();
        }}
        onClick={(event) => {
          if (event.target === ref.current) leave(); // a click on the backdrop
        }}
        className={cx(
          "m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain w-[calc(100vw-(--spacing(8)))] max-w-lg rounded-lg border border-line bg-surface p-0 text-ink shadow-lg backdrop:bg-[var(--fw-scrim)]",
          DIALOG_ENTER,
          PHONE_DIALOG_CLASSES,
        )}
      >
        <SheetGrip />
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4 phone:shrink-0 phone:items-center phone:border-0 phone:px-5 phone:pt-1 phone:pb-3">
          <h2 className="text-lg font-semibold phone:text-xl phone:tracking-tight">{title}</h2>
          <IconButton label={closeLabel} onClick={() => leave()} className={SHEET_CLOSE_CLASSES}>
            <X aria-hidden className="size-[var(--fw-icon-md)]" />
          </IconButton>
        </div>
        <div className="px-6 py-5 text-muted phone:min-h-0 phone:flex-1 phone:overflow-y-auto phone:overscroll-contain phone:px-5 phone:pt-0 phone:pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {children}
        </div>
      </dialog>
    </>
  );
}
