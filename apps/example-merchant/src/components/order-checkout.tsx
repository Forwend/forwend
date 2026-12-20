"use client";

import { Checkout, PayButton, PaymentElement } from "@forwend/react";
import { useCallback, useEffect, useRef, useState } from "react";

const FLOWS = {
  element: "Pay on this page",
  full: "Full checkout",
  hosted: "Pay on Forwend",
} as const;
type Flow = keyof typeof FLOWS;

export interface OrderCheckoutProps {
  orderId: string;
  payToken: string;
  forwendUrl: string;
  initialPaid?: boolean;
}

export function OrderCheckout({
  orderId,
  payToken,
  forwendUrl,
  initialPaid = false,
}: OrderCheckoutProps) {
  const [flow, setFlow] = useState<Flow>("element");
  const [paid, setPaid] = useState(initialPaid);
  const [loadFailed, setLoadFailed] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  // Paid only when this shop's server says so; the frame's events just ask sooner.
  const check = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const answer = await fetch(`/api/orders/${orderId}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!answer.ok) return;
      const data = (await answer.json()) as { paid?: boolean };
      if (!controller.signal.aborted && data.paid === true) setPaid(true);
    } catch {
      // Aborted or unreachable: the next poll tries again.
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [orderId]);
  useEffect(() => {
    if (paid) return;
    if (!document.hidden) void check();
    const poll = () => {
      if (!document.hidden && !controllerRef.current) void check();
    };
    const onVisibility = () => {
      if (!document.hidden) void check();
    };
    const timer = setInterval(poll, 3000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [check, paid]);

  const selectFlow = (next: Flow) => {
    if (next === flow) return;
    setFlow(next);
    setLoadFailed(false);
  };

  if (paid) {
    return (
      <p role="status" className="card">
        Paid. Your order is on its way.
      </p>
    );
  }
  const hosted = (
    <PayButton payToken={payToken} baseUrl={forwendUrl} className="button">
      Pay with stablecoins on Forwend
    </PayButton>
  );
  return (
    <section className="card" aria-label="Payment">
      <div className="tabs">
        {(Object.keys(FLOWS) as Flow[]).map((f) => (
          <button key={f} type="button" aria-pressed={flow === f} onClick={() => selectFlow(f)}>
            {FLOWS[f]}
          </button>
        ))}
      </div>
      {flow === "element" ? (
        <PaymentElement
          payToken={payToken}
          baseUrl={forwendUrl}
          theme="light"
          onReady={() => setLoadFailed(false)}
          onStatus={() => void check()}
          onLoadError={() => setLoadFailed(true)}
        />
      ) : flow === "full" ? (
        <Checkout
          payToken={payToken}
          baseUrl={forwendUrl}
          theme="light"
          onReady={() => setLoadFailed(false)}
          onStatus={() => void check()}
          onLoadError={() => setLoadFailed(true)}
        />
      ) : (
        hosted
      )}
      {loadFailed && flow !== "hosted" ? (
        <p className="muted">The payment panel did not load. {hosted}</p>
      ) : null}
      <p role="status" className="muted">
        Waiting for payment.
      </p>
    </section>
  );
}
