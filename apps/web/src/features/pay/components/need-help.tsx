"use client";

import { BUTTON_VARIANTS, buttonClasses, CopyButton, Dialog } from "@forwend/ui-web";
import { Mail } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import { SITE } from "@/shared/config/site";

const EMBED_PATH = /^\/embed\//;

export function NeedHelp({ trigger }: { trigger?: (open: () => void) => ReactNode }) {
  // Read after mount: the page is drawn on the server first.
  const [page, setPage] = useState({ host: "", payLink: "", embedded: false });
  useEffect(() => {
    const { host, origin, pathname } = window.location;
    setPage({
      host,
      payLink: origin + pathname.replace(EMBED_PATH, "/pay/"),
      embedded: EMBED_PATH.test(pathname),
    });
  }, []);
  const support = SITE.supportEmail;
  return (
    <Dialog
      triggerLabel={COPY.help}
      title={COPY.help}
      closeLabel={COPY.close}
      triggerVariant={BUTTON_VARIANTS.ghost}
      triggerClassName="h-auto! rounded-sm! px-0! text-xs! font-normal! phone:min-h-11 phone:text-sm! text-muted! hover:bg-transparent! hover:text-ink!"
      trigger={trigger}
    >
      <div className="flex flex-col divide-y divide-line text-sm leading-6 phone:text-base">
        <Section title={COPY.helpSections.check}>
          <p>
            {page.embedded ? COPY.embeddedHost : COPY.host}{" "}
            <strong className="font-medium text-ink">{page.host}</strong>.{" "}
            {page.embedded ? COPY.embeddedHostHint : COPY.hostHint}
          </p>
          <p>{COPY.scam}</p>
          <p>{COPY.unverifiedName}</p>
        </Section>
        <Section title={COPY.helpSections.held}>
          {COPY.heldHelp.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </Section>
        <Section title={COPY.helpSections.wrong}>
          <p>{COPY.wrongHelp}</p>
        </Section>
        {support ? (
          <div className="flex flex-col items-center gap-2 pt-5">
            <a
              href={`mailto:${support}?subject=${encodeURIComponent(COPY.supportMail.subject)}&body=${encodeURIComponent(COPY.supportMail.body(page.payLink))}`}
              className={`${buttonClasses({ variant: "secondary" })} w-full gap-2`}
            >
              <Mail aria-hidden className="size-[var(--fw-icon-md)]" />
              {COPY.emailSupport}
            </a>
            <SupportAddress email={support} />
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

function SupportAddress({ email }: { email: string }) {
  return (
    <p className="flex items-center gap-1 text-xs text-subtle">
      {COPY.supportAddress(email)}
      <CopyButton
        text={email}
        label={COPY.copyEmail}
        copiedLabel={COPY.emailCopied}
        failedLabel={COPY.copyEmailFailed}
      />
    </p>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5 py-4 first:pt-0">
      <h3 className="font-medium text-ink">{title}</h3>
      {children}
    </section>
  );
}
