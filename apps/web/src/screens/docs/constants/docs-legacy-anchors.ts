// Kept out of docs-content.ts so DocsLegacyLinks does not pull DOCS_PAGES into the client bundle.
export const LEGACY_DOCS_ANCHORS: Readonly<Record<string, { slug: string; heading?: string }>> = {
  start: { slug: "start/first-test-payment" },
  keys: { slug: "integrate/authentication" },
  "test-mode": { slug: "start/test-mode" },
  idempotency: { slug: "reference/request-rules", heading: "idempotency" },
  pages: { slug: "reference/request-rules", heading: "pagination" },
  errors: { slug: "reference/errors" },
  metadata: { slug: "reference/request-rules", heading: "metadata" },
  webhooks: { slug: "integrate/webhooks" },
  verify: { slug: "integrate/webhooks", heading: "verify" },
  node: { slug: "integrate/server-setup" },
  checkout: { slug: "collect/embedded-checkout" },
  versioning: { slug: "updates/versions", heading: "policy" },
  changelog: { slug: "updates/changelog" },
};
