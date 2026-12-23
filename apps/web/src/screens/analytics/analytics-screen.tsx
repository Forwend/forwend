"use client";

import { EmptyState, SegmentedControl, SelectMenu, Skeleton } from "@forwend/ui-web";
import { ChartLine, Layers, Store, UserRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useGetAnalyticsQuery } from "@/features/analytics/api/analytics-api";
import { PhoneVolume } from "@/features/analytics/components/phone-volume";
import { VolumeCard } from "@/features/analytics/components/volume-card";
import {
  ALL_PROFILES,
  ANALYTICS_PARAMS,
  ANALYTICS_RANGE_OPTIONS,
  ANALYTICS_RANGES,
  DEFAULT_ANALYTICS_RANGE,
} from "@/features/analytics/constants/analytics";
import { ANALYTICS_COPY as COPY } from "@/features/analytics/constants/analytics-copy";
import { analyticsHref } from "@/features/analytics/lib/analytics";
import { PERMISSIONS, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can, profileLabel } from "@/features/profiles/lib/profile";
import { useListStoresQuery } from "@/features/stores/api/stores-api";
import { Breakdowns } from "@/screens/analytics/breakdowns";
import { LoadError } from "@/shared/components/load-error";
import { PageTitle } from "@/shared/components/page-title";
import { SLOW_LIVE_QUERY } from "@/shared/config/refresh";
import { setParam } from "@/shared/lib/url-params";

const RANGES = Object.values(ANALYTICS_RANGES);

/** All profiles, then one profile, then one store: rows lead down, the View menu and Back lead up. */
export function AnalyticsScreen() {
  const { profile, profiles, chooseProfile } = useAppSession();
  const router = useRouter();
  const params = useSearchParams();
  const range =
    RANGES.find((r) => r === params.get(ANALYTICS_PARAMS.range)) ?? DEFAULT_ANALYTICS_RANGE;
  const waiting = profile.profileId === "";
  // Test money never adds to real money, so All profiles holds one mode.
  const readable = profiles.filter(
    (p) => p.livemode === profile.livemode && can(p, PERMISSIONS.invoicesRead),
  );
  const all = readable.length > 1 && params.get(ANALYTICS_PARAMS.scope) === ALL_PROFILES;
  const withStores =
    profile.kind === PROFILE_KINDS.merchant && can(profile, PERMISSIONS.storesRead);
  const storeList = useListStoresQuery(profile.profileId, { skip: !withStores });
  const stores = (withStores && storeList.currentData) || [];
  const asked = (!all && withStores && params.get(ANALYTICS_PARAMS.storeId)) || undefined;
  // A store that is gone or out of reach shows the profile, not an empty page.
  const listed = stores.some((s) => s.storeId === asked);
  const storeId = storeList.currentData && !listed ? undefined : asked;
  // Until the store has its name, its figures would show under the profile's.
  const unnamed = !!asked && !storeList.currentData;

  const report = useGetAnalyticsQuery(
    {
      scope: all ? { livemode: profile.livemode } : { profileId: profile.profileId, storeId },
      range,
    },
    { ...SLOW_LIVE_QUERY, refetchOnMountOrArgChange: true },
  );
  const { currentData, data } = report;
  const storesFailed = unnamed && storeList.isError;
  const failed = (report.isError && !currentData) || storesFailed;
  const retry = () => {
    void report.refetch();
    if (storesFailed) void storeList.refetch();
  };

  const openProfile = (profileId: string) => chooseProfile(profileId, analyticsHref(range));
  const views = [
    ...(readable.length > 1
      ? [{ value: ALL_PROFILES, label: COPY.allProfiles, icon: Layers }]
      : []),
    ...readable.flatMap((p) => [
      { value: p.profileId, label: profileLabel(p), icon: UserRound },
      ...(p.profileId === profile.profileId && (stores.length > 1 || storeId)
        ? stores.map((s) => ({ value: s.storeId, label: s.name, icon: Store, nested: true }))
        : []),
    ]),
  ];
  const setView = (value: string) => {
    if (value === ALL_PROFILES) router.push(analyticsHref(range, { all: true }));
    else if (readable.some((p) => p.profileId === value)) openProfile(value);
    else router.push(analyticsHref(range, { storeId: value }));
  };

  const empty =
    data &&
    data.figures.payments === 0 &&
    data.figures.started === 0 &&
    data.change.payments === null;

  const periods = (className: string) => (
    <SegmentedControl
      label={COPY.range}
      options={ANALYTICS_RANGE_OPTIONS}
      value={range}
      onValueChange={(next) =>
        setParam(ANALYTICS_PARAMS.range, next === DEFAULT_ANALYTICS_RANGE ? "" : next)
      }
      className={className}
    />
  );
  return (
    <div className="flex flex-col gap-4 phone:gap-0">
      <PageTitle>{COPY.title}</PageTitle>
      <div className="flex flex-col gap-3 phone:min-h-11 phone:flex-row phone:items-center phone:justify-between sm:flex-row sm:items-center">
        <span aria-hidden className="hidden text-sm text-muted phone:block">
          {COPY.volume}
        </span>
        {waiting || (unnamed && !storesFailed) ? (
          <Skeleton className="h-10 w-full phone:h-5 phone:w-36 sm:w-56" />
        ) : views.length > 1 ? (
          <SelectMenu
            label={COPY.view}
            options={views}
            value={all ? ALL_PROFILES : listed && storeId ? storeId : profile.profileId}
            onValueChange={setView}
            className="min-w-0 justify-start max-sm:w-full phone:-mr-1 phone:h-11 phone:w-auto phone:gap-1 phone:border-0 phone:bg-transparent phone:px-1 phone:text-sm phone:font-normal [&>svg:last-child]:ml-auto phone:[&>svg:first-child]:hidden"
          />
        ) : null}
        {periods("phone:hidden max-sm:w-full sm:ml-auto")}
      </div>
      {failed ? (
        <LoadError
          page
          message={COPY.failed}
          onRetry={retry}
          retrying={report.isFetching || storeList.isFetching}
        />
      ) : (
        <>
          {report.isError ? (
            <LoadError
              inline
              message={COPY.stale}
              onRetry={() => void report.refetch()}
              retrying={report.isFetching}
            />
          ) : null}
          <div
            aria-busy={!currentData || undefined}
            className={`flex flex-col gap-4 phone:gap-6 transition-opacity duration-[var(--fw-duration-base)] ${data && !currentData ? "pointer-events-none opacity-60" : ""}`}
          >
            {empty ? (
              <>
                {periods("hidden w-full phone:flex")}
                <EmptyState
                  page
                  icon={ChartLine}
                  title={COPY.emptyTitle}
                  description={COPY.emptyHint}
                />
              </>
            ) : (
              <>
                <div className="hidden phone:block">
                  <PhoneVolume data={data} range={range} periods={periods("w-full")} />
                </div>
                <div className="phone:hidden">
                  <VolumeCard data={data} range={range} />
                </div>
                <Breakdowns
                  data={data}
                  range={range}
                  profiles={readable}
                  loadingAll={all}
                  loadingStores={!all && !storeId && stores.length > 1}
                  onProfile={openProfile}
                />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
