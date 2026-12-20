import { cn } from "@/lib/utils";

const TICK = 2;
const GAP = 1.5;
const HEIGHT = 14;

export function Ridge({
  hex,
  count = 16,
  breakAt,
  className,
}: {
  hex: string;
  count?: number;
  breakAt?: number | null;
  className?: string;
}) {
  const nibbles = Array.from(hex.slice(0, count)).map((c) => parseInt(c, 16) || 0);
  const width = count * (TICK + GAP) - GAP;
  return (
    <svg
      viewBox={`0 0 ${width} ${HEIGHT}`}
      width={width}
      height={HEIGHT}
      aria-hidden
      className={cn("shrink-0 text-text-3", className)}
    >
      {nibbles.map((n, i) => {
        const h = 3 + (n / 15) * (HEIGHT - 3);
        const broken = breakAt != null && i >= breakAt;
        return (
          <rect
            key={i}
            x={i * (TICK + GAP)}
            y={(HEIGHT - h) / 2}
            width={TICK}
            height={h}
            rx={0.6}
            className={broken ? "fill-fail" : "fill-current"}
            opacity={broken ? 1 : 0.75}
          />
        );
      })}
    </svg>
  );
}

function groups(s: string, from: "start" | "end"): string[] {
  const out: string[] = [];
  if (from === "start") {
    for (let i = 0; i < s.length; i += 4) out.push(s.slice(i, i + 4));
  } else {
    for (let i = s.length; i > 0; i -= 4) out.unshift(s.slice(Math.max(0, i - 4), i));
  }
  return out;
}

export function HexShort({ hex, head, tail, className }: { hex: string; head: number; tail: number; className?: string }) {
  if (hex.length <= head + tail + 2) {
    return (
      <span className={cn("inline-flex gap-[0.45em]", className)}>
        {groups(hex, "start").map((g, i) => (
          <span key={i}>{g}</span>
        ))}
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-baseline gap-[0.45em]", className)}>
      {groups(hex.slice(0, head), "start").map((g, i) => (
        <span key={`h${i}`}>{g}</span>
      ))}
      <span className="text-text-4">…</span>
      {groups(hex.slice(-tail), "end").map((g, i) => (
        <span key={`t${i}`}>{g}</span>
      ))}
    </span>
  );
}

export function HexFull({ hex, diffAt, className }: { hex: string; diffAt?: number | null; className?: string }) {
  const parts = groups(hex, "start");
  return (
    <span className={cn("flex flex-wrap gap-x-[0.5em] gap-y-0.5", className)}>
      {parts.map((g, gi) => {
        const start = gi * 4;
        if (diffAt == null || diffAt >= start + 4) return <span key={gi}>{g}</span>;
        return (
          <span key={gi}>
            {Array.from(g).map((c, ci) => {
              const idx = start + ci;
              if (idx === diffAt) {
                return (
                  <mark key={ci} className="rounded-[2px] bg-fail-soft px-[1px] text-fail shadow-[inset_0_-1.5px_0_var(--fail)]">
                    {c}
                  </mark>
                );
              }
              return (
                <span key={ci} className={idx > diffAt ? "text-text-3" : undefined}>
                  {c}
                </span>
              );
            })}
          </span>
        );
      })}
    </span>
  );
}

export function firstDiff(a: string, b: string): number | null {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return i;
  return null;
}
