"use client";

import {
  Button,
  buttonClasses,
  COPY_STATUS,
  cx,
  IconButton,
  iconButtonClasses,
  useCopy,
} from "@forwend/ui-web";
import { Check, Copy, ExternalLink } from "lucide-react";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { COPY_VALUE_COPY as COPY } from "@/shared/constants/copy-value-copy";

export interface CopyValueProps {
  label?: string;
  value: string;
  hint?: string;
  copyLabel: string;
  open?: { label: string; name: string };
  tiles?: boolean; // the page's CopyTiles hold Copy and Open on phones
}

const PLAIN_ON_PHONES =
  "phone:pointer-coarse:h-auto phone:h-auto phone:border-0 phone:p-0 phone:text-center";

/** A read-only value in a field as tall as an input, with Copy (and Open, for an address) at its end. */
export function CopyValue({ label, value, hint, copyLabel, open, tiles }: CopyValueProps) {
  const [status, copy] = useCopy(value);
  const said =
    status === COPY_STATUS.copied ? COPY.copied : status === COPY_STATUS.failed ? COPY.failed : "";
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label ? <p className="text-sm font-medium text-ink">{label}</p> : null}
      <div
        className={cx(
          "flex h-10 min-w-0 items-center gap-0.5 rounded-md border border-line bg-surface pr-1 pl-3 pointer-coarse:h-11",
          tiles && `${PLAIN_ON_PHONES} phone:[&>:is(a,button)]:hidden`,
        )}
      >
        <code
          className={cx(
            "min-w-0 flex-1 truncate font-mono text-sm text-ink",
            tiles && "phone:break-all phone:whitespace-normal",
          )}
          title={value}
        >
          {/* An address to open drops its scheme, so its own end fits. */}
          {open ? value.replace(/^https?:\/\//, "") : value}
        </code>
        {open ? (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={open.name}
            title={open.label}
            className={iconButtonClasses()}
          >
            <ExternalLink aria-hidden className="size-[var(--fw-icon-sm)]" />
          </a>
        ) : null}
        <IconButton label={copyLabel} title={said || COPY.copy} onClick={() => void copy()}>
          {status === COPY_STATUS.copied ? (
            <Check aria-hidden className="size-[var(--fw-icon-sm)] text-success" />
          ) : (
            <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
          )}
        </IconButton>
      </div>
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}

/** On phones, Copy and Open lead a record's tiles; from small screens they sit in its CopyValue. */
export function CopyTiles({
  value,
  copyLabel,
  open,
  quiet,
}: Pick<CopyValueProps, "value" | "copyLabel"> & {
  open: NonNullable<CopyValueProps["open"]>;
  quiet?: boolean; // another tile is the main one
}) {
  const [status, copy] = useCopy(value);
  const said =
    status === COPY_STATUS.idle ? "" : status === COPY_STATUS.copied ? COPY.copied : COPY.failed;
  const Icon = status === COPY_STATUS.copied ? Check : Copy;
  return (
    <>
      <Button
        variant={quiet ? "secondary" : undefined}
        aria-label={copyLabel}
        className="sm:hidden"
        onClick={() => void copy()}
      >
        <Icon aria-hidden className="size-[var(--fw-icon-sm)]" />
        {said || COPY.copy}
      </Button>
      <a
        href={value}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={open.name}
        className={`${buttonClasses({ variant: "secondary" })} sm:hidden`}
      >
        <ExternalLink aria-hidden className="size-[var(--fw-icon-sm)]" />
        {open.label}
      </a>
      <span role="status" className="sr-only sm:hidden">
        {said}
      </span>
    </>
  );
}

/** CopyValue while its value loads. */
export function CopyValueSkeleton({ label, tiles }: Pick<CopyValueProps, "label" | "tiles">) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label ? <p className="text-sm font-medium text-ink">{label}</p> : null}
      <div
        className={cx(
          "flex h-10 items-center rounded-md border border-line bg-surface px-3 pointer-coarse:h-11",
          tiles && PLAIN_ON_PHONES,
        )}
      >
        <LineSkeleton size="w-full text-sm" className="w-56 max-w-full phone:mx-auto" />
      </div>
      {label ? <LineSkeleton size="text-sm" className="w-48 max-w-full" /> : null}
    </div>
  );
}
