import { cx } from "@forwend/ui-web";

/**
 * The balance cards' mountain range, drawn for each theme. On phones it is a low band at the foot, under the actions;
 * from small screens up it fades in from the right. Either way the text and actions sit on the plain surface.
 */
export function BalanceArt({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-24 bg-[url(/images/balance-light.webp)] bg-[length:100%_auto] bg-bottom bg-no-repeat [mask-image:linear-gradient(transparent,black_70%)] dark:bg-[url(/images/balance-dark.webp)] sm:top-0 sm:h-auto sm:bg-cover sm:bg-right-bottom sm:[mask-image:linear-gradient(90deg,transparent_max(45%,28rem),black_90%)]",
        className,
      )}
    />
  );
}
