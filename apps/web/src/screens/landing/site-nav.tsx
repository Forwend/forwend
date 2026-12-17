"use client";

import { cx, Logo } from "@forwend/ui-web";
import { ChevronDown } from "lucide-react";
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
  const sheet = useRef<HTMLElement>(null);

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

  // The open sheet keeps focus between the burger and its own links; Escape closes it and returns focus.
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSheetOpen(false);
        burger.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !burger.current || !sheet.current) return;
      const stops = [burger.current, ...sheet.current.querySelectorAll<HTMLElement>("a[href]")];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at + 1) % stops.length;
      event.preventDefault();
      stops[next]?.focus();
    };
    const wide = window.matchMedia("(min-width: 821px)");
    const closeOnWide = () => wide.matches && setSheetOpen(false);
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", closeOnWide);
    return () => {
      document.removeEventListener("keydown", onKey);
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
              {GET_PAID.map((item) => (
                <Link
                  key={item.id}
                  prefetch={false}
                  href={docsPath(item.link.slug)}
                  className="menu-item rich"
                  onClick={() => setMenuOpen(false)}
                >
                  <item.icon aria-hidden="true" />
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
          <Link
            prefetch={false}
            href={APP_ROUTES.signIn}
            className="btn btn-primary nav-cta hide-sm"
          >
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
            <span className="burger" aria-hidden="true" />
          </button>
        </nav>
      </NavBar>
      <nav ref={sheet} id="site-sheet" className="sheet" aria-label="Mobile">
        <div className="sheet-links">
          <p className="sheet-label">Get paid</p>
          <ul>
            {GET_PAID.map((item, i) => (
              <li key={item.id} style={{ "--i": i } as CSSProperties}>
                <Link
                  prefetch={false}
                  href={docsPath(item.link.slug)}
                  onClick={() => setSheetOpen(false)}
                >
                  <item.icon aria-hidden="true" />
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="sheet-more">
            {NAV_LINKS.map((link, i) => (
              <li key={link.href} style={{ "--i": GET_PAID.length + i } as CSSProperties}>
                <Link prefetch={false} href={link.href} onClick={() => setSheetOpen(false)}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="sheet-actions">
          <Link
            prefetch={false}
            href={APP_ROUTES.signIn}
            className="btn btn-primary btn-lg btn-block"
            onClick={() => setSheetOpen(false)}
          >
            Create account
          </Link>
          <Link
            prefetch={false}
            href={APP_ROUTES.signIn}
            className="btn btn-lg btn-block"
            onClick={() => setSheetOpen(false)}
          >
            Sign in
          </Link>
        </div>
      </nav>
    </div>
  );
}
