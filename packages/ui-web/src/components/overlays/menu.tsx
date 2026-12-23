"use client";

import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import { createContext, use, useRef, useState } from "react";
import { cx } from "../../lib/cx";
import { ROW_ICON_CLASSES } from "../buttons/row-button";
import { PHONE_POPOVER_CLASSES, SheetGestures, SheetGrip, SheetTitle } from "./phone-sheet";

export interface MenuContentProps extends RadixMenu.DropdownMenuContentProps {
  sheetTitle?: string; // phones only, where the menu is a sheet
}

export interface MenuItemProps extends RadixMenu.DropdownMenuItemProps {
  danger?: boolean;
}

export type MenuRadioItemProps = RadixMenu.DropdownMenuRadioItemProps;

export type MenuCheckboxItemProps = RadixMenu.DropdownMenuCheckboxItemProps;

// No exit fade: it would return focus late and close a menu opened again meanwhile.

const CloseMenu = createContext(() => {});

/** Not modal: the page stays readable behind an open menu; Escape and a click outside still close it. */
export function Menu({ open, onOpenChange, ...props }: RadixMenu.DropdownMenuProps) {
  const [shown, setShown] = useState(false);
  const change = (next: boolean) => {
    setShown(next);
    onOpenChange?.(next);
  };
  return (
    <CloseMenu value={() => change(false)}>
      <RadixMenu.Root modal={false} open={open ?? shown} onOpenChange={change} {...props} />
    </CloseMenu>
  );
}

export const MenuTrigger = RadixMenu.Trigger;

export const MenuRadioGroup = RadixMenu.RadioGroup;

export function MenuContent({
  className,
  align = "start",
  side = "bottom",
  onCloseAutoFocus,
  onPointerDown,
  onPointerDownOutside,
  onKeyDown,
  sheetTitle,
  children,
  ...props
}: MenuContentProps) {
  const close = use(CloseMenu);
  const panel = useRef<HTMLDivElement>(null);
  // After a pointer close focus stays put: returning it would draw a focus ring on a mere click.
  const byPointer = useRef(false);
  return (
    <RadixMenu.Portal>
      <RadixMenu.Content
        ref={panel}
        data-phone-sheet
        align={align}
        side={side}
        onPointerDown={(event) => {
          byPointer.current = true;
          onPointerDown?.(event);
        }}
        onPointerDownOutside={(event) => {
          byPointer.current = true;
          onPointerDownOutside?.(event);
        }}
        onKeyDown={(event) => {
          byPointer.current = false;
          onKeyDown?.(event);
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          if (byPointer.current && !event.defaultPrevented) event.preventDefault();
          byPointer.current = false;
        }}
        sideOffset={8}
        collisionPadding={12}
        className={cx(
          "z-[var(--fw-z-overlay)] min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[calc(100vw-2rem)] rounded-md border border-line bg-surface p-1 text-ink shadow-lg",
          "origin-[var(--radix-dropdown-menu-content-transform-origin)] data-[side=bottom]:[--fw-pop-y:-4px] motion-safe:data-[state=open]:animate-[fw-pop-in_var(--fw-duration-base)_var(--fw-ease-out)]",
          PHONE_POPOVER_CLASSES,
          className,
        )}
        {...props}
      >
        <SheetGestures panel={panel} onClose={close} />
        <SheetGrip />
        {sheetTitle ? <SheetTitle>{sheetTitle}</SheetTitle> : null}
        {children}
      </RadixMenu.Content>
    </RadixMenu.Portal>
  );
}

const ITEM =
  "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-sm pointer-coarse:min-h-11 outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:text-subtle data-[highlighted]:bg-surface-2 phone:min-h-15 phone:gap-3.5 phone:rounded-md phone:px-2 phone:py-1.5 phone:text-base phone:font-medium phone:data-[highlighted]:bg-transparent phone:active:bg-surface-2";

export function MenuItem({ danger, className, ...props }: MenuItemProps) {
  return (
    <RadixMenu.Item
      className={cx(
        ITEM,
        ROW_ICON_CLASSES,
        danger &&
          "text-danger phone:[&>svg:first-child]:bg-danger-soft! phone:[&>svg:first-child]:text-danger! data-[highlighted]:bg-danger-soft",
        className,
      )}
      {...props}
    />
  );
}

export function MenuRadioItem({ className, children, ...props }: MenuRadioItemProps) {
  return (
    <RadixMenu.RadioItem className={cx(ITEM, className)} {...props}>
      <span className="min-w-0 flex-1">{children}</span>
      <RadixMenu.ItemIndicator>
        <Check aria-hidden className="size-[var(--fw-icon-md)] text-ink" />
      </RadixMenu.ItemIndicator>
    </RadixMenu.RadioItem>
  );
}

/** The menu stays open when the setting changes. */
export function MenuCheckboxItem({
  className,
  children,
  onSelect,
  ...props
}: MenuCheckboxItemProps) {
  return (
    <RadixMenu.CheckboxItem
      className={cx(ITEM, "group", className)}
      onSelect={(event) => {
        event.preventDefault();
        onSelect?.(event);
      }}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center gap-3">{children}</span>
      <span
        aria-hidden
        className="relative inline-flex h-5 w-9 shrink-0 rounded-pill border border-line-strong bg-surface-2 transition-colors duration-[var(--fw-duration-base)] group-data-[state=checked]:border-transparent group-data-[state=checked]:bg-accent"
      >
        <span className="absolute top-0.5 left-0.5 size-3.5 rounded-pill bg-subtle shadow-sm transition-[translate,background-color] duration-[var(--fw-duration-base)] ease-out group-data-[state=checked]:translate-x-4 group-data-[state=checked]:bg-surface dark:group-data-[state=checked]:bg-ink" />
      </span>
    </RadixMenu.CheckboxItem>
  );
}

export function MenuLabel({ className, ...props }: RadixMenu.DropdownMenuLabelProps) {
  return (
    <RadixMenu.Label className={cx("px-3 pt-2 pb-1 text-xs text-muted", className)} {...props} />
  );
}

export function MenuSeparator({ className, ...props }: RadixMenu.DropdownMenuSeparatorProps) {
  return (
    <RadixMenu.Separator
      className={cx("my-1.5 h-px bg-line phone:mx-2 phone:my-2", className)}
      {...props}
    />
  );
}
