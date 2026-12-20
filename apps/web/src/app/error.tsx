"use client";

import { PageError } from "@/screens/sign-in/page-error";

const BODY = "This page failed to show. Try again or head back to Forwend.";

export default function RootError({ reset }: { reset: () => void }) {
  return <PageError body={BODY} retry={reset} />;
}
