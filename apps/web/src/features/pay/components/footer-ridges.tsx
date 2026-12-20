import { ridgePath } from "@/shared/lib/art-paths";
import type { RidgeSpec } from "@/shared/types/art";

const W = 1600;

const H = 600;

const LAYERS: readonly { id: number; d: string; fill: string; opacity: number }[] = (
  [
    {
      spec: {
        width: W,
        height: H,
        baseY: 300,
        waves: [
          [60, 700, 0.8],
          [22, 230, 2.2],
        ],
      },
      fill: "var(--fw-art-ridge-far)",
      opacity: 0.7,
    },
    {
      spec: {
        width: W,
        height: H,
        baseY: 380,
        waves: [
          [48, 560, 2.6],
          [16, 180, 0.6],
        ],
      },
      fill: "var(--fw-art-ridge-mid)",
      opacity: 0.75,
    },
    {
      spec: {
        width: W,
        height: H,
        baseY: 460,
        waves: [
          [36, 820, 1.4],
          [12, 260, 0.2],
        ],
      },
      fill: "var(--fw-art-ridge-near)",
      opacity: 0.85,
    },
  ] satisfies readonly { spec: RidgeSpec; fill: string; opacity: number }[]
).map(({ spec, fill, opacity }) => ({ id: spec.baseY, d: ridgePath(spec), fill, opacity }));

export interface FooterRidgesProps {
  className?: string;
}

export function FooterRidges({ className }: FooterRidgesProps) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {LAYERS.map(({ id, d, fill, opacity }) => (
        <path key={id} d={d} fill={fill} opacity={opacity} />
      ))}
    </svg>
  );
}
