"use client";

import { useEffect, useRef } from "react";
import { drawRange, drawTerrain, drawTopo, TERRAIN_STEPS, type TerrainStep } from "./lib/art";

// Ramp steps of the mountain range, far ridge to near.
const RANGE_STEPS = [200, 300, 400, 450] as const;

interface ArtCanvasProps {
  kind: "topo" | "terrain" | "range";
  seed: number;
  levels?: number;
}

// Canvas 2D addColorStop rejects unevaluated calc() inside oklch() on older Safari; one probe resolves all tokens.
function resolveColors(host: HTMLElement, names: readonly string[]): Record<string, string> {
  const probe = document.createElement("span");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  host.appendChild(probe);
  const out: Record<string, string> = {};
  try {
    const styles = getComputedStyle(probe);
    for (const name of names) {
      probe.style.color = `var(${name})`;
      out[name] = styles.color;
    }
  } finally {
    probe.remove();
  }
  return out;
}

function scheduleIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 200);
  return () => window.clearTimeout(id);
}

export function ArtCanvas({ kind, seed, levels = 18 }: ArtCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const host = canvas?.parentElement;
    if (!canvas || !ctx || !host) return;
    let resizeTimer = 0;
    let cancelIdle: (() => void) | null = null;
    let visible = false;
    let lastW = 0;
    let lastH = 0;

    const draw = () => {
      cancelIdle?.();
      cancelIdle = null;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h || (w === lastW && h === lastH)) return;
      lastW = w;
      lastH = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (kind === "range") {
        const names = [...RANGE_STEPS.map((step) => `--a-${step}`), "--bg"];
        const resolved = resolveColors(host, names);
        const colors = RANGE_STEPS.map((step) => resolved[`--a-${step}`] ?? "");
        drawRange(ctx, w, h, seed, colors, resolved["--bg"] ?? "");
        return;
      }
      if (kind === "topo") {
        const resolved = resolveColors(host, ["--topo"]);
        drawTopo(ctx, w, h, { seed, levels, color: resolved["--topo"] ?? "" });
        return;
      }
      const resolved = resolveColors(
        host,
        TERRAIN_STEPS.map((s) => `--a-${s}`),
      );
      const ramp = new Map(TERRAIN_STEPS.map((s) => [s, resolved[`--a-${s}`] ?? ""]));
      drawTerrain(ctx, w, h, seed, (step: TerrainStep) => ramp.get(step) ?? "");
    };

    const intersection = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting);
        if (!visible) return;
        // Layers hidden until scroll (e.g. hero-bg at opacity: 0) defer to idle so hero paint comes first.
        if (lastW === 0 && getComputedStyle(host).opacity === "0") {
          cancelIdle ??= scheduleIdle(draw);
        } else {
          draw();
        }
      },
      { rootMargin: "200px 0px" },
    );
    intersection.observe(canvas);

    const resize = new ResizeObserver(() => {
      if (!visible) return;
      if (canvas.clientWidth === lastW && canvas.clientHeight === lastH) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(draw, 150);
    });
    resize.observe(canvas);

    return () => {
      intersection.disconnect();
      resize.disconnect();
      window.clearTimeout(resizeTimer);
      cancelIdle?.();
    };
  }, [kind, seed, levels]);

  return <canvas ref={ref} />;
}
