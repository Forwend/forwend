import { DESKTOP_QUERY } from "@/shared/config/breakpoints";
import { useMediaQuery } from "@/shared/hooks/use-media-query";

/** True from the desktop width; true on the server, so a phone's first render after hydration may differ. */
export function useDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY, true);
}
