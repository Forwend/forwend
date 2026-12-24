"use client";

import { Button, SelectMenu, type SelectMenuProps, Sheet } from "@forwend/ui-web";
import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";

const COPY = {
  filters: "Filters",
  filtersOn: (n: number) => `Filters, ${n} on`,
};

/** One filter of a list; each group's first option is its default, such as All. */
export type FilterGroup = SelectMenuProps<string>;

/** A typed menu as a group: the sheet only hands back values from the group's own options. */
export function filterGroup<T extends string>(group: SelectMenuProps<T>): FilterGroup {
  return group as unknown as FilterGroup;
}

/** A list's filter menus: in the toolbar from small screens up, one Filters button and sheet on phones. */
export function ListFilters({ groups }: { groups: readonly FilterGroup[] }) {
  const [open, setOpen] = useState(false);
  const on = groups.filter((group) => group.value !== group.options[0]?.value).length;
  return (
    <>
      <span className="contents max-sm:hidden">
        {groups.map((group) => (
          <SelectMenu key={group.label} {...group} />
        ))}
      </span>
      <Button
        variant="secondary"
        className="relative w-12 px-0 sm:hidden phone:h-11! phone:rounded-field!"
        aria-label={on ? COPY.filtersOn(on) : COPY.filters}
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal aria-hidden className="size-[var(--fw-icon-md)]" />
        {on ? (
          <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-pill bg-accent px-1 text-xs font-semibold text-on-accent">
            {on}
          </span>
        ) : null}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={COPY.filters}>
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <Chips
              key={group.label}
              group={group}
              named={groups.length > 1}
              // With one filter there is nothing left to choose, so a tap also closes the sheet.
              onPick={groups.length > 1 ? undefined : () => setOpen(false)}
            />
          ))}
        </div>
      </Sheet>
    </>
  );
}

/** One filter's choices as chips: a choice applies at once, so the list behind updates; the arrow keys stay. */
function Chips({
  group,
  named,
  onPick,
}: {
  group: FilterGroup;
  named: boolean;
  onPick?: () => void;
}) {
  const name = useId();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className={named ? "mb-2.5 text-sm font-medium text-muted" : "sr-only"}>
        {group.label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {group.options.map((option) => (
          <label
            key={option.value}
            className="relative inline-flex h-11 cursor-pointer items-center gap-2 rounded-md px-3.5 text-row font-medium text-ink shadow-[inset_0_0_0_1px_var(--fw-line-strong)] has-checked:bg-ink has-checked:text-bg has-checked:shadow-none has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === group.value}
              onChange={() => group.onValueChange(option.value)}
              onClick={(event) => {
                if (event.detail > 0) onPick?.();
              }}
              className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
            />
            {option.icon ? <option.icon aria-hidden className="size-4 opacity-70" /> : null}
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
