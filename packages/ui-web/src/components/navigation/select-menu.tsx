"use client";

import { ChevronDown } from "lucide-react";
import type { ComponentType } from "react";
import { cx } from "../../lib/cx";
import { Button } from "../buttons/button";
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../overlays/menu";

export interface SelectMenuOption<T extends string> {
  value: T;
  label: string;
  nested?: boolean; // belongs to the option above it, as a store to its profile
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

export interface SelectMenuProps<T extends string> {
  label: string;
  options: readonly SelectMenuOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  triggerLabel?: string; // what the button is, before the label in its accessible name
  className?: string;
}

/** For a list too long for a segmented control, such as a list's status filter. */
export function SelectMenu<T extends string>({
  label,
  options,
  value,
  onValueChange,
  triggerLabel,
  className,
}: SelectMenuProps<T>) {
  const chosen = options.find((option) => option.value === value) ?? options[0];
  const Icon = chosen?.icon;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="secondary"
          aria-label={`${triggerLabel ? `${triggerLabel}, ` : ""}${label}: ${chosen?.label ?? ""}`}
          className={cx(
            "gap-2 pr-3 pl-3.5 phone:h-11! phone:rounded-field! phone:pr-3.5 phone:pl-4",
            className,
          )}
        >
          {Icon ? (
            <Icon aria-hidden className="size-[var(--fw-icon-sm)] shrink-0 text-muted" />
          ) : null}
          <span className="text-muted max-sm:sr-only">{label}</span>{" "}
          <span className="min-w-0 truncate">{chosen?.label}</span>
          <ChevronDown aria-hidden className="size-[var(--fw-icon-sm)] shrink-0 text-muted" />
        </Button>
      </MenuTrigger>
      <MenuContent
        align="end"
        sheetTitle={label}
        className="max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-48 overflow-y-auto overscroll-contain phone:max-h-[80dvh]"
      >
        <MenuLabel className="phone:hidden">{label}</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={(next) => onValueChange(next as T)}>
          {options.map(({ value: option, label: optionLabel, icon: OptionIcon, nested }) => (
            <MenuRadioItem key={option} value={option}>
              <span className={cx("flex items-center gap-3", nested && "pl-7")}>
                {OptionIcon ? (
                  <OptionIcon
                    aria-hidden
                    className="size-[var(--fw-icon-sm)] shrink-0 text-muted"
                  />
                ) : null}
                {optionLabel}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
