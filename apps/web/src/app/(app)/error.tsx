"use client";

import { PageError } from "@/screens/sign-in/page-error";

const BODY = "This page failed to show. Your balances and payments are not affected.";

export default function AppError({ reset }: { reset: () => void }) {
  return <PageError body={BODY} retry={reset} />;
}
