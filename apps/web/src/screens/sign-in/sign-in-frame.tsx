import "./sign-in.css";
import type { ReactNode } from "react";
import { ArtCanvas } from "@/screens/landing/art-canvas";
import { NavBar } from "@/screens/landing/site-nav";
import { SiteRoot } from "@/screens/landing/site-root";

/** The landing's bar with only the logo, in the same place; the form centered over quiet art, mountains at the foot. */
export function SignInFrame({ children }: { children: ReactNode }) {
  return (
    <SiteRoot className="sign-in">
      <div className="sign-in-sky" aria-hidden="true">
        <ArtCanvas kind="topo" seed={4} />
      </div>
      <NavBar className="at-top plain" />
      <main className="sign-in-main">
        <div className="app-ui mx-auto w-full max-w-sm">{children}</div>
      </main>
      <div className="sign-in-land" aria-hidden="true">
        <ArtCanvas kind="range" seed={7} />
      </div>
    </SiteRoot>
  );
}
