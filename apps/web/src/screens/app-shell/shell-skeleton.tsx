import { Skeleton } from "@forwend/ui-web";
import { EditorSkeleton } from "@/shared/components/step-form";

// Create and edit pages open as the editor, so they load in its shape.
const EDITOR_PATH = /^\/app\/(invoices|clients|stores|links|jobs)\/(new|[^/]+\/edit)$/;

export interface ShellSkeletonProps {
  pathname: string;
  collapsed: boolean;
  label: string;
}

/** The app's frame while sign-in and the profiles load, so the page fills in rather than appears. */
export function ShellSkeleton({ pathname, collapsed, label }: ShellSkeletonProps) {
  const status = (
    <p role="status" className="sr-only">
      {label}
    </p>
  );
  if (EDITOR_PATH.test(pathname)) {
    return (
      <div className="min-h-dvh bg-bg">
        {status}
        <EditorSkeleton />
      </div>
    );
  }
  return (
    <div aria-busy className="min-h-dvh bg-bg">
      {status}
      <div
        className={`fixed inset-y-0 left-0 hidden flex-col border-r border-line bg-surface lg:flex ${collapsed ? "w-16" : "w-64"}`}
      >
        <div className="flex h-16 items-center border-b border-line px-3">
          <Skeleton className={collapsed ? "mx-auto size-8" : "h-8 w-40"} />
        </div>
        <div className={`flex flex-col gap-2 py-6 ${collapsed ? "px-2" : "px-3"}`}>
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <Skeleton key={row} className="h-9 rounded-md" />
          ))}
        </div>
      </div>
      <div className={collapsed ? "lg:pl-16" : "lg:pl-64"}>
        <div className="flex h-16 items-center gap-3 border-b border-line fw-safe-x">
          <Skeleton className="h-10 flex-1 rounded-md lg:h-4 lg:max-w-48 lg:flex-none" />
          <span className="flex-1 max-lg:hidden" />
          <Skeleton className="h-10 w-72 rounded-md max-lg:hidden" />
        </div>
        <div className="flex flex-col gap-6 fw-safe-x pt-6 sm:pt-8">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-72 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
