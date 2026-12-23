import type { ComponentPropsWithRef, ReactNode } from "react";
import { cx } from "../../lib/cx";

/** On a phone a row's icon sits in a tile, so every sheet lines up the same way. */
export const ROW_ICON_CLASSES =
  "phone:[&>svg:first-child]:size-11 phone:[&>svg:first-child]:shrink-0 phone:[&>svg:first-child]:rounded-md phone:[&>svg:first-child]:bg-surface-2 phone:[&>svg:first-child]:p-3 phone:[&>svg:first-child]:text-ink";

export interface RowButtonProps extends ComponentPropsWithRef<"button"> {
  size?: "md" | "lg";
}

/** RowButton's look, for a link that sits among RowButtons, such as Edit in an actions sheet. */
export function rowButtonClasses(size: RowButtonProps["size"] = "lg"): string {
  return cx(
    "flex w-full min-w-0 items-center gap-3 rounded-md text-left text-ink outline-none hover:transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus aria-[current]:bg-surface-2 data-[state=open]:bg-surface-2",
    size === "lg"
      ? cx(
          "min-h-14 px-2 phone:min-h-16 phone:gap-3.5 phone:py-1.5 phone:font-medium",
          ROW_ICON_CLASSES,
        )
      : "gap-2.5 p-1.5",
  );
}

export function RowButton({
  size = "lg",
  type = "button",
  className,
  children,
  ...props
}: RowButtonProps) {
  return (
    <button type={type} className={cx(rowButtonClasses(size), className)} {...props}>
      {children}
    </button>
  );
}

export interface RowTextProps {
  label: ReactNode;
  hint: string; // one plain line, shown where the row sits in a phone's sheet
}

/** A row's name, with what it does under it on phones. */
export function RowText({ label, hint }: RowTextProps) {
  return (
    <span className="min-w-0 flex-1 text-left">
      {label}
      <span className="hidden text-sm font-normal text-pretty text-muted phone:block"> {hint}</span>
    </span>
  );
}
