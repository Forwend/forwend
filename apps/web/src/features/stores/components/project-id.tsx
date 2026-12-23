"use client";

import { CopyButton, Tooltip } from "@forwend/ui-web";
import { STORES_COPY as COPY } from "@/features/stores/constants/stores-copy";
import { COPY_VALUE_COPY } from "@/shared/constants/copy-value-copy";

export interface ProjectIdProps {
  storeId: string;
}

export function ProjectId({ storeId }: ProjectIdProps) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      <span className="shrink-0">{COPY.projectId}</span>
      <code className="min-w-0 truncate font-mono text-xs text-ink" title={storeId}>
        <span className="phone:hidden">{storeId}</span>
        <Tooltip content={storeId}>
          <button
            type="button"
            className="hidden min-h-11 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-focus phone:inline"
          >
            {storeId.slice(0, 8)}…{storeId.slice(-4)}
          </button>
        </Tooltip>
      </code>
      <CopyButton
        text={storeId}
        label={COPY.copyLabel}
        copiedLabel={COPY_VALUE_COPY.copied}
        failedLabel={COPY_VALUE_COPY.failed}
        size="xs"
      />
    </span>
  );
}
