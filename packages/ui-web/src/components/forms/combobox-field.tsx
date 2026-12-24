"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { cx } from "../../lib/cx";
import {
  PHONE_POPOVER_CLASSES,
  PHONE_POPOVER_PLACE,
  SheetGestures,
  SheetGrip,
  SheetTitle,
  SheetVeil,
} from "../overlays/phone-sheet";
import { FIELD_CONTROL_CLASSES, OPTION_ROW_CLASSES } from "./field-classes";
import { FieldMessage, fieldMessageId } from "./field-message";

export interface ComboboxOption {
  value: string;
  label: string;
  detail?: string;
  icon?: ReactNode;
}

export interface ComboboxFieldProps {
  label: string;
  options: readonly ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchLabel?: string;
  noResults?: string;
  hint?: string;
  error?: string;
  id?: string;
  className?: string;
  onSearchChange?: (text: string) => void;
  valueLabel?: string;
  loading?: boolean;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

// Best first: a label that starts with the words, then a word that does, then any match; ties keep list order.
function matching(options: readonly ComboboxOption[], words: string): ComboboxOption[] {
  const rank = (option: ComboboxOption) => {
    const label = fold(option.label);
    if (label.startsWith(words)) return 0;
    if (label.split(/[\s(-]+/).some((word) => word.startsWith(words))) return 1;
    return fold(`${option.label} ${option.detail ?? ""}`).includes(words) ? 2 : -1;
  };
  return options
    .map((option) => ({ option, rank: rank(option) }))
    .filter((match) => match.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((match) => match.option);
}

// The list's tallest (max-h-72) and shortest heights, in px: at least three and a half rows stay in view.
const LIST_MAX = 288;
const LIST_MIN = 126;
// The search row and the list's padding, plus the gap to the field and a margin to whatever clips the panel.
const PANEL_EXTRA = 64;

/** Whether the panel opens upward, and its list's height, within whatever clips it. */
function placement(field: HTMLElement): { up: boolean; list: number } {
  const box = field.getBoundingClientRect();
  let top = 0;
  let bottom = window.innerHeight;
  for (let el = field.parentElement; el; el = el.parentElement) {
    if (getComputedStyle(el).overflowY === "visible") continue;
    const clip = el.getBoundingClientRect();
    top = Math.max(top, clip.top);
    bottom = Math.min(bottom, clip.bottom);
  }
  const below = bottom - box.bottom;
  const above = box.top - top;
  const up = below < LIST_MAX + PANEL_EXTRA && above > below;
  return { up, list: Math.max(LIST_MIN, Math.min(LIST_MAX, (up ? above : below) - PANEL_EXTRA)) };
}

/** Whether focusing the search box would open a keyboard over the list. */
const onScreenKeyboard = () => window.matchMedia("(pointer: coarse)").matches;

/** For a long list (countries, saved clients); a short list stays a SelectField. */
export function ComboboxField({
  label,
  options,
  value,
  onValueChange,
  placeholder = "Choose…",
  searchLabel = "Search",
  noResults = "Nothing matches",
  hint,
  error,
  id,
  className,
  onSearchChange,
  valueLabel,
  loading = false,
}: ComboboxFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const listId = `${fieldId}-list`;
  const describedBy = fieldMessageId(fieldId, error, hint);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState({ up: false, list: LIST_MAX });
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const chosen =
    options.find((option) => option.value === value) ??
    (value && valueLabel ? { value, label: valueLabel } : undefined);
  const words = fold(query.trim());
  const shown = useMemo(
    () => (words && !onSearchChange ? matching(options, words) : options),
    [options, words, onSearchChange],
  );
  const current = Math.min(active, shown.length - 1);

  const show = () => {
    setQuery("");
    onSearchChange?.("");
    setActive(Math.max(0, options.indexOf(chosen as ComboboxOption)));
    if (trigger.current) setPlace(placement(trigger.current));
    setOpen(true);
  };
  const close = (focus = true) => {
    setOpen(false);
    if (focus) trigger.current?.focus();
  };
  const pick = (option: ComboboxOption | undefined) => {
    if (!option) return;
    onValueChange(option.value);
    close();
  };

  // A press anywhere else closes the panel without taking focus back from what was pressed.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (open && onScreenKeyboard()) panel.current?.focus({ preventScroll: true });
  }, [open]);

  // Scrolls the list alone: scrollIntoView would also move the page under a sheet that is still sliding in.
  useEffect(() => {
    const box = list.current;
    const row = open ? document.getElementById(`${listId}-${current}`) : null;
    if (!box || !row) return;
    const end = row.offsetTop + row.offsetHeight - box.clientHeight;
    box.scrollTop = Math.min(row.offsetTop, Math.max(box.scrollTop, end));
  }, [open, current, listId]);

  const onTriggerKeyDown = (event: ReactKeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      show();
    }
  };
  const onPanelKeyDown = (event: ReactKeyboardEvent) => {
    // Opened by touch, the panel holds the focus: a real keyboard's first key goes on in the search box.
    if (event.target === panel.current && event.key !== "Escape") {
      search.current?.focus();
      if (event.key === "Tab") {
        event.preventDefault();
        return;
      }
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + shown.length) % Math.max(shown.length, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      // The rows may still be the last search's: picking one could choose what wasn't asked for.
      if (!loading) pick(shown[current]);
    } else if (event.key === "Escape") {
      // Only the panel closes, not a dialog around the field.
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      // Focus goes back to the field first, so the browser moves on from it, not from a box that is gone.
      close();
    }
  };

  return (
    <div ref={root} className={cx("flex flex-col gap-1.5", className)}>
      <label id={`${fieldId}-label`} htmlFor={fieldId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <button
          ref={trigger}
          id={fieldId}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={`${fieldId}-label ${fieldId}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onClick={() => (open ? close() : show())}
          onKeyDown={onTriggerKeyDown}
          className={cx(
            FIELD_CONTROL_CLASSES,
            "group flex items-center justify-between gap-3 text-left",
            open && "border-field-focus ring-2 ring-field-ring",
          )}
        >
          <span className={cx("flex min-w-0 items-center gap-2", !chosen && "text-subtle")}>
            {chosen?.icon ? <span className="flex shrink-0">{chosen.icon}</span> : null}
            <span className="truncate">{chosen?.label ?? placeholder}</span>
          </span>
          <ChevronDown
            aria-hidden
            className={cx(
              "size-[var(--fw-icon-sm)] shrink-0 text-subtle transition-transform duration-[var(--fw-duration-fast)]",
              open && "rotate-180",
            )}
          />
        </button>
        {open ? <SheetVeil onClose={() => close()} /> : null}
        {open ? (
          // A press inside the panel keeps the search box focused, so the keys keep working; a click still picks.
          // biome-ignore lint/a11y/useSemanticElements: a fieldset would group form fields, this is a popup
          <div
            ref={panel}
            role="group"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={onPanelKeyDown}
            data-phone-sheet
            data-open
            onMouseDown={(event) => {
              if (event.target !== search.current) event.preventDefault();
            }}
            data-side={place.up ? "top" : "bottom"}
            className={cx(
              "absolute inset-x-0 z-[var(--fw-z-overlay)] overflow-hidden rounded-md border border-line bg-surface text-ink shadow-lg outline-none motion-safe:animate-[fw-pop-in_var(--fw-duration-base)_var(--fw-ease-out)]",
              place.up
                ? "bottom-full mb-1.5 [--fw-pop-y:4px]"
                : "top-full mt-1.5 [--fw-pop-y:-4px]",
              PHONE_POPOVER_CLASSES,
              PHONE_POPOVER_PLACE,
              "phone:mt-0 phone:flex phone:h-[calc(92dvh-var(--fw-keyboard,0px)-var(--fw-panned,0px))] phone:flex-col phone:overflow-hidden",
            )}
          >
            <SheetGestures panel={panel} onClose={() => close()} />
            <SheetGrip />
            <SheetTitle>{label}</SheetTitle>
            <div className="flex items-center gap-2.5 border-b border-line px-3.5 phone:mx-2 phone:mb-2 phone:rounded-md phone:border-0 phone:bg-surface-2">
              <Search aria-hidden className="size-[var(--fw-icon-sm)] shrink-0 text-subtle" />
              <input
                ref={search}
                // biome-ignore lint/a11y/noAutofocus: the panel opens to be searched; Escape returns focus to the field
                autoFocus={!onScreenKeyboard()}
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={shown[current] ? `${listId}-${current}` : undefined}
                aria-label={`${searchLabel}: ${label}`}
                placeholder={searchLabel}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  onSearchChange?.(event.target.value);
                  setActive(0);
                }}
                className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle pointer-coarse:h-11 pointer-coarse:text-base phone:h-11"
              />
            </div>
            {/* Always mounted: a live region added together with its text is often not read. */}
            <p
              role="status"
              className={
                shown.length && !loading ? "sr-only" : "px-3.5 py-6 text-center text-sm text-muted"
              }
            >
              {loading ? "Searching…" : shown.length ? "" : noResults}
            </p>
            <div
              ref={list}
              id={listId}
              role="listbox"
              aria-label={label}
              aria-busy={loading || undefined}
              style={{ maxHeight: place.list }}
              className="relative overflow-y-auto overscroll-contain p-1 empty:hidden phone:max-h-none! phone:min-h-0 phone:flex-1 phone:p-0"
            >
              {shown.map((option, i) => (
                // biome-ignore lint/a11y/useKeyWithClickEvents: the panel owns the keyboard (arrow keys and Enter)
                <div
                  key={option.value}
                  id={`${listId}-${i}`}
                  role="option"
                  tabIndex={-1}
                  // The row the keys are on is the selected one; the field's value gets the check.
                  aria-selected={i === current}
                  data-chosen={option.value === value ? "" : undefined}
                  onClick={() => pick(option)}
                  onPointerMove={() => setActive(i)}
                  className={cx(
                    OPTION_ROW_CLASSES,
                    "aria-selected:bg-surface-2 data-[chosen]:font-medium",
                  )}
                >
                  {option.icon ? <span className="flex shrink-0">{option.icon}</span> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{option.label}</span>
                    {option.detail ? (
                      <span className="block truncate text-xs font-normal text-muted">
                        {option.detail}
                      </span>
                    ) : null}
                  </span>
                  {option.value === value ? (
                    <Check aria-hidden className="size-[var(--fw-icon-sm)] shrink-0 text-accent" />
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <FieldMessage fieldId={fieldId} error={error} hint={hint} />
    </div>
  );
}
