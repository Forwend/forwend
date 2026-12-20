"use client";

import { Check, Copy } from "lucide-react";
import { COPY_STATUS, useCopy } from "../../hooks/use-copy";

const COPIED = "Copied";
const FAILED = "Copy failed";

export interface CodeBlockCopyProps {
  code: string;
}

export function CodeBlockCopy({ code }: CodeBlockCopyProps) {
  const [status, copy] = useCopy(code);
  const copied = status === COPY_STATUS.copied;
  const failed = status === COPY_STATUS.failed;
  return (
    <>
      <button
        type="button"
        onClick={copy}
        className="relative inline-flex items-center gap-1.5 rounded-sm px-1.5 py-1 before:absolute before:-inset-2 hover:text-ink"
      >
        {copied ? (
          <Check aria-hidden className="size-[var(--fw-icon-sm)]" />
        ) : (
          <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
        )}
        {copied ? (
          COPIED
        ) : failed ? (
          FAILED
        ) : (
          <>
            <span aria-hidden>Copy</span>
            <span className="sr-only">Copy code</span>
          </>
        )}
      </button>
      <span role="status" className="sr-only">
        {copied ? COPIED : failed ? FAILED : ""}
      </span>
    </>
  );
}
