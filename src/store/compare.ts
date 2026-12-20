import { create } from "zustand";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import type { CompareReport } from "@/bindings/CompareReport";
import { compareFolders } from "@/lib/ipc";
import { baseName, errMsg } from "@/lib/format";
import { scanPrefs } from "@/store/ui";
import { useJobsStore } from "@/store/jobs";

export type Side = "a" | "b";

interface CompareState {
  a: string;
  b: string;
  busy: boolean;
  jobId: string | null;
  report: CompareReport | null;
  error: string | null;
  notice: string | null;
  setSide: (side: Side, value: string, autoRun?: boolean) => void;
  pick: (side: Side, directory: boolean) => Promise<void>;
  swap: () => void;
  receive: (paths: string[]) => void;
  run: () => Promise<void>;
  cancel: () => void;
  clear: () => void;
  onReport: (id: string, report: CompareReport) => void;
  onError: (id: string, message: string) => void;
  onDone: (id: string, cancelled: boolean) => void;
}

export function differenceCount(r: CompareReport): number {
  return r.differ.length + r.sizeDiffer.length + r.onlyA.length + r.onlyB.length;
}

export const useCompareStore = create<CompareState>((set, get) => ({
  a: "",
  b: "",
  busy: false,
  jobId: null,
  report: null,
  error: null,
  notice: null,

  setSide: (side, value, autoRun = false) => {
    set(side === "a" ? { a: value, error: null, notice: null } : { b: value, error: null, notice: null });
    const { a, b, busy } = get();
    if (autoRun && a && b && !busy) void get().run();
  },

  pick: async (side, directory) => {
    try {
      const value = await openDialog({ directory, multiple: false });
      if (typeof value === "string") get().setSide(side, value, true);
    } catch (e) {
      toast.error(errMsg(e));
    }
  },

  swap: () => set((s) => ({ a: s.b, b: s.a, report: null, notice: null })),

  receive: (paths) => {
    const [first, second] = paths;
    if (!first) return;
    if (paths.length > 2) {
      toast.error("Drop one or two items to compare.");
      return;
    }
    const { a, b } = get();
    if (second) {
      set({ a: first, b: second, error: null, notice: null });
      void get().run();
    } else if (a && !b) {
      get().setSide("b", first, true);
    } else if (!a && b) {
      get().setSide("a", first, true);
    } else {
      set({ a: first, b: "", report: null, error: null, notice: null });
    }
  },

  run: async () => {
    const { a, b, busy } = get();
    if (busy) return;
    if (!a || !b) {
      set({ error: "Pick something for both sides first." });
      return;
    }
    if (a === b) {
      set({ error: "Both sides point to the same place. Pick a different file or folder for one side." });
      return;
    }
    set({ busy: true, report: null, error: null, notice: null, jobId: null });
    try {
      const prefs = scanPrefs();
      const id = await compareFolders(a, b, { algo: "blake3", ...prefs });
      set({ jobId: id });
      useJobsStore.getState().register(id, "compare", `Comparing ${baseName(a)} with ${baseName(b)}`);
    } catch (e) {
      set({ busy: false, error: errMsg(e) });
    }
  },

  cancel: () => {
    const id = get().jobId;
    if (id && get().busy) void useJobsStore.getState().cancel(id);
  },

  clear: () => set({ report: null, error: null, notice: null }),

  onReport: (id, report) => {
    if (id !== get().jobId) return;
    set({ report, busy: false });
  },
  onError: (id, message) => {
    if (id !== get().jobId) return;
    set({ error: message, busy: false });
  },
  onDone: (id, cancelled) => {
    if (id !== get().jobId) return;
    set((s) => ({ busy: false, notice: cancelled && !s.report ? "Comparison cancelled. Nothing was changed." : s.notice }));
  },
}));
