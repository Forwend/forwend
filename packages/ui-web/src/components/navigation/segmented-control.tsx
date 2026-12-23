"use client";

import { useId } from "react";
import { cx } from "../../lib/cx";
import { SEGMENT_SIZES, SEGMENT_TRACK, useSegmentIndicator } from "./segment-indicator";
import { SelectMenu } from "./select-menu";

export interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onValueChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onValueChange,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  const name = useId();
  const { track, indicator, item } = useSegmentIndicator<HTMLFieldSetElement>(value);
  // A phone fits four short choices in a row; more of them open as a sheet.
  const many = options.length > 4;
  const control = (
    <fieldset
      ref={track}
      className={cx(
        "inline-grid auto-cols-[minmax(max-content,1fr)] grid-flow-col items-center gap-0.5",
        SEGMENT_TRACK,
        SEGMENT_SIZES[size].track,
        many ? "phone:hidden" : "phone:grid phone:h-11 phone:w-full phone:p-0",
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      <span aria-hidden {...indicator} />
      {options.map((option) => (
        <label
          key={option.value}
          data-selected={option.value === value || undefined}
          className={cx(
            item,
            SEGMENT_SIZES[size].item,
            size === "sm" ? "px-2.5" : "px-2 sm:px-3",
            "phone:h-11 phone:text-row",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onValueChange(option.value)}
            className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
  if (!many) return control;
  return (
    <>
      {control}
      <span className="hidden phone:contents">
        <SelectMenu
          label={label}
          options={options}
          value={value}
          onValueChange={onValueChange}
          className={className}
        />
      </span>
    </>
  );
}
