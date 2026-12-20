import { cx, Logo } from "@forwend/ui-web";
import Link from "next/link";
import type { ReactNode } from "react";
import { APP_ROUTES } from "@/shared/config/routes";

export interface NavBarProps {
  className?: string;
  children?: ReactNode;
}

/** The bar's shape and the logo's place, shared by the landing and sign-in. */
export function NavBar({ className, children }: NavBarProps) {
  return (
    <header className={cx("nav", className)}>
      <div className="nav-in">
        <Link prefetch={false} href={APP_ROUTES.site} className="brand">
          <Logo />
        </Link>
        {children}
      </div>
    </header>
  );
}
