import { type ReactNode, useId } from "react";

/** A settings page's title: large on tablets; phones name the page in the top bar, so there it is read, not shown. */
export const SETTINGS_TITLE =
  "text-2xl font-semibold tracking-tight text-ink max-sm:sr-only lg:text-xl";
export const SETTINGS_ROW = "flex min-h-14 items-center gap-3 px-4 py-3 sm:px-5";

export interface SettingsGroupProps {
  title?: string;
  note?: ReactNode;
  children: ReactNode;
}

export function SettingsGroup({ title, note, children }: SettingsGroupProps) {
  const id = useId();
  return (
    <section aria-labelledby={title ? id : undefined} className="flex min-w-0 flex-col gap-2">
      {title ? (
        <h2 id={id} className="px-1 text-sm font-medium text-muted phone:px-0 phone:text-base">
          {title}
        </h2>
      ) : null}
      {children}
      {note ? <p className="px-1 text-sm text-muted phone:px-0">{note}</p> : null}
    </section>
  );
}
