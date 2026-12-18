// SPDX-License-Identifier: GPL-3.0-or-later
import { create } from "zustand";
import { toast } from "sonner";
import type { CompareReport } from "@/bindings/CompareReport";
import { cancelJob, compareFolders, onCompareReport, onJobError } from "@/lib/ipc";
import { errMsg } from "@/lib/format";

interface Paths { a: string; b: string }
interface CompareState extends Paths {
  busy: boolean;
  includeHidden: boolean;
  report: CompareReport | null;
  error: string | null;
  select: (paths: Partial<Paths>, autoRun?: boolean) => void;
  receive: (paths: string[]) => void;
  run: () => void;
  stop: () => void;
}

export function differenceCount(report: CompareReport) {
  return report.differ.length + report.sizeDiffer.length + report.onlyA.length + report.onlyB.length;
}

// Register before invoking. A small comparison can finish before its job ID arrives.
async function compare(a: string, b: string, includeHidden: boolean, signal: AbortSignal) {
  const listeners: Array<() => void> = [];
  const cleanup = () => listeners.splice(0).forEach((unlisten) => unlisten());
  let job: Promise<string> | undefined;
  function finish(report: CompareReport | null, error: string | null) {
    cleanup();
    if (signal.aborted) return;
    useCompareStore.setState({ busy: false, report, error });
    if (report && differenceCount(report)) {
      const message = report.singleFile ? "The files differ" : "Differences found";
      toast.warning(message, { id: "compare" });
    }
  }
  try {
    listeners.push(await onCompareReport(async (id, report) => {
      if (job && id === await job) finish(report, null);
    }));
    listeners.push(await onJobError(async (event) => {
      if (job && event.id === await job) finish(null, event.message);
    }));
    if (signal.aborted) return cleanup();
    job = compareFolders(a, b, { algo: "blake3", includeHidden, followSymlinks: false });
    const id = await job;
    const cancel = () => {
      cleanup();
      void cancelJob(id).catch(() => { /* The job may have just finished. */ });
    };
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
  } catch (err) {
    finish(null, errMsg(err));
  }
}

export const useCompareStore = create<CompareState>((set, get) => {
  let active: AbortController | undefined;
  return {
    a: "",
    b: "",
    busy: false,
    includeHidden: false,
    report: null,
    error: null,
    select(paths, autoRun = true) {
      toast.dismiss("compare");
      if (get().busy) active?.abort();
      set({ ...paths, busy: false, report: null, error: null });
      if (autoRun && get().a && get().b) get().run();
    },
    receive(paths) {
      const [first, second] = paths;
      if (!first) return;
      if (paths.length > 2) {
        toast.error("Choose one or two items to compare.");
        return;
      }
      const { a, b, select } = get();
      if (second) select({ a: first, b: second });
      else if (a && !b) select({ b: first });
      else if (!a && b) select({ a: first });
      else select({ a: first, b: "" });
    },
    run() {
      const { a, b, busy, includeHidden } = get();
      if (busy || !a || !b) return;
      if (a === b) {
        set({ error: "Both paths point to the same item. Choose another file or folder.", report: null });
        return;
      }
      active = new AbortController();
      set({ busy: true, report: null, error: null });
      void compare(a, b, includeHidden, active.signal);
    },
    stop() {
      active?.abort();
      set({ busy: false });
    },
  };
});
