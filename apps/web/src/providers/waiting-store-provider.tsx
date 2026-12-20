"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Provider, useStore } from "react-redux";
import { apiSlice } from "@/shared/api/api-slice";
import { type AppStore, makeStore } from "@/store/store";

export interface WaitingStoreProviderProps {
  waiting: boolean;
  children: ReactNode;
}

interface HeldStore {
  store: AppStore;
  release: () => void;
}

function createHeldStore(): HeldStore {
  let controller = new AbortController();
  const store = makeStore({
    getAccessToken: async () => null,
    waitSignal: () => controller.signal,
  });
  return {
    store,
    release: () => {
      // Swap in a fresh controller before aborting so React StrictMode's simulated remount gets an open signal.
      const previous = controller;
      controller = new AbortController();
      previous.abort();
      store.dispatch(apiSlice.util.resetApiState());
    },
  };
}

// While waiting, requests go to a store that never sends them: a page drawn before its profile is known shows its
// own loading state and asks for nothing. The element stays in place either way, so the tree under it keeps its state.
export function WaitingStoreProvider({ waiting, children }: WaitingStoreProviderProps) {
  const store = useStore();
  const [held, setHeld] = useState<HeldStore | null>(() => (waiting ? createHeldStore() : null));
  let current = held;
  if (waiting && !current) {
    current = createHeldStore();
    setHeld(current);
  } else if (!waiting && current) {
    current = null;
    setHeld(null);
  }
  useEffect(() => {
    if (!current) return;
    return () => current.release();
  }, [current]);
  return <Provider store={current ? current.store : store}>{children}</Provider>;
}
