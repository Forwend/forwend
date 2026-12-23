import { Skeleton } from "@forwend/ui-web";
import { PHONE_ACTION } from "@/shared/constants/phone-action";

/** The button at a phone's foot while its page loads. */
export function PhoneActionSkeleton() {
  return (
    <div aria-hidden data-phone-action className={`hidden ${PHONE_ACTION}`}>
      <Skeleton className="h-14 flex-1" />
    </div>
  );
}
