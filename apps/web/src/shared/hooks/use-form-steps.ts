import type { StepperStep } from "@forwend/ui-web";
import { useState } from "react";
import { flushSync } from "react-dom";

const STEP_ON_LG = "lg:flex lg:flex-col lg:gap-10";

/**
 * One group of fields at a time below lg, every group from lg; all stay mounted, so changing steps keeps what was
 * typed.
 */
export function useFormSteps(steps: readonly StepperStep[]) {
  const [step, setStep] = useState(0);
  const at = steps[step]?.id;
  return {
    steps,
    step,
    setStep,
    at,
    last: step === steps.length - 1,
    shows: (id: string) => `${at === id ? "contents" : "hidden"} ${STEP_ON_LG}`,
    focusError: (form: HTMLFormElement) => {
      const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
      const id = invalid?.closest<HTMLElement>("[data-step]")?.dataset.step;
      const index = steps.findIndex((s) => s.id === id);
      if (index >= 0) flushSync(() => setStep(index));
      invalid?.focus();
    },
  };
}
