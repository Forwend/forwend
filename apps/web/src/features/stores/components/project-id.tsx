"use client";

import { CopyButton } from "@forwend/ui-web";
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
        {storeId}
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
