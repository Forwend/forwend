import { Geist_Mono, Hanken_Grotesk, Noto_Sans } from "next/font/google";

// The fallback face in globals.css is metric-matched to Hanken Grotesk, so skipping preload keeps `/` focused on
// its hero display face and avoids preloading latin-ext on routes that never render extended Latin glyphs.
const sans = Hanken_Grotesk({
  subsets: ["latin", "latin-ext"],
  variable: "--fw-font-sans-loaded",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: ["Hanken Grotesk Fallback"],
});

// "optional": no fallback has its width on every system, so a late swap would rewrap code and addresses.
// Not preloaded because mono is not used above the fold on the landing or sign-in pages.
const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--fw-font-mono-loaded",
  display: "optional",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace"],
});

// The invoice and receipt PDFs' face, so previews read like the file; it covers Greek and Cyrillic, Hanken doesn't.
const document = Noto_Sans({
  subsets: ["latin", "latin-ext", "cyrillic", "greek"],
  weight: ["400", "700"],
  variable: "--fw-font-document-loaded",
  preload: false,
  adjustFontFallback: false,
  fallback: ["Noto Sans Fallback"],
});

export const fontVars = [sans, mono, document].map((f) => f.variable).join(" ");
