"use client";

import { useEffect, useRef } from "react";
import { drawTerrain, drawTopo, TERRAIN_STEPS, type TerrainStep } from "./lib/art";

interface ArtCanvasProps {
  kind: "topo" | "terrain";
  seed: number;
  levels?: number;
}

/** Reads a color variable as the browser resolves it, so the canvas gets a plain color string. */
function resolveColor(host: Element, value: string): string {
  const probe = document.createElement("span");
  probe.style.color = value;
  host.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

export function ArtCanvas({ kind, seed, levels = 18 }: ArtCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const host = canvas?.parentElement;
    if (!canvas || !ctx || !host) return;
    let timer = 0;
    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (kind === "topo") {
        drawTopo(ctx, w, h, { seed, levels, color: resolveColor(host, "var(--topo)") });
        return;
      }
      const ramp = new Map(TERRAIN_STEPS.map((s) => [s, resolveColor(host, `var(--a-${s})`)]));
      drawTerrain(ctx, w, h, seed, (step: TerrainStep) => ramp.get(step) ?? "");
    };
    draw();
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, 150);
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [kind, seed, levels]);

  return <canvas ref={ref} />;
}
