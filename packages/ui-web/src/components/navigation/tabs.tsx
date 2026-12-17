"use client";

import * as RadixTabs from "@radix-ui/react-tabs";
import { type ReactNode, useState } from "react";
import { cx } from "../../lib/cx";
import { SEGMENT_SIZES, SEGMENT_TRACK, useSegmentIndicator } from "./segment-indicator";

export interface TabItem {
  value: string;
  label: string;
  content: ReactNode;
}

export interface TabsProps {
  items: readonly TabItem[];
  label: string;
}

export function Tabs({ items, label }: TabsProps) {
  const [value, setValue] = useState(items[0]?.value ?? "");
  const { track, indicator, item } = useSegmentIndicator<HTMLDivElement>(value);
  return (
    <RadixTabs.Root value={value} onValueChange={setValue}>
      <RadixTabs.List
        ref={track}
        aria-label={label}
        className={cx(
          "grid w-full auto-cols-[minmax(max-content,1fr)] grid-flow-col sm:inline-grid sm:w-auto",
          SEGMENT_TRACK,
          SEGMENT_SIZES.md.track,
        )}
      >
        <span aria-hidden {...indicator} />
        {items.map((tab) => (
          <RadixTabs.Trigger
            key={tab.value}
            value={tab.value}
            data-selected={tab.value === value || undefined}
            className={cx(item, SEGMENT_SIZES.md.item, "px-4")}
          >
            {tab.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((tab) => (
        <RadixTabs.Content key={tab.value} value={tab.value} className="mt-6">
          {tab.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
