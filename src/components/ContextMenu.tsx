import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useContextMenuStore, type MenuEntry } from "@/store/contextMenu";

export function ContextMenu() {
  const open = useContextMenuStore((s) => s.open);
  const x = useContextMenuStore((s) => s.x);
  const y = useContextMenuStore((s) => s.y);
  const items = useContextMenuStore((s) => s.items);
  const close = useContextMenuStore((s) => s.close);

  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const margin = 6;
    let nx = x;
    let ny = y;
    if (nx + r.width + margin > window.innerWidth) nx = Math.max(margin, window.innerWidth - r.width - margin);
    if (ny + r.height + margin > window.innerHeight) ny = Math.max(margin, window.innerHeight - r.height - margin);
    setPos({ x: nx, y: ny });
    el.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [open, x, y, items]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = buttons[(i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length];
      next?.focus();
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70]"
      onMouseDown={(e) => {
        if (!ref.current?.contains(e.target as Node)) close();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div
        ref={ref}
        role="menu"
        className="absolute min-w-[200px] max-w-[320px] rounded-md bg-raised p-1 shadow-pop"
        style={{ left: pos.x, top: pos.y }}
      >
        {items.map((it, i) => renderEntry(it, i, close))}
      </div>
    </div>
  );
}

function renderEntry(it: MenuEntry, i: number, close: () => void) {
  if (it.type === "separator") {
    return <div key={`sep-${i}`} className="mx-1 my-1 h-px bg-line-1" />;
  }
  return (
    <button
      key={i}
      role="menuitem"
      type="button"
      disabled={it.disabled}
      onClick={async () => {
        if (it.disabled) return;
        close();
        await it.onSelect();
      }}
      className={cn(
        "flex w-full items-center gap-3 rounded-xs px-2.5 py-1.5 text-left text-sm transition-colors duration-tap focus-visible:outline-none disabled:opacity-40",
        it.danger ? "text-fail hover:bg-fail-soft focus:bg-fail-soft" : "text-text-1 hover:bg-hover focus:bg-hover",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate">{it.label}</span>
        {it.note && <span className="block truncate text-xs text-text-3">{it.note}</span>}
      </span>
      {it.hint && <span className="data shrink-0 text-[11px] text-text-3">{it.hint}</span>}
    </button>
  );
}
