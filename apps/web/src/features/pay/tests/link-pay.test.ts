import { afterEach, describe, expect, it, vi } from "vitest";
import { invoicesApi } from "@/features/invoices/api/invoices-api";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { linksApi } from "@/features/links/api/links-api";
import { checkLinkAmount, purchaseSearch, readPurchase } from "@/features/pay/lib/link-pay";
import { makeStore } from "@/store/store";

const key = "eeeeeeee-0000-4000-8000-000000000042:2500";

describe("purchase retry identity", () => {
  it("retains the original fixed or entered amount across a reload", () => {
    for (const amountUsd of [null, "25.00"]) {
      const purchase = { idempotencyKey: key, cents: "2500", amountUsd, offerVersion: "1" };
      const search = purchaseSearch("?campaign=summer", purchase);
      expect(readPurchase(search)).toEqual(purchase);
      expect(new URLSearchParams(search).get("campaign")).toBe("summer");
      expect(purchaseSearch(search, null)).toBe("campaign=summer");
    }
  });

  it("rejects malformed identities and mismatched amount displays", () => {
    for (const search of [
      "",
      "?purchase=invalid",
      `?purchase=${key}&amount=26`,
      `?purchase=${key}&amount=25.001`,
      `?purchase=${key.replace(":2500", ":0")}`,
      `?purchase=${key}&offer=0`,
      `?purchase=${key}&offer=9223372036854775808`,
    ]) {
      expect(readPurchase(search)).toBeNull();
    }
  });
});

describe("checkLinkAmount", () => {
  const open = { amountUsd: null, minUsd: "5.00", maxUsd: "50.00" };

  it("takes what the payer typed only within the link's limits", () => {
    expect(checkLinkAmount(open, "25.50")).toEqual({ cents: 2550n, error: "" });
    expect(checkLinkAmount(open, "5")).toEqual({ cents: 500n, error: "" });
    for (const typed of ["4.99", "50.01"]) expect(checkLinkAmount(open, typed).error).not.toBe("");
    const any = { amountUsd: null, minUsd: null, maxUsd: null };
    expect(checkLinkAmount(any, "1.00").error).toBe("");
    expect(checkLinkAmount(any, "0.99").error).not.toBe("");
  });

  it("refuses what is not an amount the API takes", () => {
    for (const typed of ["", "0", "abc", "1.234", "-5", null]) {
      expect(checkLinkAmount(open, typed)).toMatchObject({ cents: 0n });
      expect(checkLinkAmount(open, typed).error).not.toBe("");
    }
  });

  it("asks a fixed link's own amount, whatever was typed", () => {
    expect(checkLinkAmount({ amountUsd: "12.00", minUsd: null, maxUsd: null }, "999")).toEqual({
      cents: 1200n,
      error: "",
    });
  });
});

describe("payLink", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens the pay page from Pay's answer, without reading the invoice again", async () => {
    const payToken = "ab".repeat(32);
    const invoice: PublicInvoice = {
      documentKind: "invoice",
      invoiceId: `0x${"1".repeat(64)}`,
      optionId: `0x${"1".repeat(64)}`,
      optionLocked: false,
      pickedOptionId: null,
      optionCount: 1,
      confirming: false,
      closed: false,
      number: null,
      title: null,
      note: null,
      dueDate: null,
      reference: null,
      agreedValue: null,
      brand: null,
      issuer: null,
      senderName: null,
      returnUrl: null,
      chainId: 84532,
      livemode: false,
      token: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
      amount: "25000000",
      networkFee: "0",
      platformFee: "0",
      feesPaidBy: "owner",
      recipient: `0x${"4".repeat(40)}`,
      factory: `0x${"6".repeat(40)}`,
      receiveAddress: `0x${"2".repeat(40)}`,
      expiresAt: "2026-10-17T10:00:00Z",
      closesAt: "2026-10-17T10:00:00Z",
      settleDeadline: "2026-10-18T10:00:00Z",
      paymentStatus: "open",
      settlementStatus: "none",
      createdAt: "2026-10-10T10:00:00Z",
      paidAt: null,
      deposits: [],
      options: [],
      lines: [],
      nextCheckAt: null,
      updates: [],
      replacedBy: null,
      crossChain: null,
      crossChainOn: false,
    };
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => Response.json({ payToken, ...invoice }, { status: 201 }));
    const store = makeStore({ getAccessToken: async () => null });
    await store.dispatch(
      linksApi.endpoints.payLink.initiate({
        slug: "abcdefabcdef",
        amountUsd: null,
        expectedAmountUsd: "25.00",
        idempotencyKey: key,
      }),
    );
    const cached = invoicesApi.endpoints.getInvoice.select(payToken);
    await vi.waitFor(() =>
      expect(cached(store.getState() as Parameters<typeof cached>[0]).data).toEqual(invoice),
    );
    const read = store.dispatch(invoicesApi.endpoints.getInvoice.initiate(payToken));
    expect((await read).data).toEqual(invoice);
    read.unsubscribe();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
