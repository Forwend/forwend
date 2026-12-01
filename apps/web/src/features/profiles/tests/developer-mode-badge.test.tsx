// @vitest-environment jsdom
import { TooltipProvider } from "@forwend/ui-web";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DeveloperModeBadge } from "@/features/profiles/components/developer-mode-badge";
import { PERMISSIONS } from "@/features/profiles/constants/profile";

const session = vi.hoisted(() => ({ profile: { livemode: false, permissions: [] as string[] } }));
vi.mock("@/features/profiles/hooks/use-app-session", () => ({ useAppSession: () => session }));

afterEach(cleanup);

function show(livemode: boolean, permissions: string[]) {
  session.profile = { livemode, permissions };
  render(
    <TooltipProvider>
      <DeveloperModeBadge />
    </TooltipProvider>,
  );
}

it("an owner in Developer mode sees Test mode, linked to the setting", () => {
  show(false, [PERMISSIONS.tokensWrite]);
  expect(screen.getByRole("link", { name: "Test mode" }).getAttribute("href")).toBe(
    "/app/developer-mode",
  );
});

it("a member who can't change the mode sees Test mode without a link", () => {
  show(false, []);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("button", { name: "Test mode" }).tagName).toBe("BUTTON");
});

it("a live profile shows no badge", () => {
  show(true, [PERMISSIONS.tokensWrite]);
  expect(screen.queryByText("Test mode")).toBeNull();
});
