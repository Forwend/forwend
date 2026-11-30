"use client";

import { Button, buttonClasses, Form, Skeleton, Stepper } from "@forwend/ui-web";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useId } from "react";
import { FlatFieldGroups } from "@/shared/components/field-group";
import { useDesktop } from "@/shared/hooks/use-desktop";
import type { useFormSteps } from "@/shared/hooks/use-form-steps";

// Phones and tablets: one step at a time in a card. From lg the page is an editor that fills the screen (the
// shell steps aside for data-editor): every section at once beside the preview, each column scrolling on its own.
export const EDITOR_CLASSES =
  "lg:fixed lg:inset-0 lg:z-[var(--fw-z-nav)] lg:grid lg:grid-rows-[auto_minmax(0,1fr)] lg:bg-bg";
export const EDITOR_BAR_CLASSES =
  "flex h-16 items-center gap-3 border-b border-line bg-bg px-6 max-lg:hidden";
export const EDITOR_BODY_CLASSES =
  "grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:min-h-0 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-stretch lg:gap-0";
export const EDITOR_FORM_CLASSES = "min-w-0 lg:h-full lg:overflow-y-auto lg:overscroll-contain";
export const EDITOR_CARD_CLASSES =
  "fw-panel flex min-w-0 flex-col lg:mx-auto lg:max-w-[40rem] lg:rounded-none lg:border-0 lg:bg-transparent lg:px-8 lg:py-10";
export const STEP_HEAD_CLASSES = "border-b border-line px-4 py-3.5 sm:px-5 lg:hidden";
// From lg every step shows, each under a hairline.
export const EDITOR_FIELDS_CLASSES =
  "flex min-w-0 flex-col gap-8 p-4 sm:p-5 lg:gap-10 lg:p-0 lg:[&>[data-step]+[data-step]]:border-t lg:[&>[data-step]+[data-step]]:border-line lg:[&>[data-step]+[data-step]]:pt-10";
export const EDITOR_ASIDE_CLASSES =
  "border-l border-line bg-surface-2 px-8 py-10 max-lg:hidden lg:h-full lg:overflow-y-auto lg:overscroll-contain";
export const STEP_FOOTER_CLASSES =
  "sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[1] flex flex-col-reverse gap-2 rounded-b-lg border-t border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5";

export interface EditorBarProps {
  title: string;
  status?: ReactNode; // beside the title, such as the Developer mode badge
  cancelHref: string;
  cancel: string;
  children: ReactNode; // the actions at the bar's end
}

/** The editor's bar from lg: close, the page's name, then its actions, always in view. */
export function EditorBar({ title, status, cancelHref, cancel, children }: EditorBarProps) {
  return (
    <div className={EDITOR_BAR_CLASSES}>
      <Link
        href={cancelHref}
        aria-label={cancel}
        className={`${buttonClasses({ variant: "ghost" })} -ml-2 w-10 px-0!`}
      >
        <X aria-hidden className="size-[var(--fw-icon-md)]" />
      </Link>
      <p aria-hidden className="min-w-0 truncate text-base font-semibold text-ink">
        {title}
      </p>
      {status}
      <span className="flex-1" />
      {children}
    </div>
  );
}

export interface StepFormProps {
  title: string;
  status?: ReactNode;
  label: string;
  flow: ReturnType<typeof useFormSteps>;
  editing: boolean;
  cancelHref: string;
  copy: { back: string; continue: string; cancel: string; save: string };
  busy: boolean;
  onContinue: (form: HTMLFormElement) => boolean; // true moves on
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onInput?: (event: FormEvent<HTMLFormElement>) => void;
  error: string;
  preview?: ReactNode;
  children: ReactNode;
}

/** A form in steps on phones and tablets; from lg one page beside its live preview. */
export function StepForm({
  title,
  status,
  label,
  flow,
  editing,
  cancelHref,
  copy,
  busy,
  onContinue,
  onSubmit,
  onInput,
  error,
  preview,
  children,
}: StepFormProps) {
  const formId = useId();
  const desktop = useDesktop();
  const { steps, step, setStep, last } = flow;
  const proceed = (form: HTMLFormElement | null) => {
    if (form && onContinue(form)) setStep(step + 1);
  };
  const continueButton = (
    // Keys keep Continue and Save separate elements: reusing one would turn Continue into a submit mid-click.
    <Button
      key="continue"
      variant={editing ? "secondary" : "primary"}
      onClick={(event) => {
        event.preventDefault();
        proceed(event.currentTarget.form);
      }}
    >
      {copy.continue}
      <ArrowRight aria-hidden className="size-[var(--fw-icon-sm)]" />
    </Button>
  );
  return (
    <div data-editor className={EDITOR_CLASSES}>
      {desktop ? (
        <EditorBar title={title} status={status} cancelHref={cancelHref} cancel={copy.cancel}>
          <Link href={cancelHref} className={buttonClasses({ variant: "ghost" })}>
            {copy.cancel}
          </Link>
          <Button type="submit" form={formId} loading={busy}>
            {copy.save}
          </Button>
        </EditorBar>
      ) : null}
      <div className={EDITOR_BODY_CLASSES}>
        <Form id={formId} onSubmit={onSubmit} onInput={onInput} className={EDITOR_FORM_CLASSES}>
          <div className={EDITOR_CARD_CLASSES}>
            <div className={STEP_HEAD_CLASSES}>
              <Stepper
                label={label}
                steps={steps}
                current={step}
                onStepClick={setStep}
                free={editing}
              />
            </div>
            <div className={EDITOR_FIELDS_CLASSES}>
              <FlatFieldGroups value>{children}</FlatFieldGroups>
              <p role="alert" className="text-sm text-danger empty:hidden">
                {error}
              </p>
            </div>
            {desktop ? null : (
              <div className={STEP_FOOTER_CLASSES}>
                {step > 0 && !editing ? (
                  <Button variant="secondary" onClick={() => setStep(step - 1)}>
                    <ArrowLeft aria-hidden className="size-[var(--fw-icon-sm)]" />
                    {copy.back}
                  </Button>
                ) : (
                  <Link href={cancelHref} className={buttonClasses({ variant: "ghost" })}>
                    {copy.cancel}
                  </Link>
                )}
                <span className="hidden flex-1 sm:block" />
                {editing && !last ? continueButton : null}
                {editing || last ? (
                  <Button key="save" type="submit" loading={busy}>
                    {copy.save}
                  </Button>
                ) : (
                  continueButton
                )}
              </div>
            )}
          </div>
        </Form>
        {preview ? <aside className={EDITOR_ASIDE_CLASSES}>{preview}</aside> : null}
      </div>
    </div>
  );
}

const PREVIEW_CLASSES =
  "mx-auto flex max-w-[34rem] flex-col gap-4 rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus";

export interface FormPreviewProps {
  title: string;
  note: string;
  paper?: boolean; // a PDF: white in both themes
  children: ReactNode;
}

export function FormPreview({ title, note, paper = false, children }: FormPreviewProps) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll a preview longer than the screen
    <section aria-label={title} tabIndex={0} className={PREVIEW_CLASSES}>
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <p className="text-sm text-muted">{note}</p>
      </div>
      <div data-theme={paper ? "light" : undefined} className="text-ink">
        {children}
      </div>
    </section>
  );
}

/** The editor's shape while its data loads, so the page does not jump when the form arrives. */
export function EditorSkeleton() {
  return (
    <div data-editor className={EDITOR_CLASSES}>
      <div className={EDITOR_BAR_CLASSES}>
        <Skeleton className="h-5 w-40" />
        <span className="flex-1" />
        <Skeleton className="h-10 w-28 rounded-md" />
      </div>
      <div className={EDITOR_BODY_CLASSES}>
        <div className={`${EDITOR_CARD_CLASSES} gap-6 p-4 sm:p-5`}>
          {[0, 1, 2].map((group) => (
            <div key={group} className="flex flex-col gap-4">
              <Skeleton className="h-5 w-32" />
              <div className="grid gap-5 sm:grid-cols-2">
                <Skeleton className="h-10 rounded-md" />
                <Skeleton className="h-10 rounded-md" />
              </div>
            </div>
          ))}
        </div>
        <div className={EDITOR_ASIDE_CLASSES}>
          <Skeleton className="mx-auto h-96 max-w-[34rem] rounded-lg" />
        </div>
      </div>
    </div>
  );
}
