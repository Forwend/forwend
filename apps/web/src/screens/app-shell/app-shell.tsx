"use client";

import { Button, ToastProvider } from "@forwend/ui-web";
import { usePrivy } from "@privy-io/react-auth";
import { skipToken } from "@reduxjs/toolkit/query";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { PaymentToasts } from "@/features/activity/components/payment-toasts";
import { AccountRows } from "@/features/auth/components/account-menu";
import { AUTH_COPY } from "@/features/auth/constants/auth-copy";
import { loginEmail, passkeyIds } from "@/features/auth/lib/privy-user";
import { useGetBalancesQuery } from "@/features/balances/api/balances-api";
import { BALANCES_QUERY } from "@/features/balances/constants/balances";
import { balancesFailed } from "@/features/balances/lib/balances";
import { rememberReturnPage, takeReturnPage } from "@/features/onboarding/lib/onboarding";
import { useSignUpQuery } from "@/features/profiles/api/profiles-api";
import { RecordMissing } from "@/features/profiles/components/record-missing";
import { PERMISSIONS, PROFILE_KINDS, ROLES } from "@/features/profiles/constants/profile";
import { AppSessionContext } from "@/features/profiles/hooks/use-app-session";
import {
  chosenProfile,
  readChosenProfileId,
  saveChosenProfileId,
} from "@/features/profiles/lib/chosen-profile";
import { can } from "@/features/profiles/lib/profile";
import type { AppSession } from "@/features/profiles/types/app-session";
import type { Profile } from "@/features/profiles/types/profile";
import { SEND_MODES } from "@/features/send/constants/send";
import { transferTargets } from "@/features/send/lib/send";
import type { SendMode } from "@/features/send/types/send";
import { WaitingStoreProvider } from "@/providers/waiting-store-provider";
import { AppHeader } from "@/screens/app-shell/app-header";
import { AppSidebar } from "@/screens/app-shell/app-sidebar";
import { useCollapsedSidebar } from "@/screens/app-shell/hooks/use-collapsed-sidebar";
import { clearShellOutline, useShellOutline } from "@/screens/app-shell/hooks/use-shell-outline";
import { firstPage, pageAllowed, recordAt } from "@/screens/app-shell/lib/app-nav";
import { PhoneTabBar } from "@/screens/app-shell/phone-tab-bar";
import type { ShellOutline } from "@/screens/app-shell/types/shell-outline";
import { useRetryUnreachable, useServerUnreachable } from "@/shared/api/server-reach";
import { ServerStrip } from "@/shared/components/server-strip";
import { APP_ROUTES } from "@/shared/config/routes";
import { useKeyboardRoom } from "@/shared/hooks/use-keyboard-room";

const FirstRun = dynamic(
  () => import("@/features/onboarding/components/first-run").then((m) => m.FirstRun),
  { ssr: false },
);
const ProfileSheet = dynamic(
  () => import("@/features/profiles/components/profile-sheet").then((m) => m.ProfileSheet),
  { ssr: false },
);
const ReceiveSheet = dynamic(
  () => import("@/features/receive/components/receive-sheet").then((m) => m.ReceiveSheet),
  { ssr: false },
);
const SendSheet = dynamic(
  () => import("@/features/send/components/send-sheet").then((m) => m.SendSheet),
  { ssr: false },
);
const CommandMenu = dynamic(
  () => import("@/screens/app-shell/command-menu").then((m) => m.CommandMenu),
  { ssr: false },
);

// Before this browser has saved an outline, and on the server: a new account's own profile. Its menu stays hidden.
const NEW_ACCOUNT: ShellOutline = {
  kind: PROFILE_KINDS.personal,
  role: ROLES.owner,
  permissions: Object.values(PERMISSIONS),
  livemode: true,
  transfers: false,
};

const SHELL_COPY = {
  loading: "Loading your profiles",
  loadFailed: "We could not load your profiles. Try again, or sign out and sign in again.",
  retry: "Try again",
  skip: "Skip to content",
} as const;

// Signs up on the first visit (POST /v1/me), then frames the chosen profile's page.
export function AppShell({ children }: Readonly<{ children: ReactNode }>) {
  const { ready, authenticated, logout, user } = usePrivy();
  const router = useRouter();
  const pathname = usePathname();
  const me = useSignUpQuery(ready && authenticated ? undefined : skipToken);
  const profiles = me.currentData?.profiles ?? null;
  const userId = user?.id;
  // Read while the profiles load, so the remembered profile is the first one shown.
  const savedId = useMemo(() => (userId ? readChosenProfileId(userId) : null), [userId]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [receiving, setReceiving] = useState(false);
  const [sending, setSending] = useState<SendMode | null>(null);
  const [searching, setSearching] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsedSidebar();
  const active = profiles ? chosenProfile(profiles, activeId ?? savedId) : undefined;
  const money = active ? can(active, PERMISSIONS.moneyRead) : false;
  const moves = active ? can(active, PERMISSIONS.moneyMove) : false;
  const transfers =
    moves && active && profiles ? transferTargets(profiles, active).length > 0 : false;
  const balances = useGetBalancesQuery(
    active && money && (receiving || sending) ? active.profileId : skipToken,
    BALANCES_QUERY,
  );
  useKeyboardRoom();
  const down = useServerUnreachable();
  useRetryUnreachable(down);

  const rememberProfile = useCallback(
    (profileId: string) => {
      setActiveId(profileId);
      if (userId) saveChosenProfileId(userId, profileId);
    },
    [userId],
  );
  const switchProfile = useCallback(
    (profileId: string, href: string = APP_ROUTES.home) => {
      rememberProfile(profileId);
      router.push(href);
    },
    [rememberProfile, router],
  );

  // setupOpen keeps a first run open past onboardedAt until its finish step is left.
  const onboarded = me.currentData ? me.currentData.onboardedAt !== null : null;
  const [setupOpen, setSetupOpen] = useState(false);
  const firstRun = onboarded === null ? null : !onboarded || setupOpen;
  const onOnboarding = pathname === APP_ROUTES.onboarding;
  useEffect(() => {
    if (onboarded === false && onOnboarding) setSetupOpen(true);
  }, [onboarded, onOnboarding]);
  useEffect(() => {
    if (firstRun && !onOnboarding) {
      rememberReturnPage(pathname + window.location.search);
      router.replace(APP_ROUTES.onboarding);
    } else if (firstRun === false && onOnboarding) {
      router.replace(takeReturnPage());
    }
  }, [firstRun, onOnboarding, pathname, router]);

  useEffect(() => {
    if (ready && !authenticated) router.replace(APP_ROUTES.signIn);
  }, [ready, authenticated, router]);

  const allowed = !active || pageAllowed(active, pathname);
  // A record the role can't read here may be in another of the person's profiles.
  const record = allowed ? null : recordAt(pathname);
  const leaves = !allowed && !record;
  useEffect(() => {
    if (active && leaves) router.replace(firstPage(active));
  }, [active, leaves, router]);

  const signOut = useCallback(async () => {
    clearShellOutline();
    await logout();
    router.replace(APP_ROUTES.signIn);
  }, [logout, router]);

  const openSearch = useCallback(() => setSearching(true), []);
  const openProfiles = useCallback(() => setChoosing(true), []);
  const closeSend = useCallback((next: boolean) => {
    if (!next) setSending(null);
  }, []);

  const session = useMemo<AppSession | null>(
    () =>
      profiles && active
        ? {
            profile: active,
            profiles,
            chooseProfile: switchProfile,
            openReceive: () => setReceiving(true),
            openSend: moves ? () => setSending(SEND_MODES.send) : null,
            openTransfer: transfers ? () => setSending(SEND_MODES.transfer) : null,
            openRequest: () => router.push(APP_ROUTES.newInvoice),
            signOut,
          }
        : null,
    [profiles, active, moves, transfers, switchProfile, router, signOut],
  );

  const live =
    ready && authenticated && firstRun === onOnboarding && !leaves && profiles ? session : null;
  // Keep ⌘K active before CommandMenu loads so the first press opens it immediately.
  useEffect(() => {
    if (!live || firstRun) return;
    const onKey = (event: KeyboardEvent) => {
      // Browser autofill sends keydown events with no key.
      if (event.key?.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setSearching((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, firstRun]);
  const outline = useShellOutline(
    live
      ? {
          kind: live.profile.kind,
          role: live.profile.role,
          permissions: live.profile.permissions,
          livemode: live.profile.livemode,
          transfers,
        }
      : null,
  );
  // The stand-in session while the profiles load: the saved outline, with no name or wallet and actions that do
  // nothing. The shell and the page draw from it; the page's requests wait in WaitingStoreProvider.
  const placeholder = useMemo<AppSession>(() => {
    const { transfers: moveBetween, ...shape } = outline ?? NEW_ACCOUNT;
    const profile: Profile = { ...shape, profileId: "", name: null, walletAddress: null };
    const nothing = () => {};
    return {
      profile,
      profiles: [profile],
      chooseProfile: nothing,
      openReceive: nothing,
      openSend: can(profile, PERMISSIONS.moneyMove) ? nothing : null,
      openTransfer: moveBetween ? nothing : null,
      openRequest: nothing,
      signOut,
    };
  }, [outline, signOut]);

  // Every user has a personal profile, so none is an error, not loading.
  if (me.isError || (profiles && !active)) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-4">
        <div role="alert" className="flex flex-col items-center gap-4 text-center">
          <p className="text-ink">{SHELL_COPY.loadFailed}</p>
          <div className="flex gap-2">
            <Button onClick={() => void me.refetch()}>{SHELL_COPY.retry}</Button>
            <Button variant="ghost" onClick={signOut}>
              {AUTH_COPY.signOut}
            </Button>
          </div>
        </div>
      </main>
    );
  }

  if (live && firstRun) {
    return (
      <FirstRun
        profiles={live.profiles}
        email={loginEmail(user) ?? ""}
        passkeyLinked={passkeyIds(user).length > 0}
        onSignOut={() => void signOut()}
        // The address check above then leaves for href.
        onFinish={(profile, href) => {
          rememberProfile(profile.profileId);
          rememberReturnPage(href);
          setSetupOpen(false);
        }}
      />
    );
  }

  // Also in the gap after sign out: the shell never shows a signed-out visitor anyone's data.
  const shown = live ?? placeholder;
  const email = loginEmail(user) ?? AUTH_COPY.signedIn;
  return (
    // Phones: toasts sit above the tab bar, its border and the safe area.
    <ToastProvider className="max-lg:bottom-[calc(5rem+1px+env(safe-area-inset-bottom)+1rem)] phone:bottom-[calc(var(--fw-phone-foot)+var(--fw-phone-action)+0.75rem)]">
      <WaitingStoreProvider waiting={!live}>
        <AppSessionContext value={shown}>
          <div className="min-h-dvh bg-bg">
            <a
              href="#app-content"
              className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[var(--fw-z-toast)] focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-on-primary"
            >
              {SHELL_COPY.skip}
            </a>
            {live ? null : (
              <p role="status" className="sr-only">
                {SHELL_COPY.loading}
              </p>
            )}
            {live && money ? (
              <PaymentToasts profileId={live.profile.profileId} livemode={live.profile.livemode} />
            ) : null}
            <AppSidebar
              pathname={pathname}
              email={email}
              collapsed={collapsed}
              pending={!live}
              menu={Boolean(live || outline)}
            />
            <div className={`min-w-0 ${collapsed ? "lg:pl-16" : "lg:pl-64"}`}>
              <AppHeader
                pathname={pathname}
                email={email}
                onSearch={openSearch}
                onProfiles={openProfiles}
                collapsed={collapsed}
                onToggleCollapsed={toggleCollapsed}
                pending={!live}
                named={Boolean(live || outline)}
              />
              {down ? (
                // Over an open editor, which covers the header, it sits at the foot of the screen.
                <ServerStrip className="sticky phone:top-[calc(3.75rem+env(safe-area-inset-top,0px))] top-[calc(4rem+env(safe-area-inset-top,0px))] z-[var(--fw-z-nav)] rounded-none lg:[body:has([data-editor])_&]:fixed lg:[body:has([data-editor])_&]:inset-x-0 lg:[body:has([data-editor])_&]:top-auto lg:[body:has([data-editor])_&]:bottom-0 lg:[body:has([data-editor])_&]:z-[var(--fw-z-overlay)]" />
              ) : null}
              {/* Inert until the real profile is in: the page then starts over, so a key or press now would be lost. */}
              <main
                id="app-content"
                tabIndex={-1}
                inert={!live}
                aria-busy={!live || undefined}
                // A page that is only an empty or error state fills the screen under the header.
                className="fw-safe-x pt-6 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] outline-none phone:pt-3 phone:pb-[calc(var(--fw-phone-foot)+var(--fw-phone-action)+2rem)] max-sm:[body:has([data-phone-flow])_&]:pt-0 has-[[data-page-empty]]:flex has-[[data-page-empty]]:min-h-[calc(100dvh-4rem-env(safe-area-inset-top,0px))] has-[[data-page-empty]]:flex-col sm:pt-8 lg:pb-10 [&_*:has([data-page-empty])]:grow"
              >
                {live ? (
                  <Fragment key="live">
                    {record ? <RecordMissing {...record} /> : children}
                  </Fragment>
                ) : outline && pageAllowed(placeholder.profile, pathname) ? (
                  <Fragment key="placeholder">{children}</Fragment>
                ) : null}
              </main>
            </div>
            <PhoneTabBar pathname={pathname} onProfiles={openProfiles} pending={!live} />
            {live && choosing ? (
              <ProfileSheet
                profiles={live.profiles}
                active={live.profile}
                onSwitch={switchProfile}
                open={choosing}
                onOpenChange={setChoosing}
              >
                <AccountRows email={email} onSignOut={() => void signOut()} />
              </ProfileSheet>
            ) : null}
            {live && receiving ? (
              <ReceiveSheet
                open={receiving}
                onOpenChange={setReceiving}
                address={live.profile.walletAddress}
                balances={balances.currentData ?? null}
                failed={balancesFailed(balances)}
                onRetry={balances.refetch}
              />
            ) : null}
            {live && sending !== null ? (
              <SendSheet
                open
                mode={sending}
                onOpenChange={closeSend}
                profile={live.profile}
                profiles={live.profiles}
                balances={balances.currentData ?? null}
                failed={balancesFailed(balances)}
                onRetry={balances.refetch}
                onSent={() => {
                  if (!balances.isUninitialized) balances.refetch();
                }}
              />
            ) : null}
            {live && searching ? (
              <CommandMenu open={searching} onOpenChange={setSearching} />
            ) : null}
          </div>
        </AppSessionContext>
      </WaitingStoreProvider>
    </ToastProvider>
  );
}
