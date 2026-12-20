# Web rules

Apply to `apps/web`, `packages/ui-web` and `packages/design-tokens`. Before adding or moving files, read
[structure.md](structure.md): ownership, filenames, shared owners, landing sections, shared UI groups, hooks, services
and state (D-11).

- Start every new screen or control from the closest one that exists. Reuse its layout and components, not only its look.
  - Look in the kit on `/kit`, in `apps/web/src/shared/`, and at a screen of the same kind in [DESIGN.md](DESIGN.md).
  - Examples: a list like Invoices, a form page like New invoice, a detail page like an invoice.
- When nothing fits, research the pattern before building it.
  - Its keyboard and screen-reader behavior: [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/).
  - How two or three well-known products solve it.
- Build it once where its next use will find it.
  - Presentation without app behavior goes in `packages/ui-web`, on `/kit` with every state, in the same change.
  - App-level pieces go in `apps/web/src/shared/`; a piece tied to one product feature stays in that feature.
  - Describe the pattern in DESIGN.md.
- Use tokens from `packages/design-tokens` for every color, size, radius, shadow and duration. No pixel values.
- Landing copy is honest: no customer logos, funding badges, or claims of being regulated, insured or live.
- Never use middle dots (`·`) as separators in copy or metadata; use spacing, commas, or slashes.
- Mood images (landscapes, textures) come from Codex `image_gen` via `codex exec` (D-9). Product UI, charts and text
  are code. Store images as WebP in `apps/web/public/images/` and log them in [images.md](images.md).
- Respect `prefers-reduced-motion`; no scroll hijacking.
- Tests follow [Which tests to keep](../workflow.md#which-tests-to-keep).
  - Widths, accessibility, fonts, colors and section order are judged in review and screenshots, not tested.
  - The `lighthouse` check also scores the landing page's accessibility (R-11).
- Visual decisions follow [DESIGN.md](DESIGN.md) (tokens, type, components) and [PRODUCT.md](PRODUCT.md) (brief).
