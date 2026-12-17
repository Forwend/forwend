export interface DocsField {
  name: string;
  type: string;
  description: string;
}

export interface DocsSection {
  id: string;
  title: string;
  paragraphs?: readonly string[];
  points?: readonly string[];
  code?: { language: string; code: string };
  fields?: readonly DocsField[];
  fieldLabel?: string;
  method?: "GET" | "POST";
  path?: string;
  scope?: string;
  links?: readonly { label: string; slug: string }[];
}

export interface DocsArticle {
  slug: string;
  group: string;
  title: string;
  description: string;
  sections: readonly DocsSection[];
  next?: string;
  previous?: string;
}

export interface DocsSearchEntry {
  page: string;
  group: string;
  /** The section's title, or the page's for the page itself. */
  title: string;
  text: string;
  /** The section's code sample, searched after its prose. */
  code: string;
  href: string;
  section: boolean;
}

/** Text with the `[start, end)` ranges that matched the query. */
export interface DocsSearchText {
  text: string;
  marks: readonly (readonly [number, number])[];
}

export interface DocsSearchHit {
  href: string;
  section: boolean;
  title: DocsSearchText;
  snippet?: DocsSearchText;
}

export interface DocsSearchGroup {
  href: string;
  page: DocsSearchText;
  group: string;
  /** Best first; a hit that is not a section is the page itself. */
  hits: readonly DocsSearchHit[];
}

export interface LegalDocument extends Pick<DocsArticle, "title" | "description" | "sections"> {
  href: string;
  updated: string;
  intro: string;
}
