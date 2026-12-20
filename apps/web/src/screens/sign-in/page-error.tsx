"use client";

import { BUTTON_SIZES, BUTTON_VARIANTS, Button, buttonClasses } from "@forwend/ui-web";
import Link from "next/link";
import { SignInFrame } from "@/screens/sign-in/sign-in-frame";
import { APP_ROUTES } from "@/shared/config/routes";

const PAGE_ERROR = {
  title: "Something went wrong",
  retry: "Try again",
  home: "Back to Forwend",
} as const;

export interface PageErrorProps {
  body: string;
  retry: () => void;
}

/** A route's error page, in the sign-in frame: what stays safe, one way to retry, and a link home. */
export function PageError({ body, retry }: PageErrorProps) {
  return (
    <SignInFrame>
      <div role="alert" className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance text-ink">
          {PAGE_ERROR.title}
        </h1>
        <p className="text-balance text-muted">{body}</p>
        <div className="mt-6 flex w-full flex-col gap-3">
          <Button size={BUTTON_SIZES.lg} className="w-full" onClick={retry}>
            {PAGE_ERROR.retry}
          </Button>
          <Link
            href={APP_ROUTES.site}
            className={`w-full ${buttonClasses({ variant: BUTTON_VARIANTS.secondary, size: BUTTON_SIZES.lg })}`}
          >
            {PAGE_ERROR.home}
          </Link>
        </div>
      </div>
    </SignInFrame>
  );
}
