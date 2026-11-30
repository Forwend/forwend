"use client";

import { Check, Copy } from "lucide-react";
import { COPY_STATUS, useCopy } from "../../hooks/use-copy";
import { cx } from "../../lib/cx";
import { IconButton, type IconButtonSize } from "./icon-button";

// The two icons cross-fade with a slight scale and blur, so the change reads as one mark turning into another.
const ICON =
  "absolute inset-0 size-full transition-[opacity,scale,filter] duration-[var(--fw-duration-fast)] ease-[var(--fw-ease-out)] motion-reduce:transition-none";
const GONE = "scale-50 opacity-0 blur-[2px]";

export interface CopyButtonProps {
  text: string;
  label: string; // what it copies: "Copy link for INV-0012"
  copiedLabel: string;
  failedLabel: string;
  size?: IconButtonSize;
  className?: string;
}

/** Copies `text` and confirms inside the button: the icon turns into a check, and screen readers hear the result. */
export function CopyButton({
  text,
  label,
  copiedLabel,
  failedLabel,
  size,
  className,
}: CopyButtonProps) {
  const [status, copy] = useCopy(text);
  const copied = status === COPY_STATUS.copied;
  const said = copied ? copiedLabel : status === COPY_STATUS.failed ? failedLabel : "";
  return (
    <>
      <IconButton
        label={said || label}
        size={size}
        className={className}
        onClick={() => void copy()}
      >
        <span className="relative size-[var(--fw-icon-sm)]">
          <Copy aria-hidden className={cx(ICON, copied && GONE)} />
          <Check aria-hidden className={cx(ICON, "text-success", !copied && GONE)} />
        </span>
      </IconButton>
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  );
}
