import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import gsap from "gsap";
import { cn } from "@/lib/utils";
import { dur, ease, motionDuration } from "@/lib/motion";

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  tone?: "pass" | "fail" | "warn";
  title?: string;
}

const TONE: Record<"pass" | "fail" | "warn", string> = {
  pass: "text-pass",
  fail: "text-fail",
  warn: "text-warn",
};

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "sm",
  className,
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (v: T) => void;
  label: string;
  size?: "xs" | "sm";
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const thumb = thumbRef.current;
    if (!root || !thumb) return undefined;
    const place = (animate: boolean) => {
      const el = root.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`);
      if (!el) return;
      const vars = { x: el.offsetLeft, width: el.offsetWidth, opacity: 1 };
      if (animate && placed.current) {
        gsap.to(thumb, { ...vars, duration: motionDuration(dur.move), ease: ease.settle, overwrite: true });
      } else {
        gsap.set(thumb, vars);
      }
      placed.current = true;
    };
    place(true);
    const ro = new ResizeObserver(() => place(false));
    ro.observe(root);
    return () => ro.disconnect();
  }, [value, options.length]);

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length];
    if (next) {
      onChange(next.value);
      rootRef.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(next.value)}"]`)?.focus();
    }
  }

  return (
    <div
      ref={rootRef}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      className={cn(
        "relative inline-flex max-w-full items-center rounded-sm bg-sunken p-0.5 shadow-[inset_0_0_0_1px_var(--line-1)]",
        className,
      )}
    >
      <div
        ref={thumbRef}
        aria-hidden
        className="pointer-events-none absolute bottom-0.5 left-0 top-0.5 rounded-[5px] bg-raised opacity-0 shadow-thumb"
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-value={o.value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative z-[1] inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[5px] font-medium transition-colors duration-ui",
              size === "xs" ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-sm",
              on ? "text-text-1" : "text-text-3 hover:text-text-1",
            )}
          >
            {o.label}
            {o.count != null && (
              <span className={cn("data text-[11px]", o.count > 0 && o.tone ? TONE[o.tone] : "text-text-3")}>
                {o.count.toLocaleString()}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
