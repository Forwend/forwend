"use client";

import { cx, Logo } from "@forwend/ui-web";
import { ArrowRight, ChevronDown, Menu, X } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { docsPath } from "@/shared/config/docs-routes";
import { APP_ROUTES } from "@/shared/config/routes";
import { GET_PAID, NAV_LINKS } from "./constants/landing";

interface NavBarProps {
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

export function SiteNav() {
  const [atTop, setAtTop] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const dropdown = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const scrim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setAtTop(window.scrollY < 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !dropdown.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (!sheetOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSheetOpen(false);
      burger.current?.focus();
    };
    const closeOnScrim = (event: PointerEvent) =>
      event.target === scrim.current && setSheetOpen(false);
    const wide = window.matchMedia("(min-width: 821px)");
    const closeOnWide = () => wide.matches && setSheetOpen(false);
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOnScrim);
    wide.addEventListener("change", closeOnWide);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOnScrim);
      wide.removeEventListener("change", closeOnWide);
    };
  }, [sheetOpen]);

  // Hover opens the menu on mouse devices; Escape and focus leaving it close it.
  useEffect(() => {
    const element = dropdown.current;
    if (!element) return;
    let timer = 0;
    const hoverable = () => window.matchMedia("(hover: hover)").matches;
    const enter = () => {
      if (!hoverable()) return;
      window.clearTimeout(timer);
      setMenuOpen(true);
    };
    const leave = () => {
      if (!hoverable()) return;
      timer = window.setTimeout(() => setMenuOpen(false), 140);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      trigger.current?.focus();
    };
    const focusOut = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) {
        setMenuOpen(false);
      }
    };
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    element.addEventListener("keydown", closeOnEscape);
    element.addEventListener("focusout", focusOut);
    return () => {
      window.clearTimeout(timer);
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("keydown", closeOnEscape);
      element.removeEventListener("focusout", focusOut);
    };
  }, []);

  return (
    <div className={sheetOpen ? "nav-wrap sheet-open" : "nav-wrap"}>
      <NavBar className={atTop && !sheetOpen ? "at-top" : undefined}>
        <nav className="nav-links" aria-label="Main">
          <div ref={dropdown} className="dropdown hide-sm" data-open={menuOpen || undefined}>
            <button
              ref={trigger}
              type="button"
              className="nav-link"
              aria-expanded={menuOpen}
              aria-controls="get-paid-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              Get paid
              <ChevronDown className="chev" aria-hidden="true" />
            </button>
            <div id="get-paid-menu" className="menu">
              {GET_PAID.map((item, i) => (
                <Link
                  key={item.id}
                  prefetch={false}
                  href={docsPath(item.link.slug)}
                  className="menu-item rich"
                  style={{ "--i": i } as CSSProperties}
                  onClick={() => setMenuOpen(false)}
                >
                  <b>{item.title}</b>
                  <span>{item.menu}</span>
                </Link>
              ))}
            </div>
          </div>
          {NAV_LINKS.map((link) => (
            <Link key={link.href} prefetch={false} href={link.href} className="nav-link hide-sm">
              {link.label}
            </Link>
          ))}
          <Link prefetch={false} href={APP_ROUTES.signIn} className="nav-link hide-sm">
            Sign in
          </Link>
          <Link prefetch={false} href={APP_ROUTES.signIn} className="btn btn-primary nav-cta">
            Create account
          </Link>
          <button
            ref={burger}
            type="button"
            className="btn btn-icon nav-burger"
            aria-label="Menu"
            aria-expanded={sheetOpen}
            aria-controls="site-sheet"
            onClick={() => setSheetOpen((open) => !open)}
          >
            {sheetOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </nav>
      </NavBar>
      <div ref={scrim} className="scrim" aria-hidden="true" />
      <nav id="site-sheet" className="sheet" aria-label="Mobile">
        <p className="small muted">Get paid</p>
        {GET_PAID.map((item) => (
          <Link
            key={item.id}
            prefetch={false}
            href={docsPath(item.link.slug)}
            onClick={() => setSheetOpen(false)}
          >
            {item.title}
            <span>{item.menu}</span>
            <ArrowRight aria-hidden="true" />
          </Link>
        ))}
        <hr />
        {NAV_LINKS.map((link) => (
          <Link
            key={link.href}
            prefetch={false}
            href={link.href}
            onClick={() => setSheetOpen(false)}
          >
            {link.label}
            <ArrowRight aria-hidden="true" />
          </Link>
        ))}
        <Link prefetch={false} href={APP_ROUTES.signIn} onClick={() => setSheetOpen(false)}>
          Sign in
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link
          prefetch={false}
          href={APP_ROUTES.signIn}
          className="btn btn-primary btn-lg btn-block sheet-cta"
          onClick={() => setSheetOpen(false)}
        >
          Create account
        </Link>
      </nav>
    </div>
  );
}
