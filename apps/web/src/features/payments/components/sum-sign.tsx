import { cx } from "@forwend/ui-web";

export interface SumSignProps {
  sign: "+" | "−" | "=";
  className?: string;
}

/** The sign between two cells of a sum, on the line that divides them. */
export function SumSign({ sign, className }: SumSignProps) {
  return (
    <span
      className={cx(
        "absolute top-1/2 left-0 z-10 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-pill border border-line-strong bg-surface text-lg leading-none font-normal text-ink",
        className,
      )}
    >
      {sign}
    </span>
  );
}
