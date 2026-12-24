"use client";

import {
  Button,
  buttonClasses,
  Form,
  IconButton,
  iconButtonClasses,
  SegmentedControl,
  Skeleton,
  Stepper,
} from "@forwend/ui-web";
import { ChevronLeft, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useId } from "react";
import { FlatFieldGroups } from "@/shared/components/field-group";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { useDesktop } from "@/shared/hooks/use-desktop";
import type { useFormSteps } from "@/shared/hooks/use-form-steps";

// Phones: one step at a time on the whole screen (the shell steps aside for data-phone-flow). Tablets: a step in a
// card. From lg the page is an editor that fills the screen (the
// shell steps aside for data-editor): every section at once beside the preview, each column scrolling on its own.
export const EDITOR_CLASSES =
  "lg:fixed lg:inset-0 lg:z-[var(--fw-z-nav)] lg:grid lg:grid-rows-[auto_minmax(0,1fr)] lg:bg-bg";
export const EDITOR_BAR_CLASSES =
  "flex h-16 items-center gap-3 border-b border-line bg-bg px-6 max-lg:hidden";
export const EDITOR_BODY_CLASSES =
  "grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:min-h-0 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-stretch lg:gap-0";
export const EDITOR_FORM_CLASSES = "min-w-0 lg:h-full lg:overflow-y-auto lg:overscroll-contain";
export const EDITOR_CARD_CLASSES =
  "flex min-w-0 flex-col max-sm:min-h-dvh sm:fw-panel lg:mx-auto lg:max-w-[40rem] lg:rounded-none lg:border-0 lg:bg-transparent lg:px-8 lg:py-10";
export const STEP_HEAD_CLASSES = "border-b border-line px-4 py-3.5 max-sm:hidden sm:px-5 lg:hidden";
// From lg every step shows, each under a hairline.
export const EDITOR_FIELDS_CLASSES =
  "flex min-w-0 flex-col gap-8 p-4 max-sm:flex-1 max-sm:px-0 sm:p-5 lg:gap-10 lg:p-0 lg:[&>[data-step]+[data-step]]:border-t lg:[&>[data-step]+[data-step]]:border-line lg:[&>[data-step]+[data-step]]:pt-10";
export const EDITOR_ASIDE_CLASSES =
  "border-l border-line bg-surface-2 px-8 py-10 max-lg:hidden lg:h-full lg:overflow-y-auto lg:overscroll-contain";
export const STEP_FOOTER_CLASSES =
  "sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[1] flex flex-col-reverse gap-2 rounded-b-lg border-t border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-5 phone:bottom-0 phone:-mx-4 phone:border-t-0 phone:bg-bg phone:pt-2 phone:pb-[calc(.75rem+env(safe-area-inset-bottom,0px))]";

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

export interface FlowBarProps {
  title: string;
  status?: ReactNode;
  step?: number; // left out when every step is open at once
  steps?: number;
  cancelHref: string;
  cancel: string;
  back?: string; // what onBack's button says
  onBack?: () => void; // without it the bar closes the form
}

const stepOf = (n: number, of: number) => `Step ${n} of ${of}`;

/** A full-screen form's bar on phones: close or back, the form's name and where in it the user is. */
export function FlowBar({
  title,
  status,
  step,
  steps,
  cancelHref,
  cancel,
  back,
  onBack,
}: FlowBarProps) {
  return (
    <div className="sticky top-0 z-[2] -mx-4 bg-bg pt-[env(safe-area-inset-top)] sm:hidden">
      <div className="flex min-h-16 items-center gap-1 px-1.5">
        {onBack && back ? (
          <IconButton label={back} size="md" onClick={onBack}>
            <ChevronLeft aria-hidden className="size-6" />
          </IconButton>
        ) : (
          <Link href={cancelHref} aria-label={cancel} className={iconButtonClasses("md")}>
            <X aria-hidden className="size-5.5" />
          </Link>
        )}
        <p className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight text-ink">
          {title}
        </p>
        {status}
        {step === undefined || !steps ? null : (
          <p className="shrink-0 pr-2.5 text-sm text-muted tabular-nums">
            {stepOf(step + 1, steps)}
          </p>
        )}
      </div>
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
    if (!form || !onContinue(form)) return;
    setStep(step + 1);
    if (!window.matchMedia("(width >= 40rem)").matches) window.scrollTo({ top: 0 });
  };
  const continueButton = (
    // Keys keep Continue and Save separate elements: reusing one would turn Continue into a submit mid-click.
    <Button
      key="continue"
      variant={editing ? "secondary" : "primary"}
      // Phones: the steps are tabs while editing.
      className={editing ? "phone:hidden" : undefined}
      onClick={(event) => {
        event.preventDefault();
        proceed(event.currentTarget.form);
      }}
    >
      {copy.continue}
    </Button>
  );
  return (
    <div data-phone-flow data-editor className={EDITOR_CLASSES}>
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
            <FlowBar
              title={title}
              status={status}
              step={editing ? undefined : step}
              steps={steps.length}
              cancelHref={cancelHref}
              cancel={copy.cancel}
              back={copy.back}
              onBack={step > 0 && !editing ? () => setStep(step - 1) : undefined}
            />
            {editing ? (
              <div className="pt-1 sm:hidden">
                <SegmentedControl
                  label={label}
                  options={steps.map((s) => ({ value: s.id, label: s.label }))}
                  value={steps[step]?.id ?? ""}
                  onValueChange={(id) => setStep(steps.findIndex((s) => s.id === id))}
                />
              </div>
            ) : null}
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
                  <Button
                    variant="secondary"
                    className="phone:hidden"
                    onClick={() => setStep(step - 1)}
                  >
                    {copy.back}
                  </Button>
                ) : (
                  <Link
                    href={cancelHref}
                    className={`${buttonClasses({ variant: "ghost" })} phone:hidden`}
                  >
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
  paper?: boolean; // a PDF: white in both themes
  children: ReactNode;
}

export function FormPreview({ title, paper = false, children }: FormPreviewProps) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll a preview longer than the screen
    <section aria-label={title} tabIndex={0} className={PREVIEW_CLASSES}>
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <div data-theme={paper ? "light" : undefined} className="text-ink">
        {children}
      </div>
    </section>
  );
}

export interface EditorSkeletonProps extends Pick<FlowBarProps, "title" | "cancelHref" | "cancel"> {
  editing?: boolean; // its steps are tabs on phones
  preview?: boolean; // its foot has a second button on phones
}

/** The editor's shape while its data loads, so the page does not jump when the form arrives. Phones can close it. */
export function EditorSkeleton({
  title,
  cancelHref,
  cancel,
  editing,
  preview,
}: EditorSkeletonProps) {
  return (
    <div data-phone-flow data-editor className={EDITOR_CLASSES}>
      <div className={EDITOR_BAR_CLASSES}>
        <Skeleton className="h-5 w-40" />
        <span className="flex-1" />
        <Skeleton className="h-10 w-28 rounded-md" />
      </div>
      <div className={EDITOR_BODY_CLASSES}>
        <div className={`${EDITOR_CARD_CLASSES} sm:gap-6 sm:p-5`}>
          <FlowBar
            title={title}
            status={editing ? null : <Skeleton className="mr-2.5 h-3 w-18" />}
            cancelHref={cancelHref}
            cancel={cancel}
          />
          {editing ? <Skeleton className="mt-1 h-11 shrink-0 sm:hidden" /> : null}
          <div aria-hidden className="flex flex-1 flex-col gap-5 py-4 sm:hidden">
            <LineSkeleton size="text-[1.375rem] leading-7" className="w-32" />
            {[0, 1, 2, 3].map((field) => (
              <div key={field} className="flex flex-col gap-1.5">
                <LineSkeleton size="text-sm" className="w-24" />
                <Skeleton className="h-11 rounded-field" />
              </div>
            ))}
          </div>
          <div aria-hidden className={`${STEP_FOOTER_CLASSES} max-sm:flex-row sm:hidden`}>
            {preview ? <Skeleton className="h-12 w-28 shrink-0" /> : null}
            <Skeleton className="h-12 flex-1" />
          </div>
          {[0, 1, 2].map((group) => (
            <div key={group} className="flex flex-col gap-4 max-sm:hidden">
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
