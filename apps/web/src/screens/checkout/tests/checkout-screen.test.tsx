// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, expect, it, vi } from "vitest";
import { CheckoutScreen } from "@/screens/checkout/checkout-screen";
import { makeStore } from "@/store/store";

const PROFILE_ID = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
const OWNER = ["invoices.write", "stores.read", "billing.read", "billing.write"];
const session = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("@/features/profiles/hooks/use-app-session", () => ({
  useAppSession: () => ({
    profile: {
      profileId: PROFILE_ID,
      kind: "merchant",
      livemode: true,
      permissions: session.permissions,
    },
  }),
}));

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

function renderWithoutBillingDetails(permissions: string[]) {
  session.permissions = permissions;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/billing-details"))
        return Response.json(
          { error: { code: "billing_details_not_found", message: "no billing details" } },
          { status: 404 },
        );
      if (path.endsWith("/stores")) return Response.json({ stores: [STORE] });
      return Response.json({ items: [], nextCursor: null });
    }),
  );
  render(
    <Provider store={makeStore({ getAccessToken: async () => "token" })}>
      <CheckoutScreen />
    </Provider>,
  );
}

it("asks for billing details before the first sale, and comes back to checkout after", async () => {
  renderWithoutBillingDetails(OWNER);
  await screen.findByText("Add your billing details first");
  expect(screen.getByRole("link", { name: "Add billing details" }).getAttribute("href")).toBe(
    "/app/billing-details?then=checkout",
  );
  expect(screen.queryByRole("button", { name: "Show QR code" })).toBeNull();
});

it("tells a member who can't save billing details whom to ask, with no button they can't use", async () => {
  renderWithoutBillingDetails(OWNER.filter((p) => p !== "billing.write"));
  await screen.findByText(/Ask the owner or an Admin to add them\.$/);
  expect(screen.queryByRole("link", { name: "Add billing details" })).toBeNull();
});
