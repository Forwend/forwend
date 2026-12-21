"use client";

import { Button } from "@forwend/ui-web";
import { ArrowDown, ArrowUp, CornerDownLeft, FileText, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { DOCS_SEARCH_COPY, DOCS_SEARCH_SUGGESTIONS } from "./constants/docs-search";
import styles from "./docs.module.css";
import type { DocsSearchGroup, DocsSearchText } from "./types/docs";

type SearchDocs = (query: string) => DocsSearchGroup[];

interface Row {
  href: string;
  section: boolean;
  title: DocsSearchText;
  snippet?: DocsSearchText;
  tag?: string;
}

interface Block {
  key: string;
  label: string;
  showLabel: boolean;
  rows: Row[];
}

const plain = (text: string): DocsSearchText => ({ text, marks: [] });

const SUGGESTED: Block = {
  key: "suggested",
  label: DOCS_SEARCH_COPY.suggested,
  showLabel: true,
  rows: DOCS_SEARCH_SUGGESTIONS.map((page) => ({
    href: page.href,
    section: false,
    title: plain(page.title),
    snippet: plain(page.description),
    tag: page.group,
  })),
};

let engine: Promise<SearchDocs> | undefined;

// The search code and docs corpus load on first use, so initial docs routes ship neither.
function loadSearch(): Promise<SearchDocs> {
  engine ??= Promise.all([import("./lib/docs-search"), import("./constants/docs-content")]).then(
    ([{ buildDocsIndex, searchDocs }, { DOCS_PAGES }]) => {
      const index = buildDocsIndex(DOCS_PAGES);
      return (query) => searchDocs(index, query);
    },
    (error) => {
      engine = undefined;
      throw error;
    },
  );
  return engine;
}

// Kept outside the component: opening a result on another page remounts the header.
let pendingTarget: { path: string; hash: string } | null = null;

function showTarget(hash: string) {
  if (!hash) {
    window.scrollTo({ top: 0 });
    document.getElementById("docs-content")?.focus({ preventScroll: true });
    return;
  }
  const heading = document.getElementById(hash);
  heading?.scrollIntoView();
  (heading?.querySelector("a") ?? heading)?.focus({ preventScroll: true });
}

function blocksFor(groups: DocsSearchGroup[]): Block[] {
  return groups.map((group) => {
    const page = group.hits.find((hit) => !hit.section);
    return {
      key: group.href,
      // Two pages can share a title (the Invoices guide and its API page); the docs group tells them apart.
      label: `${group.page.text}, ${group.group}`,
      showLabel: false,
      rows: [
        {
          href: group.href,
          section: false,
          title: group.page,
          snippet: page?.snippet?.marks.length ? page.snippet : undefined,
          tag: group.group,
        },
        ...group.hits.filter((hit) => hit.section),
      ],
    };
  });
}

function Marked({ text }: { text: DocsSearchText }) {
  const parts: (string | React.JSX.Element)[] = [];
  let at = 0;
  for (const [start, end] of text.marks) {
    parts.push(text.text.slice(at, start), <mark key={start}>{text.text.slice(start, end)}</mark>);
    at = end;
  }
  parts.push(text.text.slice(at));
  return parts;
}

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

const noSubscription = () => () => {};
const shortcutHint = () =>
  /Mac|iPhone|iPad/.test(navigator.platform)
    ? DOCS_SEARCH_COPY.macShortcut
    : DOCS_SEARCH_COPY.shortcut;

export function DocsSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const panel = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const navigating = useRef(false);
  const movedByKey = useRef(false);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const triggerId = useId();
  const listId = useId();
  const [search, setSearch] = useState<{ run: SearchDocs } | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const hint = useSyncExternalStore(noSubscription, shortcutHint, () => null);

  const ensureSearch = useCallback(() => {
    setLoadState((state) => (state === "ready" ? state : "loading"));
    void loadSearch().then(
      (run) => {
        setSearch({ run });
        setLoadState("ready");
      },
      () => setLoadState("error"),
    );
  }, []);

  const trimmed = query.trim();
  const waitingForSearch = Boolean(trimmed) && !search;
  const { groups, blocks, rows } = useMemo(() => {
    if (waitingForSearch) return { groups: null, blocks: [] as Block[], rows: [] as Row[] };
    const nextGroups = trimmed && search ? search.run(trimmed) : null;
    const nextBlocks = nextGroups?.length ? blocksFor(nextGroups) : [SUGGESTED];
    return {
      groups: nextGroups,
      blocks: nextBlocks,
      rows: nextBlocks.flatMap((block) => block.rows),
    };
  }, [trimmed, search, waitingForSearch]);
  // The best match is active, even when it is a section under its page's row.
  const best = groups?.[0]?.hits[0]?.section ? 1 : 0;
  const current = rows.length ? Math.min(active ?? best, rows.length - 1) : -1;

  const open = useCallback(() => {
    if (!panel.current || panel.current.open) return;
    ensureSearch();
    pointer.current = null;
    panel.current.showModal();
    input.current?.focus();
  }, [ensureSearch]);

  function go(href: string) {
    const url = new URL(href, window.location.href);
    navigating.current = true;
    panel.current?.close();
    router.push(href);
    if (url.pathname === pathname) showTarget(url.hash.slice(1));
    else pendingTarget = { path: url.pathname, hash: url.hash.slice(1) };
  }

  useEffect(() => {
    if (pendingTarget?.path !== pathname) return;
    showTarget(pendingTarget.hash);
    pendingTarget = null;
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const command = event.metaKey || event.ctrlKey;
      // Browser autofill sends keydown events with no key.
      if (command && !event.altKey && !event.shiftKey && event.key?.toLowerCase() === "k") {
        event.preventDefault();
        if (panel.current?.open) panel.current.close();
        else open();
      } else if (event.key === "/" && !command && !event.altKey && !isTyping(event.target)) {
        event.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useLayoutEffect(() => {
    const list = body.current;
    const option = document.getElementById(`${listId}-${current}`);
    if (!movedByKey.current || !list || !option) return;
    movedByKey.current = false;
    // The first row of a group brings the group's label into view with it.
    const group = option.parentElement;
    const first = group?.querySelector('[role="option"]') === option;
    const pad = Number.parseFloat(getComputedStyle(list).paddingTop);
    const top = (first && group ? group.offsetTop : option.offsetTop) - pad;
    const bottom = option.offsetTop + option.offsetHeight + pad;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }, [current, listId]);

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && rows.length > 0) {
      event.preventDefault();
      movedByKey.current = true;
      setActive((current + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
    } else if (event.key === "Enter" && !waitingForSearch && rows[current]) {
      event.preventDefault();
      go(rows[current].href);
    }
  }

  let index = -1;
  return (
    <>
      <Button
        id={triggerId}
        variant="secondary"
        className={styles.searchTrigger}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        onClick={open}
      >
        <Search aria-hidden className="size-4" />
        <span>{DOCS_SEARCH_COPY.trigger}</span>
        {hint ? (
          <kbd aria-hidden className={styles.searchKey}>
            {hint}
          </kbd>
        ) : null}
      </Button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the click only catches the backdrop; Escape is the keyboard way out */}
      <dialog
        ref={panel}
        aria-label={DOCS_SEARCH_COPY.label}
        className={styles.searchPanel}
        onClick={(event) => {
          if (event.target === panel.current) panel.current.close();
        }}
        onClose={() => {
          setQuery("");
          setActive(null);
          if (!navigating.current) document.getElementById(triggerId)?.focus();
          navigating.current = false;
        }}
      >
        <div className={styles.searchBar}>
          <Search aria-hidden className={styles.searchBarIcon} />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label={DOCS_SEARCH_COPY.label}
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={rows[current] ? `${listId}-${current}` : undefined}
            placeholder={DOCS_SEARCH_COPY.placeholder}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(null);
              if (loadState === "error" || loadState === "idle") ensureSearch();
              if (body.current) body.current.scrollTop = 0;
            }}
            onKeyDown={onKeyDown}
            className={styles.searchInput}
          />
          <Button
            variant="ghost"
            className={styles.searchCancel}
            onClick={() => panel.current?.close()}
          >
            {DOCS_SEARCH_COPY.cancel}
          </Button>
        </div>
        <div ref={body} className={styles.searchBody}>
          {waitingForSearch ? (
            <div className={styles.searchEmpty}>
              <p>
                {loadState === "error" ? DOCS_SEARCH_COPY.loadFailed : DOCS_SEARCH_COPY.loading}
              </p>
              {loadState === "error" ? (
                <Button size="sm" variant="secondary" onClick={ensureSearch}>
                  {DOCS_SEARCH_COPY.retry}
                </Button>
              ) : null}
            </div>
          ) : groups && !groups.length ? (
            <div className={styles.searchEmpty}>
              <p>{DOCS_SEARCH_COPY.noResults(trimmed)}</p>
              <p>{DOCS_SEARCH_COPY.noResultsHint}</p>
            </div>
          ) : null}
          <div
            id={listId}
            role="listbox"
            aria-label={groups?.length ? DOCS_SEARCH_COPY.results : DOCS_SEARCH_COPY.suggested}
          >
            {blocks.map((block) => (
              // biome-ignore lint/a11y/useSemanticElements: a group of listbox options; a fieldset groups form controls
              <div key={block.key} role="group" aria-label={block.label}>
                {block.showLabel ? (
                  <div aria-hidden className={styles.searchLabel}>
                    {block.label}
                  </div>
                ) : null}
                {block.rows.map((row) => {
                  index += 1;
                  const at = index;
                  return (
                    <a
                      key={row.href}
                      id={`${listId}-${at}`}
                      role="option"
                      aria-selected={at === current}
                      tabIndex={-1}
                      href={row.href}
                      className={row.section ? styles.searchSection : styles.searchPage}
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                          return;
                        event.preventDefault();
                        go(row.href);
                      }}
                      onPointerMove={(event) => {
                        // A list that changes under a still pointer sends moves too; only a real move picks a row.
                        const last = pointer.current;
                        pointer.current = { x: event.clientX, y: event.clientY };
                        if (!last || (last.x === event.clientX && last.y === event.clientY)) return;
                        if (at !== current) setActive(at);
                      }}
                    >
                      {row.section ? null : <FileText aria-hidden className={styles.searchIcon} />}
                      <span className={styles.searchText}>
                        <span className={styles.searchTitle}>
                          <Marked text={row.title} />
                        </span>
                        {row.snippet ? (
                          <span className={styles.searchSnippet}>
                            <Marked text={row.snippet} />
                          </span>
                        ) : null}
                      </span>
                      {row.tag ? (
                        <span aria-hidden className={styles.searchTag}>
                          {row.tag}
                        </span>
                      ) : null}
                      <CornerDownLeft aria-hidden className={styles.searchEnter} />
                    </a>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div aria-hidden className={styles.searchFooter}>
          <span className={styles.searchHint}>
            <kbd className={styles.searchKey}>
              <ArrowUp className={styles.searchKeyIcon} />
            </kbd>
            <kbd className={styles.searchKey}>
              <ArrowDown className={styles.searchKeyIcon} />
            </kbd>
            {DOCS_SEARCH_COPY.move}
          </span>
          <span className={styles.searchHint}>
            <kbd className={styles.searchKey}>
              <CornerDownLeft className={styles.searchKeyIcon} />
            </kbd>
            {DOCS_SEARCH_COPY.open}
          </span>
          <span className={styles.searchHint}>
            <kbd className={styles.searchKey}>Esc</kbd>
            {DOCS_SEARCH_COPY.close}
          </span>
        </div>
        {/* Always mounted: a live region added together with its text is often not read. */}
        <p role="status" className="sr-only">
          {!trimmed
            ? ""
            : waitingForSearch
              ? loadState === "error"
                ? DOCS_SEARCH_COPY.loadFailed
                : DOCS_SEARCH_COPY.loading
              : groups?.length
                ? DOCS_SEARCH_COPY.count(rows.length)
                : groups
                  ? DOCS_SEARCH_COPY.noResults(trimmed)
                  : ""}
        </p>
      </dialog>
    </>
  );
}
