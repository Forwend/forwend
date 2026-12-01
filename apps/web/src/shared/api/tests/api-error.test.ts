import { expect, it } from "vitest";
import { failureText, namedField } from "@/shared/api/api-error";

const refused = (message: string) => ({
  status: 422,
  data: { error: { code: "invalid_value", message } },
});

it("names the field a 422 message names, and only a known one", () => {
  const fields = ["client.email", "payments"] as const;
  expect(
    namedField(refused("invalid job request: client.email must be an email address"), fields),
  ).toBe("client.email");
  expect(
    namedField(refused("invalid job request: payments need dueDays from 0 to 90"), fields),
  ).toBe("payments");
  expect(
    namedField(refused("invalid job request: a profile has at most 1000 jobs"), fields),
  ).toBeNull();
  expect(namedField({ status: "FETCH_ERROR", error: "offline" }, fields)).toBeNull();
});

const answered = (status: number, code: string) => ({
  status,
  data: { error: { code, message: "the api's own words" } },
});

it("says what the api names as the problem, and the page's own words otherwise", () => {
  const fallback = "We could not start the checkout. Try again.";
  expect(failureText(answered(409, "billing_details_required"), fallback)).toBe(
    "This profile needs billing details first. Add them in Settings, or ask the owner.",
  );
  expect(failureText(answered(429, "rate_limited"), fallback)).toBe(
    "Too many tries. Wait a minute, then try again.",
  );
  expect(failureText(answered(500, "internal"), fallback)).toBe(fallback);
  expect(failureText(answered(409, "constructor"), fallback)).toBe(fallback);
  expect(failureText({ status: "FETCH_ERROR", error: "offline" }, fallback)).toBe(fallback);
});
