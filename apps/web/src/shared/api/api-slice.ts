import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { type AskFreshSignIn, withFreshSignIn } from "@/shared/api/fresh-sign-in";
import { withRateLimit } from "@/shared/api/rate-limit";
import { API_BASE } from "@/shared/config/api";

/** Store extras for each request; public pages have no freshSignIn. */
export interface ApiExtra {
  getAccessToken: () => Promise<string | null>; // null when signed out
  freshSignIn?: AskFreshSignIn;
  /** Hold queries pending without sending HTTP until aborted (WaitingStoreProvider). */
  waitSignal?: () => AbortSignal;
}

/** Shared tags invalidated across feature APIs for one profile. */
export const PROFILE_MODE_TAG = "ProfileMode";
export const INVOICES_TAG = "Invoices";
export const PAYMENTS_TAG = "Payments";
export const LINKS_TAG = "Links";
export const AGENT_NETWORKS_TAG = "AgentNetworks";

export function profilePath(profileId: string, path = ""): string {
  return `/v1/profiles/${encodeURIComponent(profileId)}${path && `/${path}`}`;
}

const fetchQuery = withFreshSignIn(
  withRateLimit(
    fetchBaseQuery({
      baseUrl: API_BASE,
      // The api stops writing an answer after 30 s; a request still open then is a stalled connection, so fail it.
      timeout: 30_000,
      prepareHeaders: async (headers, { extra }) => {
        const token = await (extra as ApiExtra).getAccessToken();
        if (token) headers.set("Authorization", `Bearer ${token}`);
        return headers;
      },
    }),
  ),
  (extra) => (extra as ApiExtra).freshSignIn,
);

const baseQuery: typeof fetchQuery = (args, api, extraOptions) => {
  const getWaitSignal = (api.extra as ApiExtra).waitSignal;
  if (getWaitSignal) {
    const waitSignal = getWaitSignal();
    return new Promise((resolve) => {
      const done = () => {
        waitSignal.removeEventListener("abort", done);
        api.signal.removeEventListener("abort", done);
        resolve({ error: { status: "CUSTOM_ERROR", error: "waiting" } });
      };
      if (waitSignal.aborted || api.signal.aborted) return done();
      waitSignal.addEventListener("abort", done, { once: true });
      api.signal.addEventListener("abort", done, { once: true });
    });
  }
  return fetchQuery(args, api, extraOptions);
};

// One slice for our backend; each feature adds its endpoints with injectEndpoints.
export const apiSlice = createApi({
  reducerPath: "api",
  baseQuery,
  // A response that breaks its schema fails the request, so the page never draws money from an untrusted value.
  // The log names the endpoint and the fields, never the values.
  catchSchemaFailure: (error) => ({
    status: "CUSTOM_ERROR" as const,
    error: `${error.schemaName} failed validation`,
  }),
  onSchemaFailure: (error, info) => {
    const fields = error.issues.map((issue) =>
      (issue.path ?? [])
        .map((part) => (typeof part === "object" ? String(part.key) : String(part)))
        .join("."),
    );
    console.error(`${info.endpoint}: ${error.schemaName} failed at ${fields.join(", ")}`);
  },
  tagTypes: [
    "PendingSends",
    PROFILE_MODE_TAG,
    INVOICES_TAG,
    PAYMENTS_TAG,
    LINKS_TAG,
    AGENT_NETWORKS_TAG,
  ],
  endpoints: () => ({}),
});
