import { Logo } from "@forwend/ui-web";
import Link from "next/link";
import { APP_ROUTES } from "@/shared/config/routes";
import { SITE_COPY } from "@/shared/constants/site-copy";
import { PRIVACY } from "./constants/privacy";
import { TERMS } from "./constants/terms";
import type { LegalDocument } from "./types/legal";

const PAGES = [
  { href: APP_ROUTES.terms, doc: TERMS },
  { href: APP_ROUTES.privacy, doc: PRIVACY },
] as const;

const FOCUS = "rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-focus";

export interface LegalScreenProps {
  doc: LegalDocument;
}

/** The Terms of Service and the Privacy Policy, laid out like Stop reminders with a readable column. */
export function LegalScreen({ doc }: LegalScreenProps) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-6xl flex-col gap-8 fw-safe-x pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:gap-12 lg:py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Link href={APP_ROUTES.site} aria-label={SITE_COPY.home} className={FOCUS}>
          <Logo />
        </Link>
        <nav aria-label="Legal" className="flex gap-6 text-sm">
          {PAGES.map(({ href, doc: page }) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={page === doc ? "page" : undefined}
              className={`${FOCUS} inline-flex min-h-11 items-center text-muted hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink`}
            >
              {page.title}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-prose flex-col gap-10 text-ink">
        <div className="flex flex-col gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {doc.title}
          </h1>
          <p className="text-sm text-muted">Last updated {doc.updated}</p>
          <p className="mt-2">{doc.intro}</p>
        </div>
        {doc.sections.map((section) => (
          <section key={section.id} aria-labelledby={section.id} className="flex flex-col gap-3">
            <h2 id={section.id} className="text-xl font-semibold tracking-tight">
              {section.title}
            </h2>
            {section.body.map((block) =>
              typeof block === "string" ? (
                <p key={block} className="break-words">
                  {block}
                </p>
              ) : (
                <ul key={block[0]} className="flex list-disc flex-col gap-2 pl-5 break-words">
                  {block.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ),
            )}
          </section>
        ))}
      </main>
    </div>
  );
}
