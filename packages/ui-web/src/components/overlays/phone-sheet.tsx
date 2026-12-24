"use client";

import type { RefObject } from "react";
import { usePhoneSheet } from "../../hooks/use-phone-sheet";

/** Any overlay as a phone's bottom sheet: full width at the foot, inside what an open keyboard leaves in view. */
const SHEET_BOX =
  "phone:mb-[var(--fw-keyboard,0px)] phone:max-h-[calc(92dvh-var(--fw-keyboard,0px)-var(--fw-panned,0px))] phone:rounded-t-xl phone:rounded-b-none phone:border-0 phone:shadow-lg";

/** For a modal `<dialog>`: it rises with its scrim and leaves with it. */
export const PHONE_DIALOG_CLASSES = `${SHEET_BOX} phone:mx-0 phone:mt-auto phone:text-left phone:w-full phone:max-w-none phone:open:flex phone:flex-col phone:overflow-hidden phone:transition-[translate] phone:duration-[var(--fw-duration-sheet)] phone:ease-sheet phone:starting:open:translate-y-full phone:starting:open:opacity-100 phone:backdrop:transition-opacity phone:backdrop:duration-[var(--fw-duration-sheet)] phone:starting:open:backdrop:opacity-0 phone:data-leaving:backdrop:opacity-0`;

/** For a menu, list or calendar the page positions itself on wide screens. */
export const PHONE_POPOVER_CLASSES = `${SHEET_BOX} phone:w-full phone:max-w-none phone:min-w-0 phone:overflow-y-auto phone:overscroll-contain phone:px-3 phone:pt-0 phone:pb-[calc(1rem+env(safe-area-inset-bottom,0px))] phone:animate-[fw-sheet-in_var(--fw-duration-sheet)_var(--fw-ease-sheet)]! phone:data-[state=closed]:animate-[fw-sheet-out_var(--fw-duration-base)_var(--fw-ease-sheet)_forwards]!`;

/** Places a popover drawn inside the page, over the tab bar. */
export const PHONE_POPOVER_PLACE =
  "phone:fixed! phone:inset-x-0! phone:top-auto! phone:bottom-0! phone:opacity-100! phone:z-[var(--fw-z-overlay)]";

/** The round close button at a sheet's top corner. */
export const SHEET_CLOSE_CLASSES =
  "phone:rounded-pill phone:bg-surface-2 phone:text-ink phone:-mr-1";

/** Gives a popover the sheet's drag, back gesture and keyboard room for as long as it is mounted inside it. */
export function SheetGestures({
  panel,
  onClose,
}: {
  panel: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  usePhoneSheet({ ref: panel, open: true, onClose });
  return null;
}

/** The handle that says a sheet can be dragged. */
export function SheetGrip() {
  return (
    <span aria-hidden className="hidden shrink-0 justify-center pt-2.5 pb-2.5 phone:flex">
      <span className="h-1.25 w-9 rounded-pill bg-line-strong" />
    </span>
  );
}

/** The veil behind a popover drawn inside the page. */
export function SheetVeil({ onClose }: { onClose: () => void }) {
  return (
    // A second way out, for a finger; Escape is the keyboard's.
    <span
      aria-hidden
      onClick={onClose}
      className="fixed inset-0 z-[var(--fw-z-overlay)] hidden bg-[var(--fw-scrim)] animate-[fw-fade-in_var(--fw-duration-sheet)_var(--fw-ease-out)] phone:block"
    />
  );
}

/** A popover sheet's name; wide screens show the field or button that opened it instead. */
export function SheetTitle({ children }: { children: string }) {
  return (
    <span
      aria-hidden
      className="hidden shrink-0 px-2 pb-3 text-xl font-semibold tracking-tight text-ink phone:block"
    >
      {children}
    </span>
  );
}
