"use client";

import { TooltipProvider, TruncatedAddress, type TruncatedAddressProps } from "@forwend/ui-web";
import { useSyncExternalStore } from "react";
import { type Choice, OptionPicker } from "@/features/pay/components/option-picker";
import { PaymentJourney } from "@/features/payments/components/payment-journey";
import { paymentJourney, paymentMoney } from "@/features/payments/lib/payment-journey";
import { SAMPLE_JOURNEY } from "./constants/samples";

export { CodeBlock, QrCode } from "@forwend/ui-web";
export { OverviewChart } from "./overview-chart";

export function SamplePicker({ options, picked }: Omit<Choice, "onPick">) {
  return <OptionPicker options={options} picked={picked} onPick={() => undefined} />;
}

// The landing has no tooltip provider of its own; the preview is inert, so its tooltip never opens.
export function SampleAddress(props: TruncatedAddressProps) {
  return (
    <TooltipProvider>
      <TruncatedAddress {...props} />
    </TooltipProvider>
  );
}

const subscribe = () => () => {};

/** Its times are in the reader's time zone, so it renders after hydration, never on the server. */
export function SampleJourney() {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return mounted ? (
    <PaymentJourney
      payment={SAMPLE_JOURNEY}
      steps={paymentJourney(SAMPLE_JOURNEY, paymentMoney(SAMPLE_JOURNEY))}
    />
  ) : null;
}
