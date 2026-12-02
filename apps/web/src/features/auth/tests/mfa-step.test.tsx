// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MfaProvider } from "@/features/auth/components/mfa-provider";
import { useMfaStep } from "@/features/auth/hooks/use-mfa-step";

const OPTIONS = { challenge: "c" };
const privy = vi.hoisted(() => ({
  ask: (_: { mfaMethods: string[] }) => {},
  init: vi.fn(async (_method: string) => ({ challenge: "c" }) as unknown),
  submit: vi.fn(async (_method: string, _answer: unknown) => {}),
  cancel: vi.fn(),
}));
vi.mock("@privy-io/react-auth", () => ({
  useMfa: () => ({ init: privy.init, submit: privy.submit, cancel: privy.cancel }),
  useRegisterMfaListener: (l: { onMfaRequired: typeof privy.ask }) => {
    privy.ask = l.onMfaRequired;
  },
  errorIndicatesMfaVerificationFailed: () => false,
  errorIndicatesMaxMfaRetries: () => false,
  errorIndicatesMfaTimeout: () => false,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function Form() {
  const mfa = useMfaStep();
  return (
    <div data-testid="form">
      <button type="button" onClick={() => void mfa.run(() => new Promise(() => {}))}>
        Sign
      </button>
      {/* The host's own way out, as a sheet's Back or a dialog's Close. */}
      <button type="button" onClick={mfa.cancel}>
        Back
      </button>
      {mfa.step}
    </div>
  );
}

describe("Privy's two-step ask in Forwend's own step", () => {
  it("shows in the form that started the action, which ends it with its own way out", () => {
    render(
      <MfaProvider>
        <Form />
      </MfaProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    act(() => privy.ask({ mfaMethods: ["totp"] }));
    expect(screen.getByTestId("form").contains(screen.getByLabelText("Authenticator code"))).toBe(
      true,
    );
    // No Cancel of its own beside the host's: one way out.
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(privy.cancel).toHaveBeenCalledTimes(1);
  });

  it("offers the other method as a button under the action when both are on", () => {
    render(
      <MfaProvider>
        <Form />
      </MfaProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    act(() => privy.ask({ mfaMethods: ["passkey", "totp"] }));
    const actions = screen.getAllByRole("button").map((b) => b.textContent);
    expect(actions.slice(-2)).toEqual(["Continue with passkey", "Use authenticator app instead"]);
    fireEvent.click(screen.getByRole("button", { name: "Use authenticator app instead" }));
    expect(screen.getByLabelText("Authenticator code", { selector: "input" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use passkey instead" })).toBeTruthy();
  });

  it("ends the ask when its form goes away, and shows the next one elsewhere", () => {
    const view = render(
      <MfaProvider>
        <Form />
      </MfaProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    act(() => privy.ask({ mfaMethods: ["totp"] }));
    view.rerender(<MfaProvider>{null}</MfaProvider>);
    expect(privy.cancel).toHaveBeenCalledTimes(1);
    act(() => privy.ask({ mfaMethods: ["totp"] }));
    expect(screen.getByLabelText("Authenticator code", { selector: "input" })).toBeTruthy();
  });

  it("marks a wrong code on the code boxes", async () => {
    privy.submit.mockRejectedValueOnce(new Error("MFA verification failed, retry."));
    render(
      <MfaProvider>
        <Form />
      </MfaProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    act(() => privy.ask({ mfaMethods: ["totp"] }));
    const input = screen.getByLabelText("Authenticator code");
    fireEvent.change(input, { target: { value: "123456" } });
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
  });

  it("confirms with the passkey in one tap", async () => {
    render(
      <MfaProvider>
        <Form />
      </MfaProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    act(() => privy.ask({ mfaMethods: ["passkey"] }));
    fireEvent.click(screen.getByRole("button", { name: "Continue with passkey" }));
    await waitFor(() => expect(privy.submit).toHaveBeenCalledWith("passkey", OPTIONS));
    expect(privy.init).toHaveBeenCalledWith("passkey");
  });
});
