export interface LegalSection {
  id: string;
  title: string;
  body: readonly (string | readonly string[])[]; // a string is a paragraph, an array a bullet list
}

export interface LegalDocument {
  title: string;
  description: string;
  updated: string;
  intro: string;
  sections: readonly LegalSection[];
}
