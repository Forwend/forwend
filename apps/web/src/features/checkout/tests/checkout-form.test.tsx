// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/features/checkout/components/checkout-form";
import { typeKey } from "@/features/checkout/lib/checkout";
import { makeStore } from "@/store/store";

// A live profile: the Developer mode badge, which reads the app session, draws nothing.
vi.mock("@/features/profiles/hooks/use-app-session", () => ({
  useAppSession: () => ({ profile: { livemode: true, permissions: [] } }),
}));

const PROFILE = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
const STORE = {
  storeId: "66666666-6666-4666-8666-666666666666",
  name: "Counter",
  defaultExpiresIn: 3600,
  allowedOrigins: [],
  brandColor: null,
  logoAt: null,
  tokensOff: [],
  updatedAt: "2026-09-02T00:00:00Z",
};

afterEach(cleanup);

async function start(requests: unknown[], count: number) {
  const button = screen.getByRole("button", { name: "Show QR code" });
  fireEvent.click(button);
  await waitFor(() => expect(requests).toHaveLength(count));
  await waitFor(() => expect(button.getAttribute("aria-busy")).toBeNull());
}

function renderForm() {
  const requests: { key: string | null; body: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      requests.push({ key: request.headers.get("Idempotency-Key"), body: await request.text() });
      throw new TypeError("Failed to fetch");
    }),
  );
  render(
    <Provider store={makeStore({ getAccessToken: async () => "token" })}>
      <CheckoutForm profileId={PROFILE} stores={[STORE]} onStarted={vi.fn()} />
    </Provider>,
  );
  return requests;
}

describe("checkout form", () => {
  it("sends nothing without a valid amount", async () => {
    const requests = renderForm();
    fireEvent.change(screen.getByLabelText("Amount to charge"), { target: { value: "12.505" } });
    fireEvent.click(screen.getByRole("button", { name: "Show QR code" }));
    expect(screen.getByLabelText("Amount to charge").getAttribute("aria-invalid")).toBe("true");
    expect(requests).toHaveLength(0);
  });

  it("retries a sale with the same key and starts an edited sale with a new one", async () => {
    const requests = renderForm();
    fireEvent.change(screen.getByLabelText("Amount to charge"), { target: { value: "24.50" } });
    fireEvent.change(screen.getByLabelText(/^Order reference/), { target: { value: "table-12" } });
    await start(requests, 1);
    await start(requests, 2);
    fireEvent.change(screen.getByLabelText("Amount to charge"), { target: { value: "30" } });
    await start(requests, 3);

    expect(JSON.parse(requests[0]?.body ?? "")).toEqual({
      storeId: STORE.storeId,
      amountUsd: "24.50",
      reference: "table-12",
    });
    expect(requests[1]?.key).toBe(requests[0]?.key);
    expect(requests[2]?.key).not.toBe(requests[0]?.key);
  });
});

it("says what the API refused instead of a bare failure", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json(
        { error: { code: "billing_details_required", message: "billing details required" } },
        { status: 409 },
      ),
    ),
  );
  render(
    <Provider store={makeStore({ getAccessToken: async () => "token" })}>
      <CheckoutForm profileId={PROFILE} stores={[STORE]} onStarted={vi.fn()} />
    </Provider>,
  );
  fireEvent.change(screen.getByLabelText("Amount to charge"), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Show QR code" }));
  await screen.findByText(
    "This profile needs billing details first. Add them in Settings, or ask the owner.",
  );
});

describe("checkout keypad", () => {
  it("types only an amount the API takes: one point, two decimals, twelve whole digits", () => {
    const typed = (keys: string) => [...keys].reduce(typeKey, "");
    expect(typed("12.505")).toBe("12.50");
    expect(typed(".5")).toBe("0.5");
    expect(typed("007")).toBe("7");
    expect(typed("1..2")).toBe("1.2");
    expect(typed("1234567890123")).toBe("123456789012");
  });
});
