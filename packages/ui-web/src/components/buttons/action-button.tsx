import type { ComponentPropsWithoutRef, ComponentType, ReactNode } from "react";
import { cx } from "../../lib/cx";

export interface ActionButtonProps extends ComponentPropsWithoutRef<"button"> {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  shortLabel?: string; // what a phone's narrow tile says instead
  disabledReason?: string;
  primary?: boolean;
}

// A disabled action still reports a press to onClick, so the page can show the reason on touch too.
export function ActionButton({
  icon: Icon,
  label,
  shortLabel,
  disabledReason,
  primary,
  className,
  ...props
}: ActionButtonProps) {
  const disabled = Boolean(disabledReason);
  return (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      className={cx(
        "group flex min-w-0 flex-col items-center gap-2 text-center text-xs text-ink outline-none phone:gap-1.75 phone:text-note phone:font-medium phone:whitespace-nowrap sm:min-w-16 sm:text-sm aria-disabled:cursor-not-allowed aria-disabled:text-subtle",
        className,
      )}
      {...props}
    >
      <span
        className={cx(
          "grid size-12 place-items-center rounded-pill border phone:h-14 phone:w-full phone:rounded-tile phone:border-0 transition-[background-color,border-color,color,opacity,scale] duration-[var(--fw-duration-fast)] ease-[var(--fw-ease-out)] group-active:scale-95 group-aria-disabled:group-active:scale-100 motion-reduce:group-active:scale-100 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus",
          primary && !disabled
            ? "border-brand-edge bg-brand text-on-brand group-hover:bg-brand-hover"
            : "border-line bg-surface group-hover:bg-surface-2 group-aria-disabled:bg-surface-2 phone:bg-surface-2 phone:group-active:bg-[color-mix(in_oklab,var(--fw-ink)_10%,var(--fw-surface-2))]",
        )}
      >
        <Icon aria-hidden className="size-[var(--fw-icon-md)] phone:size-5" />
      </span>
      {shortLabel ? (
        <>
          <span className="phone:hidden">{label}</span>
          <span className="hidden phone:inline">{shortLabel}</span>
        </>
      ) : (
        label
      )}
      {disabled ? <span className="sr-only">: {disabledReason}</span> : null}
    </button>
  );
}

export interface ActionRowProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * Round actions in equal columns, centered as a group; on phones, tiles that share the full width.
 * From small screens up they line up at the start, under a left-aligned figure.
 */
export function ActionRow({ label, children, className }: ActionRowProps) {
  return (
    <fieldset className={cx("m-0 w-full min-w-0 border-0 p-0", className)}>
      <legend className="sr-only">{label}</legend>
      <div className="grid auto-cols-[minmax(0,--spacing(24))] grid-flow-col justify-center gap-3 phone:auto-cols-fr phone:justify-stretch phone:gap-2 sm:flex sm:justify-start sm:gap-5">
        {children}
      </div>
    </fieldset>
  );
}
