import { BUTTON_SIZES, buttonClasses } from "@forwend/ui-web";
import type { Metadata } from "next";
import Link from "next/link";
import { SignInFrame } from "@/screens/sign-in/sign-in-frame";
import { APP_ROUTES } from "@/shared/config/routes";
import { NO_INDEX } from "@/shared/config/site";

const NOT_FOUND = {
  code: "404",
  title: "Page not found",
  body: "This page doesn't exist or has moved.",
  action: "Back to Forwend",
} as const;

export const metadata: Metadata = {
  title: "Page not found",
  robots: NO_INDEX,
};

export default function NotFound() {
  return (
    <SignInFrame>
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="font-display text-8xl leading-none font-medium tracking-tighter text-ink tabular-nums">
          {NOT_FOUND.code}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-balance text-ink">
          {NOT_FOUND.title}
        </h1>
        <p className="text-balance text-muted">{NOT_FOUND.body}</p>
        <Link
          href={APP_ROUTES.site}
          className={`mt-6 w-full ${buttonClasses({ size: BUTTON_SIZES.lg })}`}
        >
          {NOT_FOUND.action}
        </Link>
      </div>
    </SignInFrame>
  );
}
