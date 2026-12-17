// Generated art for the Sandstone landing: contour lines and layered ridges, drawn from the accent ramp.

const hash = (x: number, y: number, s: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

const vnoise = (x: number, y: number, s: number): number => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const e = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
};

const fbm = (x: number, y: number, s: number, octaves = 4): number => {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += amp * vnoise(x * freq, y * freq, s + i * 17);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return total / norm;
};

type Point = [number, number];

export interface TopoOptions {
  seed: number;
  levels: number;
  color: string;
  step?: number;
  scale?: number;
}

/** Contour lines: marching squares over warped noise. */
export function drawTopo(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  o: TopoOptions,
): void {
  const step = o.step ?? 7;
  const sc = o.scale ?? 0.0032;
  const cols = Math.ceil(w / step) + 1;
  const rows = Math.ceil(h / step) + 1;
  const field = new Float32Array(cols * rows);
  let lo = 1;
  let hi = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * step * sc;
      const y = j * step * sc;
      const v = fbm(
        x + 1.7 * fbm(x, y, o.seed, 3),
        y + 1.7 * fbm(x + 5.2, y + 1.3, o.seed, 3),
        o.seed,
        4,
      );
      field[j * cols + i] = v;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = o.color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const seg = (p: Point, q: Point) => {
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
  };
  for (let l = 1; l < o.levels; l++) {
    const t = lo + ((hi - lo) * l) / o.levels;
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = field[j * cols + i] ?? 0;
        const b = field[j * cols + i + 1] ?? 0;
        const c = field[(j + 1) * cols + i + 1] ?? 0;
        const e = field[(j + 1) * cols + i] ?? 0;
        const k = (a > t ? 8 : 0) | (b > t ? 4 : 0) | (c > t ? 2 : 0) | (e > t ? 1 : 0);
        if (k === 0 || k === 15) continue;
        const x = i * step;
        const y = j * step;
        const T: Point = [x + (step * (t - a)) / (b - a), y];
        const R: Point = [x + step, y + (step * (t - b)) / (c - b)];
        const B: Point = [x + (step * (t - e)) / (c - e), y + step];
        const L: Point = [x, y + (step * (t - a)) / (e - a)];
        if (k === 1 || k === 14) seg(L, B);
        else if (k === 2 || k === 13) seg(B, R);
        else if (k === 3 || k === 12) seg(L, R);
        else if (k === 4 || k === 11) seg(T, R);
        else if (k === 5) {
          seg(L, T);
          seg(B, R);
        } else if (k === 6 || k === 9) seg(T, B);
        else if (k === 7 || k === 8) seg(L, T);
        else {
          seg(L, B);
          seg(T, R);
        }
      }
    }
  }
  ctx.stroke();
}

/** Ramp steps the terrain reads; dusk tones keep white text above 3:1 on the sky and ridges. */
export const TERRAIN_STEPS = [450, 500, 600, 700, 800, 900] as const;
export type TerrainStep = (typeof TERRAIN_STEPS)[number];

const LAYERS = [
  { base: 0.6, amp: 0.1, peak: 0, fq: 2.2, light: 450, dark: 500, strata: 0.05, px: 0.5 },
  { base: 0.66, amp: 0.16, peak: 0.42, fq: 3.4, light: 500, dark: 700, strata: 0.1, px: 0.5 },
  { base: 0.74, amp: 0.14, peak: 0.12, fq: 4.2, light: 600, dark: 800, strata: 0.12, px: 0.18 },
  { base: 0.76, amp: 0.12, peak: 0.1, fq: 4.6, light: 600, dark: 800, strata: 0.12, px: 0.86 },
] as const;

/** Layered ridges with strata, a soft dune in front, a faint dome grid in the sky and grain. */
export function drawTerrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  c: (step: TerrainStep) => string,
): void {
  let g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, c(600));
  g.addColorStop(0.55, c(500));
  g.addColorStop(1, c(450));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,.16)";
  ctx.lineWidth = 1;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * w * 0.09, -h * 0.1);
    ctx.quadraticCurveTo(w / 2 + i * w * 0.16, h * 0.35, w / 2 + i * w * 0.3, h * 0.75);
    ctx.stroke();
  }
  for (let j = 1; j < 6; j++) {
    ctx.beginPath();
    ctx.ellipse(w / 2, -h * 0.25, w * 0.75, h * (0.12 + j * 0.13), 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();

  LAYERS.forEach((layer, li) => {
    const px = layer.px * w;
    const wid = w * 0.14;
    const ridge = (x: number) => {
      const n = fbm((x / w) * layer.fq + li * 9.1, li * 1.3, seed, 6);
      const pk =
        Math.exp(-(((x - px) / wid) ** 2)) * (0.75 + 0.5 * fbm((x / w) * 9, 2, seed + li, 3));
      return h * layer.base - (n - 0.35) * h * layer.amp * 1.8 - pk * h * layer.peak;
    };
    const pts: [number, number][] = [];
    for (let x = 0; x <= w + 4; x += 3) pts.push([x, ridge(x)]);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(w, h);
    ctx.closePath();
    const top = Math.min(...pts.map((p) => p[1]));
    g = ctx.createLinearGradient(px - wid, top, px + wid * 1.4, h);
    g.addColorStop(0, c(layer.light));
    g.addColorStop(0.6, c(layer.dark));
    g.addColorStop(1, c(layer.dark));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    for (let y = top; y < h; y += 5) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const yy = y + (fbm((x / w) * 6, (y / h) * 3 + li, seed + 5, 3) - 0.5) * 18;
        if (x) ctx.lineTo(x, yy);
        else ctx.moveTo(x, yy);
      }
      const alpha = layer.strata * (0.4 + 0.6 * hash(y, li, seed));
      ctx.strokeStyle = `rgba(${(y / 5) % 2 ? "255,255,255" : "0,0,0"},${alpha})`;
      ctx.stroke();
    }
    g = ctx.createLinearGradient(px, 0, px + wid * 2, 0);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,.12)");
    ctx.fillStyle = g;
    ctx.fillRect(px, top, w, h);
    ctx.restore();
  });

  ctx.save();
  ctx.filter = "blur(6px)";
  ctx.beginPath();
  ctx.moveTo(-20, h);
  for (let x = -20; x <= w + 20; x += 8) {
    ctx.lineTo(
      x,
      h * 0.8 -
        Math.sin((x / w) * Math.PI * 1.2 + 0.4) * h * 0.05 -
        (fbm((x / w) * 2, 9, seed, 3) - 0.5) * h * 0.06,
    );
  }
  ctx.lineTo(w + 20, h);
  ctx.closePath();
  g = ctx.createLinearGradient(0, h * 0.72, 0, h);
  g.addColorStop(0, c(700));
  g.addColorStop(1, c(900));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  const noise = document.createElement("canvas");
  noise.width = 128;
  noise.height = 128;
  const nc = noise.getContext("2d");
  if (!nc) return;
  const image = nc.createImageData(128, 128);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = Math.random() * 255;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 16;
  }
  nc.putImageData(image, 0, 0);
  const pattern = ctx.createPattern(noise, "repeat");
  if (!pattern) return;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
}

/**
 * A mountain range: ridges from back to front, each in its own color, with haze in the valleys and faint strata.
 * Peaks are sized in pixels, not in widths, so a wide band shows many peaks instead of a few stretched ones.
 * Without a sky color the sky stays transparent, so the art sits on whatever surface is behind it.
 */
export function drawRange(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  colors: readonly string[],
  sky?: string,
): void {
  ctx.clearRect(0, 0, w, h);
  const last = Math.max(1, colors.length - 1);
  colors.forEach((color, li) => {
    const t = li / last;
    // Far ridges sit higher, rise more and show finer peaks; near ones are low and broad.
    const base = h * (0.5 + 0.42 * t);
    const amp = h * (0.48 - 0.22 * t);
    const span = 200 + 260 * t;
    const ridge = (x: number) => {
      const crest = 1 - Math.abs(2 * fbm(x / span + li * 3.1, li + 4.2, seed, 4) - 1);
      const detail = fbm(x / (span / 5) + li * 7.3, li * 2.1, seed + 9, 3);
      return base - amp * (0.8 * crest ** 2 + 0.2 * detail);
    };
    const pts: Point[] = [];
    for (let x = -2; x <= w + 2; x += 2) pts.push([x, ridge(x)]);
    const top = Math.min(...pts.map((p) => p[1]));

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-2, h);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(w + 2, h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.clip();
    const light = ctx.createLinearGradient(0, top, 0, base);
    light.addColorStop(0, "rgba(255,255,255,.14)");
    light.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, top, w, h - top);
    ctx.lineWidth = 1;
    for (let y = top + 3; y < h; y += 3) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const yy = y + (fbm(x / span, y / 30 + li, seed + 5, 3) - 0.5) * 12;
        if (x) ctx.lineTo(x, yy);
        else ctx.moveTo(x, yy);
      }
      ctx.strokeStyle = `rgba(${(y / 3) % 2 ? "255,255,255" : "0,0,0"},${0.025 + 0.025 * hash(y, li, seed)})`;
      ctx.stroke();
    }
    ctx.restore();

    // Haze settles in the valley in front of each ridge but the nearest.
    if (sky && li < last) {
      const haze = ctx.createLinearGradient(0, base - amp * 0.35, 0, h);
      haze.addColorStop(0, `rgb(from ${sky} r g b / 0)`);
      haze.addColorStop(1, sky);
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  });
}
