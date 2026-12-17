import { describe, expect, it } from "vitest";
import { DOCS_PAGES } from "../constants/docs-content";
import { DOCS_SEARCH_LIMITS, DOCS_SEARCH_SUGGESTIONS } from "../constants/docs-search";
import { buildDocsIndex, highlight, searchDocs, snippet } from "../lib/docs-search";
import type { DocsArticle, DocsSearchText } from "../types/docs";

function page(slug: string, title: string, sections: [string, string][]): DocsArticle {
  return {
    slug,
    group: "Guides",
    title,
    description: `${title} guide.`,
    sections: sections.map(([id, text]) => ({ id, title: id, paragraphs: [text] })),
  };
}

const marked = ({ text, marks }: DocsSearchText) => marks.map(([from, to]) => text.slice(from, to));

describe("searchDocs", () => {
  it("lists each page once, with its matching sections under it", () => {
    const index = buildDocsIndex([
      page("a", "Payments", [
        ["one", "Refunds go back to the payer."],
        ["two", "A refund takes a minute."],
      ]),
      page("b", "Stores", [["three", "Stores can refund."]]),
    ]);
    const groups = searchDocs(index, "refund");
    expect(groups.map((group) => group.page.text)).toEqual(["Payments", "Stores"]);
    expect(groups[0]?.hits.map((hit) => hit.href)).toEqual(["/docs/a#one", "/docs/a#two"]);
    expect(groups[0]?.href).toBe("/docs/a");
  });

  it("ranks a title match above a body match", () => {
    const index = buildDocsIndex([
      page("body", "Basics", [["intro", "Webhooks tell your server a payment changed."]]),
      page("title", "Webhooks", [["setup", "Add an endpoint."]]),
    ]);
    expect(searchDocs(index, "webhooks")[0]?.href).toBe("/docs/title");
  });

  it("matches at word starts and uses matches inside words only when nothing starts with the query", () => {
    const index = buildDocsIndex([
      page("hosted", "Hosted pages", [["how", "The hosted page shows the total."]]),
      page("ghost", "Other", [["who", "Ghosts and whose shows."]]),
    ]);
    for (const query of ["ho", "hos"]) {
      expect(searchDocs(index, query).map((group) => group.href)).toEqual(["/docs/hosted"]);
    }
    const inside = searchDocs(index, "ost");
    expect(inside.map((group) => group.href).sort()).toEqual(["/docs/ghost", "/docs/hosted"]);
    expect(searchDocs(index, "os")).toEqual([]);
  });

  it("treats camelCase humps and symbols as word starts", () => {
    const index = buildDocsIndex([
      page("a", "Fields", [["amount", "Send amountUsd and the idempotency_conflict code."]]),
    ]);
    for (const query of ["usd", "conflict"]) {
      const hit = searchDocs(index, query)[0]?.hits[0];
      expect(hit?.href).toBe("/docs/a#amount");
      expect(marked(hit?.snippet ?? { text: "", marks: [] }).map((m) => m.toLowerCase())).toEqual([
        query,
      ]);
    }
  });

  it("needs every word, and ranks the whole phrase higher", () => {
    const index = buildDocsIndex([
      page("apart", "Events", [["apart", "A webhook arrives. Later you sign in."]]),
      page("one", "Other", [["only", "A webhook arrives."]]),
      page("phrase", "Security", [["phrase", "Check the webhook signature."]]),
    ]);
    expect(searchDocs(index, "webhook sign").map((group) => group.href)).toEqual([
      "/docs/phrase",
      "/docs/apart",
    ]);
  });

  it("caps the pages and the sections per page", () => {
    const pages = Array.from({ length: 9 }, (_, n) =>
      page(
        `p${n}`,
        `Page ${n}`,
        Array.from({ length: 6 }, (_, s): [string, string] => [`s${s}`, "Invoices are paid."]),
      ),
    );
    const groups = searchDocs(buildDocsIndex(pages), "invoices");
    expect(groups).toHaveLength(DOCS_SEARCH_LIMITS.pages);
    for (const group of groups) {
      expect(group.hits.filter((hit) => hit.section).length).toBe(
        DOCS_SEARCH_LIMITS.sectionsPerPage,
      );
    }
  });

  it("finds a section by its code sample after prose, and never by a short word in code", () => {
    const code = page("code", "Server", []);
    const index = buildDocsIndex([
      {
        ...code,
        sections: [
          { id: "c", title: "Example", code: { language: "ts", code: "verifyWebhook(body)" } },
        ],
      },
      page("prose", "Checks", [["p", "Call verifyWebhook on the raw body."]]),
    ]);
    const groups = searchDocs(index, "verifywebhook");
    expect(groups.map((group) => group.href)).toEqual(["/docs/prose", "/docs/code"]);
    expect(groups[1]?.hits[0]?.snippet?.text).toBe("verifyWebhook(body)");
    expect(searchDocs(index, "bo").map((group) => group.href)).toEqual(["/docs/prose"]);
  });

  it("returns nothing for an empty query or a query that matches nothing", () => {
    const index = buildDocsIndex(DOCS_PAGES);
    expect(searchDocs(index, "   ")).toEqual([]);
    expect(searchDocs(index, "zzqx frobnicate")).toEqual([]);
  });

  it("gives short queries over the real docs one group per page and only word-start marks", () => {
    const groups = searchDocs(buildDocsIndex(DOCS_PAGES), "ho");
    const pages = groups.map((group) => group.href);
    expect(new Set(pages).size).toBe(pages.length);
    for (const hit of groups.flatMap((group) => group.hits)) {
      for (const text of [hit.title, hit.snippet].filter((part) => part !== undefined)) {
        for (const [from] of text.marks)
          expect(/[\p{L}\p{N}]/u.test(text.text[from - 1] ?? " ")).toBe(false);
      }
    }
  });
});

describe("snippet", () => {
  const text =
    "Forwend sends one event for each change. Your server checks the webhook signature with the signing secret before it trusts the body, then answers quickly and does the slow work later.";

  it("cuts between words and marks the match", () => {
    const result = snippet(text, ["signature"], "signature");
    expect(result.text.startsWith("…")).toBe(true);
    expect(result.text.endsWith("…")).toBe(true);
    const inner = result.text.slice(1, -1);
    const at = text.indexOf(inner);
    expect(at).toBeGreaterThan(0);
    expect(text[at - 1]).toBe(" ");
    expect(text[at + inner.length]).toBe(" ");
    expect(marked(result)).toEqual(["signature"]);
  });

  it("keeps short text whole", () => {
    expect(snippet("Pay with test tokens.", ["test"], "test")).toEqual({
      text: "Pay with test tokens.",
      marks: [[9, 13]],
    });
  });
});

describe("highlight", () => {
  it("merges overlapping words and marks only word starts", () => {
    expect(highlight("Webhook webhooks shows", ["web", "webhook", "ho"]).marks).toEqual([
      [0, 7],
      [8, 15],
    ]);
  });
});

describe("suggestions", () => {
  it("name real docs pages", () => {
    for (const slug of DOCS_SEARCH_SUGGESTIONS) {
      expect(DOCS_PAGES.some((docsPage) => docsPage.slug === slug)).toBe(true);
    }
  });
});
