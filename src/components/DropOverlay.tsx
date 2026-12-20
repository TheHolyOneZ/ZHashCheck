import { useCallback } from "react";
import { useDropFiles } from "@/hooks/useDropFiles";
import { useUiStore } from "@/store/ui";
import { useHashStore } from "@/store/hash";
import { useCompareStore } from "@/store/compare";
import { useDupesStore } from "@/store/dupes";
import { algoLabel, sortAlgos } from "@/lib/format";
import { IconCompare, IconDuplicates, IconFingerprint } from "@/components/icons";

export function DropOverlay() {
  const view = useUiStore((s) => s.view);
  const algos = useUiStore((s) => s.settings.defaultAlgos);

  const onDrop = useCallback((paths: string[]) => {
    if (!paths.length) return;
    const current = useUiStore.getState().view;
    if (current === "compare") {
      useCompareStore.getState().receive(paths);
      return;
    }
    if (current === "duplicates") {
      useDupesStore.getState().addRoots(paths);
      return;
    }
    useUiStore.getState().setView("hash");
    void useHashStore.getState().start(paths);
  }, []);

  const { over } = useDropFiles(onDrop);
  if (!over) return null;

  const copy =
    view === "compare"
      ? { icon: IconCompare, title: "Drop to compare", note: "Two files or two folders. One item fills the next empty side." }
      : view === "duplicates"
        ? { icon: IconDuplicates, title: "Drop to add folders", note: "They join the list of folders to scan." }
        : { icon: IconFingerprint, title: "Drop to hash", note: sortAlgos(algos).map(algoLabel).join(", ") };
  const Icon = copy.icon;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-scrim">
      <div className="flex flex-col items-center rounded-lg bg-panel px-10 py-8 text-center shadow-lift outline-dashed outline-2 outline-offset-[-10px] outline-accent-line">
        <Icon size={22} className="mb-3 text-accent-text" />
        <div className="text-md font-semibold">{copy.title}</div>
        <div className="mt-1 max-w-[40ch] text-sm text-text-3">{copy.note}</div>
      </div>
    </div>
  );
}
