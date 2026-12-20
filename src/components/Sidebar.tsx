import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { cn } from "@/lib/utils";
import { dur, ease, motionDuration } from "@/lib/motion";
import { NAV, type NavItem } from "@/lib/nav";
import { Kbd } from "@/components/ui/kbd";
import { useUiStore } from "@/store/ui";
import { useJobsStore, type JobKind } from "@/store/jobs";

const VIEW_JOB: Partial<Record<string, JobKind[]>> = {
  hash: ["hash"],
  verify: ["verify-file", "verify-paste"],
  compare: ["compare"],
  duplicates: ["dedup"],
};

function Item({ item, active }: { item: NavItem; active: boolean }) {
  const setView = useUiStore((s) => s.setView);
  const busy = useJobsStore((s) => Object.values(s.running).some((j) => VIEW_JOB[item.id]?.includes(j.kind)));
  const Icon = item.icon;
  return (
    <button
      type="button"
      data-nav={item.id}
      aria-current={active ? "page" : undefined}
      title={item.label}
      onClick={() => setView(item.id)}
      className={cn(
        "group relative z-[1] flex h-8 w-full items-center gap-2.5 rounded-sm px-2.5 text-sm transition-colors duration-ui max-[979px]:justify-center max-[979px]:px-0",
        active ? "text-text-1" : "text-text-2 hover:bg-hover hover:text-text-1",
      )}
    >
      <Icon className={cn("transition-colors duration-ui", active ? "text-accent-text" : "text-text-3 group-hover:text-text-2")} />
      <span className="flex-1 truncate text-left font-medium max-[979px]:hidden">{item.label}</span>
      {busy && (
        <span
          aria-label="Running"
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent max-[979px]:absolute max-[979px]:right-2 max-[979px]:top-1.5"
        />
      )}
      <Kbd
        keys={["mod", item.key]}
        className="opacity-0 transition-opacity duration-ui group-hover:opacity-100 max-[979px]:hidden"
      />
    </button>
  );
}

export function Sidebar() {
  const view = useUiStore((s) => s.view);
  const navRef = useRef<HTMLElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const plate = plateRef.current;
    if (!nav || !plate) return undefined;
    const place = (animate: boolean) => {
      const el = nav.querySelector<HTMLElement>(`[data-nav="${view}"]`);
      if (!el) {
        gsap.set(plate, { opacity: 0 });
        return;
      }
      const vars = { y: el.offsetTop, height: el.offsetHeight, x: el.offsetLeft, width: el.offsetWidth, opacity: 1 };
      if (animate && placed.current) {
        gsap.to(plate, { ...vars, duration: motionDuration(dur.move), ease: ease.settle, overwrite: true });
      } else {
        gsap.set(plate, vars);
      }
      placed.current = true;
    };
    place(true);
    const ro = new ResizeObserver(() => place(false));
    ro.observe(nav);
    return () => ro.disconnect();
  }, [view]);

  const work = NAV.filter((n) => n.group === "work");
  const app = NAV.filter((n) => n.group === "app");

  return (
    <aside className="chrome flex w-sidebar shrink-0 flex-col bg-ground max-[979px]:w-rail">
      <nav ref={navRef} aria-label="Views" className="relative flex min-h-0 flex-1 flex-col px-2.5 pb-3 pt-1">
        <div
          ref={plateRef}
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 rounded-sm bg-raised opacity-0 shadow-[inset_0_0_0_1px_var(--line-1)]"
        >
          <span className="absolute -left-2.5 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-accent" />
        </div>
        <div className="flex flex-col gap-0.5">
          {work.map((item) => (
            <Item key={item.id} item={item} active={view === item.id} />
          ))}
        </div>
        <div className="mt-auto flex flex-col gap-0.5 pt-4">
          {app.map((item) => (
            <Item key={item.id} item={item} active={view === item.id} />
          ))}
        </div>
      </nav>
    </aside>
  );
}
