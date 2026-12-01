import type { LinkedAccountWithMetadata } from "@privy-io/react-auth";
import { SETTINGS_COPY } from "@/screens/settings/constants/settings-copy";

const NAMES = SETTINGS_COPY.account.methods;

export interface SignInMethod {
  key: string;
  name: string;
  detail: string;
}

/** Email and Google with one address read as one row. */
export function signInMethods(accounts: readonly LinkedAccountWithMetadata[]): SignInMethod[] {
  const methods = accounts.flatMap((account): SignInMethod[] => {
    if (account.type === "email")
      return [{ key: account.address, name: NAMES.email, detail: account.address }];
    if (account.type === "google_oauth")
      return [{ key: `google:${account.email}`, name: NAMES.google, detail: account.email }];
    return [];
  });
  const [first, second] = methods;
  if (first && second && first.detail.toLowerCase() === second.detail.toLowerCase())
    return [{ ...first, name: NAMES.emailAndGoogle }];
  return methods;
}
