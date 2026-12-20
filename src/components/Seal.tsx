import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { cn } from "@/lib/utils";
import { dur, ease, reducedMotion } from "@/lib/motion";

export type Verdict = "pass" | "fail" | "missing" | "error" | "busy";

const LOBES = 14;

function waxPath(): string {
  const pts: string[] = [];
  const steps = LOBES * 8;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = 17.2 + 1.5 * Math.cos(LOBES * t);
    pts.push(`${(20 + r * Math.cos(t)).toFixed(2)} ${(20 + r * Math.sin(t)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

const WAX = waxPath();

const TONE: Record<Verdict, { fill: string; stroke: string }> = {
  pass: { fill: "fill-pass-soft", stroke: "stroke-pass" },
  fail: { fill: "fill-fail-soft", stroke: "stroke-fail" },
  missing: { fill: "fill-transparent", stroke: "stroke-warn" },
  error: { fill: "fill-transparent", stroke: "stroke-warn" },
  busy: { fill: "fill-transparent", stroke: "stroke-text-3" },
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  pass: "Matches",
  fail: "Doesn't match",
  missing: "Missing",
  error: "Unreadable",
  busy: "Checking",
};

export function Seal({
  verdict,
  size = 18,
  stamp = false,
  className,
  title,
}: {
  verdict: Verdict;
  size?: number;
  stamp?: boolean;
  className?: string;
  title?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const tone = TONE[verdict];
  const wax = verdict === "pass" || verdict === "fail";

  useLayoutEffect(() => {
    if (!stamp || !ref.current) return undefined;
    if (reducedMotion()) {
      gsap.set(ref.current, { rotation: -6, scale: 1, opacity: 1 });
      return undefined;
    }
    const tween = gsap.fromTo(
      ref.current,
      { scale: 1.45, rotation: -16, opacity: 0, transformOrigin: "50% 50%" },
      { scale: 1, rotation: -6, opacity: 1, duration: dur.view, ease: ease.stamp },
    );
    return () => {
      tween.kill();
    };
  }, [stamp, verdict]);

  return (
    <svg
      ref={ref}
      viewBox="0 0 40 40"
      width={size}
      height={size}
      role="img"
      aria-label={title ?? VERDICT_LABEL[verdict]}
      className={cn("shrink-0 overflow-visible", className)}
    >
      {wax ? (
        <>
          <path d={WAX} className={cn(tone.fill, tone.stroke)} strokeWidth={size > 30 ? 1.2 : 2} />
          <circle cx="20" cy="20" r="12" className={cn("fill-none", tone.stroke)} strokeWidth={size > 30 ? 0.9 : 1.6} opacity={0.55} />
        </>
      ) : (
        <circle
          cx="20"
          cy="20"
          r="16.5"
          className={cn("fill-none", tone.stroke)}
          strokeWidth={size > 30 ? 1.4 : 2.4}
          strokeDasharray={size > 30 ? "3.2 3.2" : "4.4 4"}
        />
      )}
      {verdict === "pass" && (
        <path d="M13.6 20.6 18.2 25 26.6 15.6" className="fill-none stroke-pass" strokeWidth={3.2} strokeLinecap="square" />
      )}
      {verdict === "fail" && (
        <path
          d="M10.5 11.5 17 18.2 14.2 21.4 21.6 26.6 19.6 30.5"
          className="fill-none stroke-fail"
          strokeWidth={3}
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
      )}
      {verdict === "missing" && <path d="M14 20h12" className="stroke-warn" strokeWidth={3} strokeLinecap="square" />}
      {verdict === "error" && (
        <>
          <path d="M20 12.5v9" className="stroke-warn" strokeWidth={3} strokeLinecap="square" />
          <rect x="18.4" y="25" width="3.2" height="3.2" className="fill-warn" />
        </>
      )}
    </svg>
  );
}
