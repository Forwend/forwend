"use client";

import { type ReactNode, useId } from "react";
import { cx } from "../../lib/cx";
import { SwitchTrack } from "./switch";

export interface SwitchCardProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  children?: ReactNode;
  /** A row of a panel that holds several settings: the panel draws the frame, not the card. */
  flush?: boolean;
  className?: string;
}

/** A setting as a card, or a panel's row; while on, it shows the field passed as children. */
export function SwitchCard({
  title,
  description,
  icon,
  checked,
  onCheckedChange,
  disabled,
  children,
  flush = false,
  className,
}: SwitchCardProps) {
  const id = useId();
  return (
    <div
      className={cx(
        !flush &&
          "rounded-lg border border-line bg-surface phone:rounded-none phone:border-0 phone:bg-transparent phone:-mx-4",
        className,
      )}
    >
      <div className="flex items-center gap-3 px-4 py-3 phone:gap-3.5">
        {icon ? (
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-muted phone:size-11 phone:text-ink [&_svg]:size-[var(--fw-icon-md)]"
          >
            {icon}
          </span>
        ) : null}
        <label
          htmlFor={id}
          className={cx(
            "min-w-0 flex-1",
            disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
          )}
        >
          <span id={`${id}-title`} className="block text-sm font-medium text-ink phone:text-base">
            {title}
          </span>
          {description ? (
            <span id={`${id}-description`} className="block text-sm text-muted">
              {description}
            </span>
          ) : null}
        </label>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={`${id}-title`}
          aria-describedby={description ? `${id}-description` : undefined}
          disabled={disabled}
          onClick={() => onCheckedChange(!checked)}
          className="inline-flex min-h-11 shrink-0 items-center rounded-pill disabled:cursor-not-allowed disabled:opacity-50"
        >
          <SwitchTrack checked={checked} />
        </button>
      </div>
      {children ? (
        // Grid rows animate to the content's height; the field stays mounted so closing slides too.
        <div
          inert={!checked}
          className={cx(
            "grid transition-[grid-template-rows,opacity] duration-[var(--fw-duration-base)] ease-out motion-reduce:transition-none",
            checked ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            {/* Under the title, past a hairline: part of the setting, never a box inside the card. */}
            <div className={cx("px-4 pb-3", icon ? "sm:pl-16" : "")}>
              <div className="border-t border-line pt-3">{children}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
