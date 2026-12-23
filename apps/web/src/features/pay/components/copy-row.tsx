import { COPY_STATUS, IconButton, useCopy } from "@forwend/ui-web";
import { Check, Copy } from "lucide-react";
import type { ReactNode } from "react";

/** One line of what to send on a phone: the word at the start, the value at the end. */
export const SEND_ROW = "flex min-h-12 items-center justify-between gap-4 text-base";

export interface CopyRowProps {
  term: string;
  copied: string; // what goes on the clipboard
  labels: Readonly<Record<(typeof COPY_STATUS)[keyof typeof COPY_STATUS], string>>;
  children: ReactNode;
}

export function CopyRow({ term, copied, labels, children }: CopyRowProps) {
  const [status, copy] = useCopy(copied);
  const label = labels[status];
  return (
    <div className={SEND_ROW}>
      <dt className="shrink-0 text-muted">{term}</dt>
      <dd className="-mr-2.5 flex min-w-0 items-center gap-0.5">
        {children}
        <IconButton label={label} title={label} onClick={copy}>
          {status === COPY_STATUS.copied ? (
            <Check aria-hidden className="size-[var(--fw-icon-sm)] text-success" />
          ) : (
            <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
          )}
        </IconButton>
        <span role="status" className="sr-only">
          {status === COPY_STATUS.idle ? "" : label}
        </span>
      </dd>
    </div>
  );
}
