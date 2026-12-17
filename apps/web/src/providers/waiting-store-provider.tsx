"use client";

import { type ReactNode, useState } from "react";
import { Provider, useStore } from "react-redux";
import { makeStore } from "@/store/store";

export interface WaitingStoreProviderProps {
  waiting: boolean;
  children: ReactNode;
}

// While waiting, requests go to a store that never sends them: a page drawn before its profile is known shows its
// own loading state and asks for nothing. The element stays in place either way, so the tree under it keeps its state.
export function WaitingStoreProvider({ waiting, children }: WaitingStoreProviderProps) {
  const store = useStore();
  const [held] = useState(() => makeStore({ getAccessToken: () => new Promise<never>(() => {}) }));
  return <Provider store={waiting ? held : store}>{children}</Provider>;
}
