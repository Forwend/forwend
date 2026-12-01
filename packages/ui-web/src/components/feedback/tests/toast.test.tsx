import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { TONES } from "../../../lib/tone";
import { ToastProvider, useToast } from "../toast";

afterEach(cleanup);

function SaveButton({ title }: { title: string }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast({ tone: TONES.success, title })}>
      {title}
    </button>
  );
}

it("shows a repeated toast once, so quick saves never stack", () => {
  render(
    <ToastProvider>
      <SaveButton title="Changes saved" />
      <SaveButton title="Logo saved" />
    </ToastProvider>,
  );
  act(() => fireEvent.click(screen.getByRole("button", { name: "Changes saved" })));
  act(() => fireEvent.click(screen.getByRole("button", { name: "Logo saved" })));
  act(() => fireEvent.click(screen.getByRole("button", { name: "Changes saved" })));

  const shown = within(screen.getByRole("region", { name: "Notifications" })).getAllByRole(
    "listitem",
  );
  expect(shown.map((toast) => toast.textContent)).toEqual(["Logo saved", "Changes saved"]);
});
