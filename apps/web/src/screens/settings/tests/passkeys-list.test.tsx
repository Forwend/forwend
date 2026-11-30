// @vitest-environment jsdom
import { ToastProvider, TooltipProvider } from "@forwend/ui-web";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Passkeys } from "@/screens/settings/passkeys";

const privy = vi.hoisted(() => ({
  accounts: [] as unknown[],
  unlink: vi.fn(async (_: string) => ({})),
  link: vi.fn(async () => {}),
  check: vi.fn(async () => {}),
}));
vi.mock("@privy-io/react-auth", () => ({
  usePrivy: () => ({ user: { linkedAccounts: privy.accounts }, unlinkPasskey: privy.unlink }),
  useLinkWithPasskey: () => ({ linkWithPasskey: privy.link }),
}));
vi.mock("@/features/auth/api/auth-api", () => ({
  useCheckFreshSignInMutation: () => [() => ({ unwrap: privy.check })],
}));

const passkey = {
  type: "passkey",
  credentialId: "cred-1",
  authenticatorName: "iCloud Keychain",
  createdWithBrowser: "Safari",
  createdWithOs: "Mac OS",
  firstVerifiedAt: new Date("2026-10-27T10:00:00Z"),
  latestVerifiedAt: new Date("2026-11-05T10:00:00Z"),
};
const email = { type: "email", address: "owner@example.com" };

const wrap = ({ children }: { children: ReactNode }) => (
  <ToastProvider>
    <TooltipProvider>{children}</TooltipProvider>
  </ToastProvider>
);
const REMOVE = { name: "Remove iCloud Keychain, Safari on macOS" };

const signal = vi.fn(async (_: { rpId: string; credentialId: string }) => {});
vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential: signal });
// jsdom has no ResizeObserver; the tooltip measures its trigger with one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("passkeys in Security", () => {
  it("removes a passkey only after the dialog, once the api says the session is fresh", async () => {
    privy.accounts = [email, passkey];
    render(<Passkeys />, { wrapper: wrap });
    fireEvent.click(screen.getByRole("button", REMOVE));
    const dialog = screen.getByRole("dialog", { name: "Remove this passkey?" });
    expect(privy.unlink).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(privy.unlink).toHaveBeenCalledWith("cred-1"));
    expect(privy.check).toHaveBeenCalledBefore(privy.unlink);
    await waitFor(() =>
      expect(signal).toHaveBeenCalledWith({ rpId: location.hostname, credentialId: "cred-1" }),
    );
  });

  it("leaves the passkey when the api can't say the session is fresh", async () => {
    privy.accounts = [email, passkey];
    privy.check.mockRejectedValueOnce({ status: 500 });
    render(<Passkeys />, { wrapper: wrap });
    fireEvent.click(screen.getByRole("button", REMOVE));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("The passkey was not removed. Try again.")).toBeTruthy();
    expect(privy.unlink).not.toHaveBeenCalled();
  });

  it("names where the passkey was made and when it was last used, on one line", () => {
    privy.accounts = [email, passkey];
    render(<Passkeys />, { wrapper: wrap });
    expect(screen.getByText("Safari on macOS, last used Nov 5")).toBeTruthy();
  });

  it("keeps the only way to sign in, and says why in a tooltip", async () => {
    privy.accounts = [passkey];
    render(<Passkeys />, { wrapper: wrap });
    await expectBlocked("It's your only way to sign in. Add another first.");
  });

  it("keeps the passkey that is two-step's, and says why in a tooltip", async () => {
    privy.accounts = [email, { ...passkey, enrolledInMfa: true }];
    render(<Passkeys />, { wrapper: wrap });
    await expectBlocked("Two-step uses this passkey. Remove it from two-step first.");
    expect(screen.getByText("Two-step")).toBeTruthy();
  });

  it("adds another passkey once the api says the session is fresh", async () => {
    privy.accounts = [email, passkey];
    render(<Passkeys />, { wrapper: wrap });
    fireEvent.click(screen.getByRole("button", { name: "Add a passkey" }));
    await waitFor(() => expect(privy.link).toHaveBeenCalledTimes(1));
    expect(privy.check).toHaveBeenCalledBefore(privy.link);
  });
});

async function expectBlocked(reason: string) {
  const remove = screen.getByRole("button", REMOVE);
  expect(remove.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(remove.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    reason,
  );
  fireEvent.click(remove);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.focus(remove);
  expect((await screen.findByRole("tooltip")).textContent).toBe(reason);
}
