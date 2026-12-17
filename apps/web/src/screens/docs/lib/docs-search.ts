import { docsPath } from "@/shared/config/docs-routes";
import { DOCS_SEARCH_LIMITS } from "../constants/docs-search";
import type {
  DocsArticle,
  DocsSearchEntry,
  DocsSearchGroup,
  DocsSearchHit,
  DocsSearchText,
} from "../types/docs";

interface IndexedEntry extends DocsSearchEntry {
  pageHref: string;
  lower: { page: string; title: string; text: string; code: string };
}

export type DocsSearchIndex = readonly IndexedEntry[];

// A title match beats a body match, prose beats code, a word start beats a match inside a word.
const WEIGHT = {
  title: 100,
  text: 30,
  code: 10,
  page: 15,
  titleStart: 50,
  phraseTitle: 80,
  phraseText: 30,
};
const INSIDE_WORD = 0.2;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const LOWER = /\p{Ll}/u;
const UPPER = /\p{Lu}/u;

const flatten = (text: string) => text.replaceAll("`", "").replace(/\s+/g, " ").trim();

function entry(
  page: DocsArticle,
  title: string,
  prose: string,
  heading?: string,
  source = "",
): IndexedEntry {
  const text = flatten(prose);
  const code = flatten(source);
  return {
    page: page.title,
    group: page.group,
    title,
    text,
    code,
    href: docsPath(page.slug, heading),
    section: heading !== undefined,
    pageHref: docsPath(page.slug),
    lower: {
      page: page.title.toLowerCase(),
      title: title.toLowerCase(),
      text: text.toLowerCase(),
      code: code.toLowerCase(),
    },
  };
}

export function buildDocsIndex(pages: readonly DocsArticle[]): DocsSearchIndex {
  return pages.flatMap((page) => [
    entry(page, page.title, page.description),
    ...page.sections.map((section) =>
      entry(
        page,
        section.title,
        [
          section.path,
          section.scope,
          ...(section.paragraphs ?? []),
          ...(section.points ?? []),
          ...(section.fields?.map((field) => `${field.name} ${field.type} ${field.description}`) ??
            []),
        ]
          .filter(Boolean)
          .join(" "),
        section.id,
        section.code?.code,
      ),
    ),
  ]);
}

/** camelCase humps and anything after a space or a symbol start a word: "amountUsd", "idempotency_conflict". */
function startsWord(text: string, at: number): boolean {
  if (at === 0) return true;
  const before = text.charAt(at - 1);
  const here = text.charAt(at);
  return (
    !LETTER_OR_DIGIT.test(before) ||
    !LETTER_OR_DIGIT.test(here) ||
    (LOWER.test(before) && UPPER.test(here))
  );
}

const loose = (word: string) => word.length >= DOCS_SEARCH_LIMITS.looseFrom;

function canMatchInside(word: string, inside: boolean): boolean {
  return inside && loose(word);
}

/** Where `word` first starts a word of `text`, or with `inside` where it first appears; -1 if nowhere. */
function find(text: string, lower: string, word: string, inside: boolean): number {
  if (canMatchInside(word, inside)) return lower.indexOf(word);
  for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + 1)) {
    if (startsWord(text, at)) return at;
  }
  return -1;
}

function fieldScore(text: string, lower: string, word: string, weight: number, inside: boolean) {
  if (find(text, lower, word, false) !== -1) return weight;
  return find(text, lower, word, inside) !== -1 ? weight * INSIDE_WORD : 0;
}

/** Every word has to match. A section also matches a word through its page's title, but not only that way. */
function score(item: IndexedEntry, words: readonly string[], phrase: string, inside: boolean) {
  let total = 0;
  let own = false;
  for (const word of words) {
    const best = Math.max(
      fieldScore(item.title, item.lower.title, word, WEIGHT.title, inside),
      fieldScore(item.text, item.lower.text, word, WEIGHT.text, inside),
      loose(word) ? fieldScore(item.code, item.lower.code, word, WEIGHT.code, inside) : 0,
    );
    if (best) {
      total += best;
      own = true;
    } else if (item.section && find(item.page, item.lower.page, word, false) !== -1) {
      total += WEIGHT.page;
    } else {
      return 0;
    }
  }
  if (!own) return 0;
  if (item.lower.title.startsWith(phrase)) total += WEIGHT.titleStart;
  if (phrase.includes(" ")) {
    if (find(item.title, item.lower.title, phrase, inside) !== -1) total += WEIGHT.phraseTitle;
    else if (find(item.text, item.lower.text, phrase, inside) !== -1) total += WEIGHT.phraseText;
  }
  return total;
}

export function highlight(text: string, words: readonly string[], inside = false): DocsSearchText {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const word of words) {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + word.length)) {
      if (canMatchInside(word, inside) || startsWord(text, at)) ranges.push([at, at + word.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const marks: [number, number][] = [];
  for (const [start, end] of ranges) {
    const last = marks.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else marks.push([start, end]);
  }
  return { text, marks };
}

/** A short piece of `text` around the first match, cut between words. */
export function snippet(
  text: string,
  words: readonly string[],
  phrase: string,
  inside = false,
): DocsSearchText {
  const lower = text.toLowerCase();
  const { snippet: length, snippetLead } = DOCS_SEARCH_LIMITS;
  let anchor = phrase.includes(" ") ? find(text, lower, phrase, inside) : -1;
  if (anchor === -1) {
    const found = words.map((word) => find(text, lower, word, inside)).filter((at) => at !== -1);
    anchor = found.length ? Math.min(...found) : 0;
  }
  let start = Math.max(0, anchor - snippetLead);
  if (start > 0) {
    const space = text.indexOf(" ", start);
    start = space !== -1 && space < anchor ? space + 1 : anchor;
  }
  let end = Math.min(text.length, start + length);
  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);
    if (space > anchor) end = space;
  }
  const cut = `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
  return highlight(cut, words, inside);
}

function rank(index: DocsSearchIndex, words: readonly string[], phrase: string, inside: boolean) {
  return index
    .map((item) => ({ item, score: score(item, words, phrase, inside) }))
    .filter((ranked) => ranked.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * Results grouped by page, best page first. Words match at the start of a word; matches inside a word count only
 * when nothing starts with the query, so "ho" never lists every "who" and "shows".
 */
export function searchDocs(index: DocsSearchIndex, query: string): DocsSearchGroup[] {
  const phrase = query.trim().toLowerCase().replace(/\s+/g, " ");
  const words = [...new Set(phrase.split(" ").filter(Boolean))];
  if (!words.length) return [];
  let inside = false;
  let ranked = rank(index, words, phrase, inside);
  if (!ranked.length) {
    inside = true;
    ranked = rank(index, words, phrase, inside);
  }
  const groups = new Map<string, DocsSearchGroup & { hits: DocsSearchHit[] }>();
  for (const { item } of ranked) {
    let group = groups.get(item.pageHref);
    if (!group) {
      if (groups.size === DOCS_SEARCH_LIMITS.pages) continue;
      group = {
        href: item.pageHref,
        page: highlight(item.page, words, inside),
        group: item.group,
        hits: [],
      };
      groups.set(item.pageHref, group);
    }
    const sections = group.hits.filter((hit) => hit.section).length;
    if (item.section && sections === DOCS_SEARCH_LIMITS.sectionsPerPage) continue;
    // A snippet comes from the prose unless only the code sample matched.
    const fromCode =
      !words.some((word) => find(item.text, item.lower.text, word, inside) !== -1) &&
      words.some((word) => loose(word) && find(item.code, item.lower.code, word, inside) !== -1);
    const source = fromCode || !item.text ? item.code : item.text;
    group.hits.push({
      href: item.href,
      section: item.section,
      title: highlight(item.title, words, inside),
      snippet: source ? snippet(source, words, phrase, inside) : undefined,
    });
  }
  return [...groups.values()];
}
