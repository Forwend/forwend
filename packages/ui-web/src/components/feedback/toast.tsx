"use client";

import { DURATION_MS } from "@forwend/design-tokens";
import { AlertTriangle, Bell, Check, CircleAlert, Info, X } from "lucide-react";
import {
  type CSSProperties,
  createContext,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cx } from "../../lib/cx";
import { TONE_CLASSES, TONES, type Tone } from "../../lib/tone";
import { IconButton } from "../buttons/icon-button";

export const TOAST_MS = 5_000;
const MAX_TOASTS = 3;
const STACK_GAP = 8;
const COLLAPSED_OFFSET = 10;
const SWIPE_THRESHOLD = 44;
const SWIPE_MIN_DX = 16;
const SWIPE_VELOCITY = 0.11;
const EXIT_MS = DURATION_MS.base;

const TONE_ICONS: Record<Tone, typeof Check> = {
  neutral: Bell,
  accent: Info,
  success: Check,
  warning: AlertTriangle,
  danger: CircleAlert,
  info: Info,
};

export interface ToastProps {
  tone?: Tone;
  title: string;
  description?: string;
  onClose?: () => void;
  closeLabel?: string;
}

export function Toast({
  tone = TONES.neutral,
  title,
  description,
  onClose,
  closeLabel = "Close",
}: ToastProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <div className="flex w-full max-w-sm items-start gap-2.5 rounded-lg border border-line bg-surface px-3.5 py-3 shadow-lg">
      <span
        aria-hidden
        className={cx(
          "mt-0.5 grid size-5 shrink-0 place-items-center rounded-pill border",
          TONE_CLASSES[tone],
        )}
      >
        <Icon className="size-3" strokeWidth={2.25} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug text-ink">{title}</span>
        {description ? (
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
        ) : null}
      </span>
      {onClose ? (
        <IconButton label={closeLabel} onClick={onClose} className="-my-1 -mr-1.5 shrink-0">
          <X aria-hidden className="size-[var(--fw-icon-sm)]" />
        </IconButton>
      ) : null}
    </div>
  );
}

export type ToastMessage = Pick<ToastProps, "tone" | "title" | "description">;

interface StoredToast extends ToastMessage {
  id: number;
  closing?: boolean;
  swiped?: boolean;
  exitIndex?: number;
  exitOffset?: number;
}

const ShowToast = createContext<((toast: ToastMessage) => void) | null>(null);

export function useToast() {
  const show = useContext(ShowToast);
  if (!show) throw new Error("useToast is used outside a ToastProvider");
  return show;
}

export interface ToastProviderProps {
  children: ReactNode;
  className?: string;
}

export function ToastProvider({ children, className }: ToastProviderProps) {
  const [toasts, setToasts] = useState<StoredToast[]>([]);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const lastId = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  const positionsRef = useRef<Record<number, { index: number; offset: number }>>({});
  const expanded = hovered || focused;

  // A toast must not run out while the tab is in the background and nobody can read it.
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Newest toast sits at index 0; the same message replaces itself and resets its timer.
  const show = useCallback((toast: ToastMessage) => {
    lastId.current += 1;
    const id = lastId.current;
    setToasts((shown) => {
      const closing = shown.filter((old) => old.closing);
      const active = [
        { ...toast, id },
        ...shown.filter(
          (old) =>
            !old.closing &&
            (old.title !== toast.title ||
              old.description !== toast.description ||
              old.tone !== toast.tone),
        ),
      ].slice(0, MAX_TOASTS + 1);
      return [...active, ...closing];
    });
  }, []);

  const dismiss = useCallback((id: number, swiped = false) => {
    const pos = positionsRef.current[id];
    setToasts((shown) =>
      shown.map((t) =>
        t.id === id && !t.closing
          ? {
              ...t,
              closing: true,
              swiped,
              exitIndex: pos?.index ?? 0,
              exitOffset: pos?.offset ?? 0,
            }
          : t,
      ),
    );
  }, []);

  const remove = useCallback((id: number) => {
    setToasts((shown) => shown.filter((t) => t.id !== id));
  }, []);

  const measure = useCallback((id: number, height: number) => {
    setHeights((prev) => (prev[id] === height ? prev : { ...prev, [id]: height }));
  }, []);

  const active = toasts.filter((t) => !t.closing);
  const frontHeight = active[0] ? (heights[active[0].id] ?? 60) : 60;
  const positions: Record<number, { index: number; offset: number }> = {};
  let cursor = 0;
  for (let i = 0; i < active.length; i++) {
    const t = active[i];
    if (!t) continue;
    positions[t.id] = { index: i, offset: cursor };
    cursor += (heights[t.id] ?? 60) + STACK_GAP;
  }

  useLayoutEffect(() => {
    positionsRef.current = positions;
  });

  useEffect(() => {
    const allClosing = toasts.every((t) => t.closing);
    if (allClosing) setHovered(false);
    // Dismissing a focused toast marks it inert or unmounts it without firing blur on the section.
    const focusedEl = document.activeElement;
    if (
      allClosing ||
      !sectionRef.current?.contains(focusedEl) ||
      focusedEl?.closest("[data-closing]")
    ) {
      setFocused(false);
    }
    const live = new Set(toasts.map((t) => t.id));
    setHeights((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((k) => live.has(Number(k)))) return prev;
      const next: Record<number, number> = {};
      for (const k of keys) {
        const id = Number(k);
        if (live.has(id) && prev[id] !== undefined) next[id] = prev[id];
      }
      return next;
    });
  }, [toasts]);

  return (
    <ShowToast.Provider value={show}>
      {children}
      <section
        ref={sectionRef}
        aria-label="Notifications"
        onPointerEnter={(event) => {
          if (event.pointerType !== "touch") setHovered(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") setHovered(false);
        }}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        className={cx(
          "pointer-events-none fixed inset-x-4 bottom-4 z-[var(--fw-z-toast)] [--fw-toast-dir:-1] sm:left-auto sm:w-sm lg:top-4 lg:bottom-auto lg:[--fw-toast-dir:1]",
          className,
        )}
      >
        <ol aria-live="polite" className="relative h-0 w-full">
          {toasts.map((item) => {
            const pos = item.closing
              ? { index: item.exitIndex ?? 0, offset: item.exitOffset ?? 0 }
              : (positions[item.id] ?? { index: 0, offset: 0 });
            return (
              <TimedToast
                key={item.id}
                item={item}
                index={pos.index}
                offset={pos.offset}
                frontHeight={frontHeight}
                ownHeight={heights[item.id] ?? 60}
                expanded={expanded}
                paused={expanded || hidden}
                onMeasure={measure}
                onDismiss={dismiss}
                onRemove={remove}
              />
            );
          })}
        </ol>
      </section>
    </ShowToast.Provider>
  );
}

function TimedToast({
  item,
  index,
  offset,
  frontHeight,
  ownHeight,
  expanded,
  paused,
  onMeasure,
  onDismiss,
  onRemove,
}: {
  item: StoredToast;
  index: number;
  offset: number;
  frontHeight: number;
  ownHeight: number;
  expanded: boolean;
  paused: boolean;
  onMeasure: (id: number, height: number) => void;
  onDismiss: (id: number, swiped?: boolean) => void;
  onRemove: (id: number) => void;
}) {
  const { id, closing = false, swiped = false, exitIndex: _i, exitOffset: _o, ...toast } = item;
  const [mounted, setMounted] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const left = useRef(TOAST_MS);
  const dragStart = useRef<{ x: number; at: number } | null>(null);
  const itemRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useLayoutEffect(() => {
    const el = itemRef.current;
    if (!el) return;
    // offsetHeight ignores CSS transform scale so initial scale(0.96) never shrinks stack gaps.
    const report = () => onMeasure(id, el.offsetHeight);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, onMeasure]);

  useEffect(() => {
    if (paused || dragging || closing) return;
    const started = Date.now();
    const timer = setTimeout(() => onDismiss(id), Math.max(0, left.current));
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [id, paused, dragging, closing, onDismiss]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => onRemove(id), EXIT_MS + 40);
    return () => clearTimeout(timer);
  }, [id, closing, onRemove]);

  const onPointerDown = (event: PointerEvent<HTMLLIElement>) => {
    if (closing || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button, a")) return;
    dragStart.current = { x: event.clientX, at: Date.now() };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLLIElement>) => {
    if (!dragStart.current) return;
    const dx = event.clientX - dragStart.current.x;
    // Allow swiping right freely; add gentle friction if pulled left.
    setDragX(dx > 0 ? dx : dx * 0.2);
  };

  const releaseDrag = (event: PointerEvent<HTMLLIElement>) => {
    const start = dragStart.current;
    if (!start) return null;
    dragStart.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    return start;
  };

  const cancelDrag = (event: PointerEvent<HTMLLIElement>) => {
    if (releaseDrag(event)) setDragX(0);
  };

  const endDrag = (event: PointerEvent<HTMLLIElement>) => {
    const start = releaseDrag(event);
    if (!start) return;
    const dx = event.clientX - start.x;
    const dt = Math.max(1, Date.now() - start.at);
    const velocity = dx / dt;
    if (dx >= SWIPE_THRESHOLD || (dx > SWIPE_MIN_DX && velocity > SWIPE_VELOCITY)) {
      onDismiss(id, true);
    } else {
      setDragX(0);
    }
  };

  const hiddenDepth = index >= MAX_TOASTS;
  const scale = expanded ? 1 : Math.max(0.88, 1 - index * 0.05);
  const stackY = expanded
    ? offset
    : index === 0
      ? 0
      : Math.max(0, frontHeight - ownHeight * scale) + index * COLLAPSED_OFFSET;
  const baseOpacity = hiddenDepth ? 0 : expanded ? 1 : Math.max(0.7, 1 - index * 0.14);

  const transform = !mounted
    ? "translate3d(0, calc(var(--fw-toast-dir) * -100%), 0) scale(0.96)"
    : closing
      ? swiped
        ? `translate3d(calc(${Math.max(dragX, 0)}px + 100%), calc(var(--fw-toast-dir) * ${stackY}px), 0) scale(${scale})`
        : `translate3d(0, calc(var(--fw-toast-dir) * ${stackY - 16}px), 0) scale(0.95)`
      : `translate3d(${dragX}px, calc(var(--fw-toast-dir) * ${stackY}px), 0) scale(${scale})`;

  const style: CSSProperties = {
    transform,
    opacity: !mounted || closing ? 0 : dragging ? Math.max(0.35, 1 - dragX / 220) : baseOpacity,
    zIndex: closing ? MAX_TOASTS - index : MAX_TOASTS - index + 1,
    transitionProperty: dragging ? "none" : "transform, opacity",
    transitionDuration: closing ? "var(--fw-duration-base)" : "var(--fw-duration-slow)",
    transitionTimingFunction: "var(--fw-ease-out)",
  };

  return (
    <li
      ref={itemRef}
      style={style}
      inert={closing || hiddenDepth}
      aria-hidden={closing || hiddenDepth || undefined}
      data-closing={closing || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={cancelDrag}
      className={cx(
        "pointer-events-auto absolute inset-x-0 bottom-0 origin-bottom select-none touch-pan-y will-change-transform lg:top-0 lg:bottom-auto lg:origin-top",
        // Bridge the vertical gap between expanded toasts so hover never flickers.
        expanded
          ? "after:absolute after:inset-x-0 after:-bottom-2 after:h-2 lg:after:-top-2 lg:after:bottom-auto"
          : "",
        closing || hiddenDepth ? "pointer-events-none" : "",
      )}
    >
      <Toast {...toast} onClose={() => onDismiss(id)} closeLabel="Close notification" />
    </li>
  );
}
