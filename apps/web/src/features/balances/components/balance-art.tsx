import { cx } from "@forwend/ui-web";

/**
 * The balance cards' mountain range, drawn for each theme. From small screens up it fades in from the right,
 * so the total, its labels and the actions sit on the plain surface.
 */
export function BalanceArt({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "pointer-events-none absolute inset-0 -z-10 bg-[url(/images/balance-light.webp)] bg-cover bg-right-bottom dark:bg-[url(/images/balance-dark.webp)] sm:[mask-image:linear-gradient(90deg,transparent_28%,black_72%)]",
        className,
      )}
    />
  );
}
