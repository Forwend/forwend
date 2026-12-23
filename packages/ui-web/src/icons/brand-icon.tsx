import { useId } from "react";
import { cx } from "../lib/cx";
import { BRAND_ICONS } from "./brand-data";

export type BrandIconName = keyof typeof BRAND_ICONS;

export interface BrandIconProps {
  name: BrandIconName;
  className?: string;
}

export function BrandIcon({ name, className }: BrandIconProps) {
  const icon = BRAND_ICONS[name];
  // Each drawing owns its gradients: two of one logo share no id, or hiding the first blanks the second.
  const own = useId().replace(/\W/g, "");
  return (
    <svg
      viewBox={icon.viewBox}
      fill={icon.fill}
      aria-hidden
      focusable="false"
      className={cx("shrink-0", className)}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed MIT brand markup from brand-data.ts, never user input
      dangerouslySetInnerHTML={{
        __html: icon.markup.replace(/(\bid="|url\(#|href="#)/g, `$1${own}`),
      }}
    />
  );
}
