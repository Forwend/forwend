/** A list or table row that opens something: the same hover and press everywhere. */
export const ROW_INTERACTIVE_CLASSES =
  "hover:bg-[color-mix(in_oklab,var(--fw-surface-2)_50%,transparent)] active:bg-surface-2";

/** The same side padding as TABLE_ROW_CLASSES' cells. */
export const TABLE_HEAD_CLASSES =
  "border-b border-line text-left text-xs text-muted [&>th]:h-9 [&>th]:px-3 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-5 [&>th:last-child]:pr-5";

export const TABLE_ROW_CLASSES =
  "[&>td]:h-11 [&>td]:px-3 [&>td]:py-1.5 [&>td]:align-middle [&>td:first-child]:pl-5 [&>td:last-child]:pr-5";

/** TABLE_ROW_CLASSES with a phone's narrower side padding, for a table inside a panel. */
export const TABLE_ROW_COMPACT_CLASSES = `${TABLE_ROW_CLASSES} max-sm:[&>td:first-child]:pl-4 max-sm:[&>td:last-child]:pr-3 phone:text-base phone:[&>td]:py-2.5`;

/** A panel table's column from the panel's @3xl width; below it, the column's facts sit in the first cell. */
export const TABLE_CELL_WIDE_CLASSES = "hidden @3xl:table-cell";
export const TABLE_CELL_NARROW_CLASSES = "block text-xs text-muted phone:text-sm @3xl:hidden";
