"use client";

import { PageError } from "@/screens/sign-in/page-error";

const BODY = "This page failed to show. A payment you already sent is not affected.";

export default function CheckoutError({ reset }: { reset: () => void }) {
  return <PageError body={BODY} retry={reset} />;
}
