import { useEffect, useState, type MouseEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { IconSearch } from "@/components/icons";
import { useUiStore } from "@/store/ui";
import markUrl from "@/assets/mark.png";

function appWindow() {
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

export function AppMark({ size = 18, className }: { size?: number; className?: string }) {
  const mask = `url(${markUrl})`;
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 bg-accent [:root[data-theme=light]_&]:bg-accent-text", className)}
      style={{
        width: size,
        height: size,
        WebkitMaskImage: mask,
        maskImage: mask,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

function WindowButton({
  label,
  onClick,
  close,
  children,
}: {
  label: string;
  onClick: () => void;
  close?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-titlebar w-11 items-center justify-center text-text-3 transition-colors duration-tap",
        close ? "hover:bg-close hover:text-close-glyph active:bg-close-press" : "hover:bg-hover hover:text-text-1 active:bg-press",
      )}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className="overflow-visible">
        {children}
      </svg>
    </button>
  );
}

export function TitleBar() {
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = appWindow();
    if (!win) return undefined;
    let unlisten: (() => void) | undefined;
    const sync = () => {
      win.isMaximized().then(setMaximized).catch(() => undefined);
    };
    sync();
    win
      .onResized(sync)
      .then((u) => {
        unlisten = u;
      })
      .catch(() => undefined);
    return () => unlisten?.();
  }, []);

  function onMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input, a, [data-no-drag]")) return;
    const win = appWindow();
    if (!win) return;
    if (e.detail === 2) {
      void win.toggleMaximize();
    } else {
      void win.startDragging();
    }
  }

  return (
    <div
      onMouseDown={onMouseDown}
      className="chrome relative z-30 flex h-titlebar shrink-0 items-center bg-ground"
    >
      <div className="flex w-sidebar shrink-0 items-center gap-2 pl-4 max-[979px]:w-rail max-[979px]:justify-center max-[979px]:pl-0">
        <AppMark />
        <span className="text-sm font-semibold text-text-2 max-[979px]:hidden">ZHashCheck</span>
      </div>

      <div className="flex min-w-0 flex-1 justify-center px-3">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="well flex h-7 w-full max-w-[400px] items-center gap-2 rounded-sm px-2.5 text-sm text-text-3 hover:text-text-2"
        >
          <IconSearch size={14} />
          <span className="min-w-0 flex-1 truncate text-left">Search or run a command</span>
          <Kbd keys={["mod", "K"]} />
        </button>
      </div>

      <div className="flex shrink-0 items-center">
          <WindowButton label="Minimise" onClick={() => void appWindow()?.minimize()}>
            <path d="M0.5 5.5h9" stroke="currentColor" strokeWidth="1.1" />
          </WindowButton>
          <WindowButton
            label={maximized ? "Restore" : "Maximise"}
            onClick={() => void appWindow()?.toggleMaximize()}
          >
            {maximized ? (
              <>
                <path d="M2.5 2.5V0.5h7v7h-2" fill="none" stroke="currentColor" strokeWidth="1.1" />
                <rect x="0.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.1" />
              </>
            ) : (
              <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.1" />
            )}
          </WindowButton>
          <WindowButton label="Close" close onClick={() => void appWindow()?.close()}>
            <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" strokeWidth="1.1" />
          </WindowButton>
      </div>
    </div>
  );
}
