import { useHotkeys } from "react-hotkeys-hook";
import { useUiStore } from "@/store/ui";
import { useJobsStore } from "@/store/jobs";
import { useHashStore } from "@/store/hash";
import { useConfirmStore } from "@/store/confirm";
import { useExportStore } from "@/store/export";
import { NAV } from "@/lib/nav";

const OPTIONS = { enableOnFormTags: true, preventDefault: true } as const;

function overlayOpen(): boolean {
  return (
    useUiStore.getState().paletteOpen ||
    useConfirmStore.getState().request != null ||
    useExportStore.getState().open
  );
}

export function useGlobalHotkeys() {
  const setView = useUiStore((s) => s.setView);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);

  useHotkeys("mod+k", () => setPaletteOpen(!useUiStore.getState().paletteOpen), OPTIONS);
  useHotkeys("mod+o", () => void useHashStore.getState().pickFiles(), OPTIONS);
  useHotkeys("mod+shift+o", () => void useHashStore.getState().pickFolder(), OPTIONS);
  useHotkeys("mod+comma", () => setView("settings"), OPTIONS);
  useHotkeys(
    NAV.map((n) => `mod+${n.key}`).join(","),
    (_e, handler) => {
      const key = handler.keys?.[0];
      const item = NAV.find((n) => n.key === key);
      if (item) setView(item.id);
    },
    OPTIONS,
  );

  useHotkeys(
    "escape",
    () => {
      if (overlayOpen()) return;
      const jobs = useJobsStore.getState();
      if (jobs.order.length) void jobs.cancel();
    },
    { enableOnFormTags: true },
  );
}
