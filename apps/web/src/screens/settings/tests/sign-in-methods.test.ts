import type { LinkedAccountWithMetadata } from "@privy-io/react-auth";
import { describe, expect, it } from "vitest";
import { signInMethods } from "@/screens/settings/lib/sign-in-methods";

const email = (address: string) =>
  ({ type: "email", address }) as unknown as LinkedAccountWithMetadata;
const google = (address: string) =>
  ({ type: "google_oauth", email: address }) as unknown as LinkedAccountWithMetadata;

describe("sign-in methods", () => {
  it("shows one row when Google signs in with the same address as email", () => {
    expect(signInMethods([email("owner@example.com"), google("Owner@Example.com")])).toEqual([
      { key: "owner@example.com", name: "Email and Google", detail: "owner@example.com" },
    ]);
  });

  it("shows a row each when the addresses differ", () => {
    expect(
      signInMethods([email("owner@example.com"), google("owner@gmail.com")]).map((m) => [
        m.name,
        m.detail,
      ]),
    ).toEqual([
      ["Email", "owner@example.com"],
      ["Google", "owner@gmail.com"],
    ]);
  });
});
