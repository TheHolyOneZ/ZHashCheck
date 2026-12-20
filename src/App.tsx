import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { listen } from "@tauri-apps/api/event";
import { Toaster } from "sonner";
import { TitleBar } from "@/components/TitleBar";
import { Sidebar } from "@/components/Sidebar";
import { StatusBar } from "@/components/StatusBar";
import { CommandPalette } from "@/components/CommandPalette";
import { ContextMenu } from "@/components/ContextMenu";
import { DropOverlay } from "@/components/DropOverlay";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useDisableNativeContextMenu } from "@/hooks/useContextMenu";
import { useApplyTheme } from "@/hooks/useTheme";
import { useGlobalHotkeys } from "@/hooks/useGlobalHotkeys";
import { useJobEvents } from "@/hooks/useJobEvents";
import { HashView } from "@/routes/HashView";
import { VerifyView } from "@/routes/VerifyView";
import { CompareView } from "@/routes/CompareView";
import { DuplicatesView } from "@/routes/DuplicatesView";
import { HistoryView } from "@/routes/HistoryView";
import { SettingsView } from "@/routes/SettingsView";
import { AboutView } from "@/routes/AboutView";
import { useUiStore, type ViewId } from "@/store/ui";

const QaView = import.meta.env.DEV
  ? lazy(() => import("@/routes/QaView").then((m) => ({ default: m.QaView })))
  : null;

const views: Partial<Record<ViewId, ComponentType>> = {
  hash: HashView,
  verify: VerifyView,
  compare: CompareView,
  duplicates: DuplicatesView,
  history: HistoryView,
  settings: SettingsView,
  about: AboutView,
  ...(QaView ? { qa: QaView } : {}),
};

export function App() {
  useApplyTheme();
  useDisableNativeContextMenu();
  useGlobalHotkeys();
  useJobEvents();
  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);
  const loadSettings = useUiStore((s) => s.loadSettings);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    const un = listen<string>("menu:action", (e) => {
      if (e.payload === "about") setView("about");
    });
    return () => {
      un.then((f) => f()).catch(() => undefined);
    };
  }, [setView]);

  const Current = views[view] ?? HashView;

  return (
    <div className="flex h-full flex-col bg-ground text-text-1">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="pane-sheet relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-tl-lg">
          <Suspense fallback={null}>
            <Current />
          </Suspense>
        </main>
      </div>
      <StatusBar />
      <DropOverlay />
      <CommandPalette />
      <ContextMenu />
      <ConfirmDialog />
      <Toaster
        position="bottom-center"
        offset={42}
        gap={8}
        visibleToasts={3}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast:
              "flex w-[380px] max-w-[calc(100vw-32px)] items-start gap-2.5 rounded-md bg-raised py-2.5 pl-3 pr-3 text-sm text-text-1 shadow-pop",
            title: "font-medium",
            description: "text-xs text-text-3",
            icon: "mt-0.5 shrink-0",
            success: "[&_[data-icon]]:text-pass",
            error: "text-fail [&_[data-icon]]:text-fail",
            actionButton: "ml-auto shrink-0 rounded-xs px-1.5 text-xs font-medium text-accent-text hover:bg-hover",
          },
        }}
      />
    </div>
  );
}
