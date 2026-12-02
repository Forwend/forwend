import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { Forwend } from "../src/index.js";
import { type NodeMiddleware, paid } from "../src/x402.js";

const PROFILE = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
const PAYMENT = "11111111-1111-4111-8111-111111111111";
const REQUIREMENTS = {
  scheme: "exact",
  network: "eip155:84532",
  amount: "10000",
  asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  payTo: "0x1111111111111111111111111111111111111111",
  maxTimeoutSeconds: 60,
  extra: { name: "USDC", version: "2" },
};

type Settle = { status: string; paymentResponse: string };

// api is a fake Forwend API: it answers the x402 routes and records each call as "METHOD /route".
// settle answers in turn, the last one again; settleAfter delays each settle answer, in milliseconds.
function api(
  answers: {
    pay?: { status: number; json: unknown };
    settle?: Settle | Error | Settle[];
    settleAfter?: number;
  } = {},
) {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const route = new URL(request.url).pathname.replace(`/v1/profiles/${PROFILE}/x402`, "");
    calls.push(`${request.method} ${route}`);
    if (request.method === "POST" && route === "/payments") bodies.push(await request.json());
    if (route === "/requirements")
      return Response.json({ x402Version: 2, accepts: [REQUIREMENTS] });
    if (route === "/payments") {
      const pay = answers.pay ?? { status: 201, json: { paymentId: PAYMENT, status: "verified" } };
      return Response.json(pay.json, { status: pay.status });
    }
    if (route.endsWith("/settle")) {
      if (answers.settleAfter) await new Promise((r) => setTimeout(r, answers.settleAfter));
      if (answers.settle instanceof Error) throw answers.settle;
      const turns = Array.isArray(answers.settle) ? answers.settle : [answers.settle];
      const turn = turns.length > 1 ? turns.shift() : turns[0];
      return Response.json(turn ?? { status: "settled", paymentResponse: "c2V0dGxlZA==" });
    }
    return new Response(null, { status: 204 });
  };
  const forwend = new Forwend({
    apiKey: `fw_test_${"a".repeat(36)}`,
    profileId: PROFILE,
    baseUrl: "https://api.example.com",
    fetch,
    maxRetries: 0,
  });
  return { forwend, calls, bodies };
}

const decode = (header: string | null) =>
  JSON.parse(Buffer.from(header ?? "", "base64").toString());
const signed = (url = "https://shop.example/weather") =>
  new Request(url, { headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" } });

describe("paid with a fetch handler", () => {
  it("answers an unpaid request 402 with the ways to pay, reading them once", async () => {
    const { forwend, calls } = api();
    const weather = paid("$0.01", () => Response.json({ sunny: true }), {
      forwend,
      description: "Today's weather",
    });
    for (const _ of [1, 2]) {
      const res = await weather(new Request("https://shop.example/weather?city=Kyiv"));
      expect(res.status).toBe(402);
      expect(decode(res.headers.get("PAYMENT-REQUIRED"))).toEqual({
        x402Version: 2,
        error: "Payment required",
        resource: { url: "https://shop.example/weather?city=Kyiv", description: "Today's weather" },
        accepts: [REQUIREMENTS],
      });
    }
    expect(calls).toEqual(["GET /requirements"]);
  });

  it("serves a verified payment and settles it after the handler answers", async () => {
    const { forwend, calls, bodies } = api();
    const res = await paid(
      "$0.01",
      () => Response.json({ sunny: true }, { headers: { "X-City": "Kyiv" } }),
      {
        forwend,
      },
    )(signed());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sunny: true });
    expect(res.headers.get("PAYMENT-RESPONSE")).toBe("c2V0dGxlZA==");
    expect(res.headers.get("X-City")).toBe("Kyiv");
    expect(calls).toEqual(["POST /payments", `POST /payments/${PAYMENT}/settle`]);
    expect(bodies).toEqual([
      {
        paymentSignature: "c2lnbmVk",
        price: "0.01",
        resource: { url: "https://shop.example/weather" },
      },
    ]);
  });

  it("charges nothing when the handler fails", async () => {
    const { forwend, calls } = api();
    const res = await paid("0.25", () => new Response("down", { status: 503 }), { forwend })(
      signed(),
    );
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("down");
    expect(calls).toEqual(["POST /payments", `POST /payments/${PAYMENT}/release`]);
  });

  it("drops the handler's answer when the payment doesn't settle", async () => {
    const { forwend } = api({ settle: { status: "failed", paymentResponse: "ZmFpbGVk" } });
    const res = await paid("$0.01", () => Response.json({ secret: true }), { forwend })(signed());
    expect(res.status).toBe(402);
    expect(res.headers.get("PAYMENT-RESPONSE")).toBe("ZmFpbGVk");
    expect(await res.json()).toEqual({});

    const down = api({ settle: new TypeError("fetch failed") });
    const lost = await paid("$0.01", () => Response.json({ secret: true }), {
      forwend: down.forwend,
    })(signed());
    expect(lost.status).toBe(502);
    expect(await lost.json()).toEqual({ error: "settlement_unavailable" });
  });

  it("tells the agent why its payment was refused, and never runs the handler", async () => {
    const { forwend, calls } = api({
      pay: {
        status: 422,
        json: {
          error: { code: "payment_invalid", message: "invalid_exact_evm_payload_signature" },
        },
      },
    });
    let ran = false;
    const res = await paid(
      "$0.01",
      () => {
        ran = true;
        return new Response("paid");
      },
      { forwend },
    )(signed());
    expect(res.status).toBe(402);
    expect(decode(res.headers.get("PAYMENT-REQUIRED")).error).toBe(
      "invalid_exact_evm_payload_signature",
    );
    expect(ran).toBe(false);
    expect(calls).toEqual(["POST /payments", "GET /requirements"]);
  });

  it("keeps a paid answer out of shared caches", async () => {
    const { forwend } = api();
    const cached = () =>
      Response.json(
        {},
        {
          headers: {
            "Cache-Control": "public, s-maxage=600, max-age=60",
            "CDN-Cache-Control": "max-age=60",
            "Vercel-CDN-Cache-Control": "max-age=60",
            "Surrogate-Control": "max-age=60",
            "X-Accel-Expires": "60",
            "Edge-Control": "cache-maxage=60s",
          },
        },
      );
    const res = await paid("$0.01", cached, { forwend })(signed());
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=60");
    for (const name of [
      "CDN-Cache-Control",
      "Vercel-CDN-Cache-Control",
      "Surrogate-Control",
      "X-Accel-Expires",
      "Edge-Control",
    ]) {
      expect(res.headers.get(name)).toBeNull();
    }
    const plain = await paid("$0.01", () => Response.json({}), { forwend })(signed());
    expect(plain.headers.get("Cache-Control")).toBe("private");
  });

  it("passes a route's context through, as Next.js gives its params", async () => {
    const { forwend } = api();
    const route = paid(
      "$0.01",
      async (_request: Request, context: { params: Promise<{ city: string }> }) =>
        Response.json({ city: (await context.params).city }),
      { forwend },
    );
    const res = await route(signed(), { params: Promise.resolve({ city: "Kyiv" }) });
    expect(await res.json()).toEqual({ city: "Kyiv" });
  });

  it("asks again about a settling payment before telling the agent no", async () => {
    const { forwend, calls } = api({
      settle: [
        { status: "settling", paymentResponse: "cGVuZGluZw==" },
        { status: "settled", paymentResponse: "c2V0dGxlZA==" },
      ],
    });
    const res = await paid("$0.01", () => Response.json({ sunny: true }), { forwend })(signed());
    expect(res.status).toBe(200);
    expect(res.headers.get("PAYMENT-RESPONSE")).toBe("c2V0dGxlZA==");
    expect(calls.filter((call) => call.endsWith("/settle"))).toHaveLength(2);
  });

  it("names a URL the API takes, however long or broken the agent's", async () => {
    const { forwend, bodies } = api();
    const long = `https://shop.example/weather?q=${"x".repeat(3000)}`;
    await paid("$0.01", () => Response.json({}), { forwend })(signed(long));
    expect(bodies).toEqual([
      expect.objectContaining({ resource: { url: "https://shop.example/weather" } }),
    ]);
  });

  it("refuses a price outside $0.001 to $100 when the route is made", () => {
    for (const price of ["0.0000001", "$0.0009", "$100.01", "$", "1e2", "1000", "€1"]) {
      expect(() => paid(price, () => new Response())).toThrow(TypeError);
    }
    expect(() => paid("$0.001", () => new Response())).not.toThrow();
    expect(() => paid("$100", () => new Response())).not.toThrow();
    expect(() => paid("$1", { description: "x".repeat(501) })).toThrow(TypeError);
    expect(() => paid("$1", () => new Response(), { mimeType: "x".repeat(101) })).toThrow(
      TypeError,
    );
  });
});

describe("paid as Node middleware", () => {
  const servers: Array<{ close(): void }> = [];
  afterEach(() => {
    for (const server of servers.splice(0)) server.close();
  });

  async function serve(
    middleware: NodeMiddleware,
    handler: (req: IncomingMessage, res: ServerResponse) => void,
  ): Promise<string> {
    const server = createServer((req, res) => {
      res.setHeader("X-Mode", "none");
      middleware(req, res, (error) => {
        if (error) {
          res.statusCode = 500;
          res.end();
          return;
        }
        handler(req, res);
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/weather`;
  }

  const sunny = (_: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-City", "Kyiv");
    res.write('{"sunny":');
    res.end("true}");
  };

  it("holds the handler's answer until the payment settles, then sends it", async () => {
    const { forwend, calls } = api();
    const url = await serve(paid("$0.01", { forwend }), sunny);
    const unpaid = await fetch(url);
    expect(unpaid.status).toBe(402);
    expect(decode(unpaid.headers.get("PAYMENT-REQUIRED")).resource.url).toBe(url);
    const res = await fetch(url, { headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sunny: true });
    expect(res.headers.get("PAYMENT-RESPONSE")).toBe("c2V0dGxlZA==");
    expect(calls).toEqual([
      "GET /requirements",
      "POST /payments",
      `POST /payments/${PAYMENT}/settle`,
    ]);
  });

  it("sends 402 and none of the handler's headers when the payment doesn't settle", async () => {
    const { forwend } = api({ settle: { status: "settling", paymentResponse: "cGVuZGluZw==" } });
    const url = await serve(paid("$0.01", { forwend }), sunny);
    const res = await fetch(url, { headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" } });
    expect(res.status).toBe(402);
    expect(res.headers.get("PAYMENT-RESPONSE")).toBe("cGVuZGluZw==");
    expect(res.headers.get("X-City")).toBeNull();
    expect(await res.json()).toEqual({});
  });

  it("keeps a paid answer out of shared caches, however the handler sets its headers", async () => {
    const { forwend } = api();
    const heads: Array<(res: ServerResponse) => void> = [
      (res) =>
        res.writeHead(200, {
          "cache-control": "public, max-age=60",
          "cdn-cache-control": "max-age=60",
        }),
      (res) =>
        res.writeHead(200, [
          "Cache-Control",
          "public, max-age=60",
          "Surrogate-Control",
          "max-age=60",
        ]),
      (res) => {
        res.setHeader("Cache-Control", "public, max-age=60");
        res.setHeader("Cloudflare-CDN-Cache-Control", "max-age=60");
      },
    ];
    for (const head of heads) {
      const url = await serve(paid("$0.01", { forwend }), (_, res) => {
        head(res);
        res.end("{}");
      });
      const res = await fetch(url, { headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" } });
      expect(res.headers.get("Cache-Control")).toBe("private, max-age=60");
      for (const name of [
        "CDN-Cache-Control",
        "Surrogate-Control",
        "Cloudflare-CDN-Cache-Control",
      ]) {
        expect(res.headers.get(name)).toBeNull();
      }
    }
  });

  it("sends nothing the handler sends after end, nor its headers, when the payment doesn't settle", async () => {
    const { forwend } = api({
      settle: { status: "failed", paymentResponse: "ZmFpbGVk" },
      settleAfter: 50,
    });
    let callbacks = 0;
    const url = await serve(paid("$0.01", { forwend }), (_, res) => {
      res.setHeader("X-Mode", "secret-answer");
      res.write("first", () => callbacks++);
      res.end();
      setTimeout(() => res.end("PAID CONTENT"), 10);
    });
    const res = await fetch(url, { headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" } });
    expect(res.status).toBe(402);
    expect(await res.text()).toBe("{}");
    expect(res.headers.get("X-Mode")).toBe("none");
    expect(callbacks).toBe(1);
  });

  it("releases the payment when the agent leaves before the handler ends", async () => {
    const { forwend, calls } = api();
    const url = await serve(paid("$0.01", { forwend }), () => undefined);
    const leave = new AbortController();
    const request = fetch(url, {
      headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" },
      signal: leave.signal,
    });
    await new Promise((r) => setTimeout(r, 50));
    leave.abort();
    await request.catch(() => undefined);
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toEqual(["POST /payments", `POST /payments/${PAYMENT}/release`]);
  });

  it("releases the payment and passes on a failed answer", async () => {
    const { forwend, calls } = api();
    const url = await serve(paid("$0.01", { forwend }), (_, res) => {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("no such city");
    });
    const res = await fetch(url, { headers: { "PAYMENT-SIGNATURE": "c2lnbmVk" } });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("no such city");
    expect(calls).toEqual(["POST /payments", `POST /payments/${PAYMENT}/release`]);
  });
});
