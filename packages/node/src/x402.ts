import { randomUUID } from "node:crypto";
import type { IncomingMessage, OutgoingHttpHeader, ServerResponse } from "node:http";
import { Forwend } from "./client.js";
import { ForwendError } from "./errors.js";
import type { X402Requirements } from "./types.js";

export interface PaidOptions {
  /** What the agent pays for, shown to it in the 402 answer. */
  description?: string;
  /** The answer's media type, such as application/json. */
  mimeType?: string;
  /** The client to use; by default one from FORWEND_API_KEY, FORWEND_PROFILE_ID and FORWEND_BASE_URL. */
  forwend?: Forwend;
  /** Maximum response bytes buffered in Node middleware while waiting to settle; 10 MiB by default. */
  maxBufferBytes?: number;
}

/** A fetch-style handler: Next.js route handlers with their context, Hono (c.req.raw), Bun, Deno. */
export type FetchHandler<A extends unknown[] = []> = (
  request: Request,
  ...args: A
) => Response | Promise<Response>;

/** Express or any Node http middleware. */
export type NodeMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) => void;

/** The API Forwend answers when FORWEND_BASE_URL is not set. */
export const DEFAULT_BASE_URL = "https://forwend.com/api";

// requirements are read again after this long: the profile's networks change rarely.
const CACHE_MS = 5 * 60_000;
// The API's price range and its longest resource URL.
const PRICE = /^\$?(\d{1,3}(?:\.\d{1,6})?)$/;
const MIN_PRICE = 0.001;
const MAX_PRICE = 100;
const MAX_URL = 2048;
// A settling payment may still move: it is asked about again this many times, this far apart, before the agent
// is told it didn't settle.
const SETTLING_ASKS = 2;
const SETTLING_WAIT_MS = 1000;
const DEFAULT_MAX_BUFFER_BYTES = 10 * 1024 * 1024;

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * Charges an AI agent price per request with x402, paid to the profile wallet. Without a handler it is Node
 * middleware: app.get("/weather", paid("$0.01"), handler). With one it wraps a fetch-style handler:
 * export const GET = paid("$0.01", handler). The handler runs only for a verified payment, and the payment settles
 * only when it answers below 400.
 */
export function paid(price: string, options?: PaidOptions): NodeMiddleware;
export function paid<A extends unknown[]>(
  price: string,
  handler: FetchHandler<A>,
  options?: PaidOptions,
): FetchHandler<A>;
export function paid(
  price: string,
  handlerOrOptions?: FetchHandler<unknown[]> | PaidOptions,
  maybeOptions?: PaidOptions,
): NodeMiddleware | FetchHandler<unknown[]> {
  const usd = PRICE.exec(price)?.[1];
  if (!usd || Number(usd) < MIN_PRICE || Number(usd) > MAX_PRICE) {
    throw new TypeError(
      `price must be a USD amount from $0.001 to $100, got ${JSON.stringify(price)}`,
    );
  }
  const options = (typeof handlerOrOptions === "function" ? maybeOptions : handlerOrOptions) ?? {};
  if ([...(options.description ?? "")].length > 500 || (options.mimeType?.length ?? 0) > 100) {
    throw new TypeError("description is at most 500 characters, and mimeType at most 100");
  }
  if (
    options.maxBufferBytes !== undefined &&
    (!Number.isFinite(options.maxBufferBytes) || options.maxBufferBytes < 0)
  ) {
    throw new TypeError("maxBufferBytes must be a non-negative finite number");
  }
  if (typeof handlerOrOptions === "function") {
    return fetchHandler(new Gate(usd, options), handlerOrOptions);
  }
  return nodeMiddleware(new Gate(usd, options));
}

class Gate {
  readonly #price: string;
  readonly #options: PaidOptions;
  readonly maxBufferBytes: number;
  #client: Forwend | undefined;
  #accepts: { list: X402Requirements[]; until: number } | undefined;
  #loading: Promise<X402Requirements[]> | undefined;

  constructor(price: string, options: PaidOptions) {
    this.#price = price;
    this.#options = options;
    this.maxBufferBytes = options.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES;
  }

  // Read on the first request, so importing the module never needs the environment.
  get #forwend(): Forwend {
    this.#client ??=
      this.#options.forwend ??
      new Forwend({
        apiKey: env("FORWEND_API_KEY"),
        profileId: env("FORWEND_PROFILE_ID"),
        baseUrl: process.env.FORWEND_BASE_URL || DEFAULT_BASE_URL,
      });
    return this.#client;
  }

  /** The 402 answer naming the ways to pay; 502 while Forwend can't name them. */
  async required(url: string, error: string): Promise<Answer> {
    let accepts: X402Requirements[];
    if (this.#accepts && this.#accepts.until >= Date.now()) {
      accepts = this.#accepts.list;
    } else {
      // Validate client configuration outside try/catch so missing env vars throw instead of turning into 502.
      const client = this.#forwend;
      try {
        accepts = await this.#loadAccepts(client);
      } catch (failure) {
        return unavailable(failure, "facilitator_unavailable");
      }
    }
    const required = {
      x402Version: 2,
      error,
      resource: this.#resource(url),
      accepts,
    };
    return answer(402, { error }, { "PAYMENT-REQUIRED": base64(required) });
  }

  #loadAccepts(client: Forwend): Promise<X402Requirements[]> {
    this.#loading ??= client.x402
      .requirements(this.#price)
      .then(({ accepts }) => {
        this.#accepts = { list: accepts, until: Date.now() + CACHE_MS };
        return accepts;
      })
      .finally(() => {
        this.#loading = undefined;
      });
    return this.#loading;
  }

  /** The payment's id once Forwend verified and reserved it, else the answer to send the agent. */
  async verify(
    signature: string,
    url: string,
  ): Promise<{ paymentId: string } | { answer: Answer }> {
    const client = this.#forwend;
    try {
      const payment = await client.x402.pay(
        { paymentSignature: signature, price: this.#price, resource: this.#resource(url) },
        { idempotencyKey: randomUUID() },
      );
      return { paymentId: payment.paymentId };
    } catch (error) {
      if (error instanceof ForwendError && error.code === "payment_invalid") {
        return { answer: await this.required(url, error.message) };
      }
      if (error instanceof ForwendError && error.code === "payment_used") {
        return { answer: await this.required(url, "payment_used") };
      }
      return { answer: unavailable(error, "facilitator_unavailable") };
    }
  }

  /** The PAYMENT-RESPONSE header once the payment settled, else the answer to send in place of the handler's. */
  async settle(paymentId: string): Promise<{ header: string } | { answer: Answer }> {
    const client = this.#forwend;
    try {
      let payment = await client.x402.settle(paymentId);
      for (let ask = 0; ask < SETTLING_ASKS && payment.status === "settling"; ask++) {
        await new Promise((resolve) => setTimeout(resolve, SETTLING_WAIT_MS));
        payment = await client.x402.settle(paymentId);
      }
      if (payment.status === "settled") return { header: payment.paymentResponse };
      return { answer: answer(402, {}, { "PAYMENT-RESPONSE": payment.paymentResponse }) };
    } catch {
      return { answer: answer(502, { error: "settlement_unavailable" }) };
    }
  }

  /** Frees the payment after the handler failed; a failed release only leaves the agent to sign again. */
  async release(paymentId: string): Promise<void> {
    await this.#forwend.x402.release(paymentId).catch(() => undefined);
  }

  #resource(url: string) {
    return {
      url: resourceURL(url),
      description: this.#options.description,
      mimeType: this.#options.mimeType,
    };
  }
}

function fetchHandler(gate: Gate, handler: FetchHandler<unknown[]>): FetchHandler<unknown[]> {
  return async (request, ...args) => {
    const signature = request.headers.get("payment-signature");
    if (!signature) return toResponse(await gate.required(request.url, "Payment required"));
    const verified = await gate.verify(signature, request.url);
    if ("answer" in verified) return toResponse(verified.answer);
    if (request.signal?.aborted) {
      await gate.release(verified.paymentId);
      return new Response(null, { status: 499 });
    }
    let response: Response;
    try {
      response = await handler(request, ...args);
    } catch (error) {
      await gate.release(verified.paymentId);
      throw error;
    }
    if (response.status >= 400 || request.signal?.aborted) {
      await gate.release(verified.paymentId);
      return response;
    }
    const settled = await gate.settle(verified.paymentId);
    if ("answer" in settled) {
      await response.body?.cancel();
      return toResponse(settled.answer);
    }
    const headers = new Headers(response.headers);
    headers.set("PAYMENT-RESPONSE", settled.header);
    headers.set("Cache-Control", privately(headers.get("Cache-Control")));
    for (const name of [...headers.keys()]) if (CDN_CACHE.test(name)) headers.delete(name);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}

type Call = ["writeHead" | "write" | "end", unknown[]];

function nodeMiddleware(gate: Gate): NodeMiddleware {
  return (req, res, next) => {
    const url = requestURL(req);
    const signature = req.headers["payment-signature"];
    void (async () => {
      if (typeof signature !== "string" || !signature)
        return send(res, await gate.required(url, "Payment required"));
      const verified = await gate.verify(signature, url);
      if ("answer" in verified) return send(res, verified.answer);
      // Release immediately if the client disconnected while verify() was in flight.
      if (res.destroyed || res.closed || req.destroyed) {
        await gate.release(verified.paymentId);
        return;
      }
      hold(res, gate, verified.paymentId, next);
      next();
    })().catch(next);
  };
}

// hold keeps the handler's answer in memory until the payment settles, so an unpaid answer never reaches the agent.
// Calls after end are dropped, as the agent gets one answer.
function hold(res: ServerResponse, gate: Gate, paymentId: string, next: (error?: unknown) => void) {
  const calls: Call[] = [];
  const original = {
    writeHead: res.writeHead,
    write: res.write,
    end: res.end,
    flushHeaders: res.flushHeaders,
  };
  const before = new Map(res.getHeaderNames().map((name) => [name, res.getHeader(name)]));
  const maxBytes = gate.maxBufferBytes;
  let bufferedBytes = 0;
  let ended = false;
  let overflowed = false;
  let okStarted = false;
  let headStatus: number | null = null;

  const restoreHeaders = () => {
    for (const name of res.getHeaderNames()) res.removeHeader(name);
    for (const [name, value] of before) if (value !== undefined) res.setHeader(name, value);
  };

  const absorb = {
    writeHead: (() => res) as typeof res.writeHead,
    write: ((...a: unknown[]) => {
      runCallbacks(a);
      return false;
    }) as typeof res.write,
    end: ((...a: unknown[]) => {
      runCallbacks(a);
      return res;
    }) as typeof res.end,
    flushHeaders: () => undefined,
  };

  const failOverflow = (args: unknown[]) => {
    overflowed = true;
    ended = true;
    const dropped = calls.splice(0);
    // Release the payment and send the 500 response before running user write callbacks so a throwing callback cannot leak the hold or hang the response.
    void (async () => {
      try {
        await gate.release(paymentId);
        if (res.destroyed) return;
        Object.assign(res, original);
        restoreHeaders();
        send(res, answer(500, { error: "response_too_large" }));
        // Keep absorbing stray writes from handlers that don't stop after write() returns false.
        Object.assign(res, absorb);
      } finally {
        for (const [, callArgs] of dropped) runCallbacks(callArgs);
        runCallbacks(args);
      }
    })().catch(next);
  };

  const buffer = (name: "write" | "end", args: unknown[]): boolean => {
    if (ended) {
      if (overflowed) runCallbacks(args);
      return false;
    }
    const nextBytes = bufferedBytes + chunkBytes(args);
    if (nextBytes > maxBytes) {
      failOverflow(args);
      return false;
    }
    bufferedBytes = nextBytes;
    if (name === "write" && (headStatus ?? res.statusCode) < 400) okStarted = true;
    calls.push([name, args]);
    return true;
  };

  res.writeHead = ((...args: unknown[]) => {
    if (!ended) {
      const code = Number(args[0]);
      headStatus = code;
      if (code < 400) okStarted = true;
      calls.push(["writeHead", args]);
    }
    return res;
  }) as typeof res.writeHead;
  res.write = ((...args: unknown[]) => buffer("write", args)) as typeof res.write;
  res.flushHeaders = () => undefined;
  res.end = ((...args: unknown[]) => {
    if (buffer("end", args)) {
      ended = true;
      void decide().catch(next);
    }
    return res;
  }) as typeof res.end;
  // An agent that leaves, or a handler that never ends, settles nothing.
  res.once("close", () => {
    for (const [, args] of calls.splice(0)) runCallbacks(args);
    if (!ended) {
      ended = true;
      void gate.release(paymentId);
    }
  });

  const replay = (queued: Call[] = calls.splice(0)) => {
    Object.assign(res, original);
    if (res.destroyed) return;
    for (const [name, args] of queued) (res[name] as (...a: unknown[]) => unknown).apply(res, args);
  };
  const decide = async () => {
    let lastHead: Call | undefined;
    for (const c of calls) if (c[0] === "writeHead") lastHead = c;
    const status =
      res.statusCode >= 400 ? res.statusCode : lastHead ? Number(lastHead[1][0]) : res.statusCode;
    if (res.destroyed || res.closed) {
      await gate.release(paymentId);
      for (const [, args] of calls.splice(0)) runCallbacks(args);
      return;
    }
    if (status >= 400) {
      await gate.release(paymentId);
      if (okStarted) {
        // Drop pre-error < 400 writeHead/write calls so paid response chunks never leak into an error response.
        const all = calls.splice(0);
        const kept: Call[] = [];
        for (const call of all) {
          if (call[0] === "end" || (call[0] === "writeHead" && Number(call[1][0]) >= 400)) {
            kept.push(call);
          } else {
            runCallbacks(call[1]);
          }
        }
        res.statusCode = status;
        return replay(kept);
      }
      return replay();
    }
    const settled = await gate.settle(paymentId);
    if ("header" in settled) {
      if (res.destroyed) return replay();
      res.setHeader("PAYMENT-RESPONSE", settled.header);
      res.setHeader("Cache-Control", privately(headerText(res.getHeader("Cache-Control"))));
      for (const name of res.getHeaderNames()) if (CDN_CACHE.test(name)) res.removeHeader(name);
      if (lastHead) lastHead[1] = lastHead[1].map(privateHeadArgument);
      return replay();
    }
    Object.assign(res, original);
    const dropped = calls.splice(0);
    if (!res.destroyed) {
      restoreHeaders();
      send(res, settled.answer);
    }
    // The dropped calls' callbacks still run, as they would once their data was written.
    for (const [, args] of dropped) runCallbacks(args);
  };
}

function chunkBytes(args: unknown[]): number {
  const chunk = args[0];
  if (typeof chunk === "string") {
    const encoding = typeof args[1] === "string" && Buffer.isEncoding(args[1]) ? args[1] : "utf8";
    return Buffer.byteLength(chunk, encoding);
  }
  if (ArrayBuffer.isView(chunk)) return chunk.byteLength;
  return 0;
}

function runCallbacks(args: unknown[]): void {
  for (const arg of args) {
    if (typeof arg !== "function") continue;
    try {
      arg();
    } catch {
      // Isolate throwing user write callbacks so remaining callbacks still drain without hitting next() after headersSent.
    }
  }
}

// privately keeps a paid answer out of shared caches, so a CDN never serves it to an agent that didn't pay.
function privately(cacheControl: string | null): string {
  const kept = (cacheControl ?? "")
    .split(",")
    .map((directive) => directive.trim())
    .filter((d) => d && !/^(public|private|s-maxage=.*)$/i.test(d));
  return ["private", ...kept].join(", ");
}

// CDN_CACHE names the headers a shared cache reads in place of Cache-Control, which a paid answer drops: RFC 9213's
// and its vendors' own, Surrogate-Control, nginx's X-Accel-Expires and Akamai's Edge-Control.
const CDN_CACHE =
  /^(?:[a-z0-9-]+-)?cdn-cache-control$|^(?:surrogate-control|x-accel-expires|edge-control)$/i;

// privateHeadArgument rewrites the headers the handler passed to writeHead, which outrank setHeader's: as an object
// or as a flat [name, value, ...] array.
function privateHeadArgument(arg: unknown): unknown {
  const rewrite = (name: string, val: OutgoingHttpHeader | undefined) =>
    name.toLowerCase() === "cache-control" ? privately(headerText(val)) : val;
  if (Array.isArray(arg)) {
    const out: unknown[] = [];
    for (let i = 0; i + 1 < arg.length; i += 2) {
      const name = String(arg[i]);
      if (!CDN_CACHE.test(name)) out.push(name, rewrite(name, arg[i + 1] as OutgoingHttpHeader));
    }
    return out;
  }
  if (!arg || typeof arg !== "object") return arg;
  const headers = { ...(arg as Record<string, OutgoingHttpHeader | undefined>) };
  for (const name of Object.keys(headers)) {
    if (CDN_CACHE.test(name)) delete headers[name];
    else headers[name] = rewrite(name, headers[name]);
  }
  return headers;
}

function headerText(value: OutgoingHttpHeader | undefined): string | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? value.join(", ") : String(value);
}

function requestURL(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-proto"];
  const proto =
    "encrypted" in req.socket && req.socket.encrypted
      ? "https"
      : (typeof forwarded === "string" && forwarded.split(",")[0]?.trim()) || "http";
  const path = (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? "/";
  return `${proto}://${req.headers.host ?? "localhost"}${path}`;
}

// resourceURL is what the agent asked for, within the API's limit: a long query, then a long path, is left out. The
// URL comes from the agent's request, so a bad one must not turn into the API's refusal.
function resourceURL(raw: string): string {
  try {
    const url = new URL(raw);
    url.hash = "";
    if (url.href.length > MAX_URL) url.search = "";
    if (url.href.length > MAX_URL) url.pathname = "/";
    if (url.href.length <= MAX_URL && (url.protocol === "http:" || url.protocol === "https:"))
      return url.href;
  } catch {
    // An unparseable Host or path.
  }
  return "http://localhost/";
}

// unavailable is 502 for an outage; a refusal the merchant must fix, such as a bad key, is thrown.
function unavailable(error: unknown, reason: string): Answer {
  if (error instanceof ForwendError && error.status < 500 && error.status !== 429) throw error;
  return answer(502, { error: reason });
}

function answer(status: number, body: unknown, headers: Record<string, string> = {}): Answer {
  return {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
    body: JSON.stringify(body),
  };
}

function toResponse(a: Answer): Response {
  return new Response(a.body, { status: a.status, headers: a.headers });
}

function send(res: ServerResponse, a: Answer): void {
  res.statusCode = a.status;
  for (const [name, value] of Object.entries(a.headers)) res.setHeader(name, value);
  res.end(a.body);
}

function base64(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64");
}

function env(name: string): string {
  const value = process.env[name];
  if (!value)
    throw new TypeError(
      `${name} is not set: forwend/x402 needs it, or a forwend client in options`,
    );
  return value;
}
