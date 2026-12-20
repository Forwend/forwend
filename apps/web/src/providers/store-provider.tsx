"use client";

import { usePrivy } from "@privy-io/react-auth";
import { setupListeners } from "@reduxjs/toolkit/query";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Provider } from "react-redux";
import { FreshSignInProvider } from "@/features/auth/components/fresh-sign-in-provider";
import { pricesApi } from "@/features/prices/api/prices-api";
import type { AskFreshSignIn } from "@/shared/api/fresh-sign-in";
import { APP_ROUTES } from "@/shared/config/routes";
import { makeStore } from "@/store/store";

// A user change or sign-out gets a fresh store on that same render, so nobody sees another user's cache.
export function StoreProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { getAccessToken, user } = usePrivy();
  const pathname = usePathname();
  const onApp = pathname === APP_ROUTES.home || pathname.startsWith(`${APP_ROUTES.home}/`);
  const userId = user?.id ?? null;
  const token = useRef(getAccessToken);
  useEffect(() => {
    token.current = getAccessToken;
  }, [getAccessToken]);
  // A request that needs a fresh sign-in asks through the provider below.
  const ask = useRef<AskFreshSignIn>(async () => false);
  const register = useCallback((fn: AskFreshSignIn) => {
    ask.current = fn;
  }, []);
  const newStore = () =>
    makeStore({ getAccessToken: () => token.current(), freshSignIn: () => ask.current() });
  const [owned, setOwned] = useState(() => ({ userId, store: newStore() }));
  let { store } = owned;
  if (owned.userId !== userId) {
    store = newStore();
    setOwned({ userId, store });
  }
  useEffect(() => setupListeners(store.dispatch), [store]);
  // Start loading display prices alongside POST /v1/me once signed in under /app, never on /sign-in.
  useEffect(() => {
    if (userId && onApp) store.dispatch(pricesApi.util.prefetch("getPrices", undefined, {}));
  }, [store, userId, onApp]);
  return (
    <Provider store={store}>
      <FreshSignInProvider register={register}>{children}</FreshSignInProvider>
    </Provider>
  );
}
