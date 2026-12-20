import { create } from "zustand";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import type { DedupReport } from "@/bindings/DedupReport";
import type { DuplicateGroup } from "@/bindings/DuplicateGroup";
import { findDuplicates, moveToTrash } from "@/lib/ipc";
import { errMsg, formatBytes, plural } from "@/lib/format";
import { scanPrefs } from "@/store/ui";
import { useJobsStore } from "@/store/jobs";
import { confirm } from "@/store/confirm";

interface DupesState {
  roots: string[];
  busy: boolean;
  jobId: string | null;
  report: DedupReport | null;
  error: string | null;
  notice: string | null;
  selected: Set<string>;
  addRoot: () => Promise<boolean>;
  addRoots: (paths: string[]) => void;
  removeRoot: (path: string) => void;
  run: () => Promise<void>;
  pickAndRun: () => Promise<void>;
  cancel: () => void;
  toggle: (path: string) => void;
  keepOnly: (group: DuplicateGroup, keep: string) => void;
  selectExtras: () => void;
  clearSelection: () => void;
  trashSelected: () => Promise<void>;
  trashOne: (path: string) => Promise<void>;
  onReport: (id: string, report: DedupReport) => void;
  onError: (id: string, message: string) => void;
  onDone: (id: string, cancelled: boolean) => void;
}

const KEEP_ONE = "Keep at least one copy. Clear another file in this group first.";

function groupOf(report: DedupReport | null, path: string): DuplicateGroup | undefined {
  return report?.groups.find((g) => g.files.some((f) => f.path === path));
}

export function groupsLeftEmpty(report: DedupReport | null, selection: Set<string>): DuplicateGroup[] {
  if (!report) return [];
  return report.groups.filter((g) => g.files.every((f) => selection.has(f.path)));
}

export function selectionBytes(report: DedupReport | null, selection: Set<string>): number {
  if (!report) return 0;
  let total = 0;
  for (const g of report.groups) {
    for (const f of g.files) if (selection.has(f.path)) total += f.size;
  }
  return total;
}

export const useDupesStore = create<DupesState>((set, get) => ({
  roots: [],
  busy: false,
  jobId: null,
  report: null,
  error: null,
  notice: null,
  selected: new Set(),

  addRoot: async () => {
    const p = await openDialog({ directory: true, multiple: true });
    const list = Array.isArray(p) ? p : typeof p === "string" ? [p] : [];
    if (!list.length) return false;
    get().addRoots(list);
    return true;
  },

  addRoots: (paths) =>
    set((s) => ({ roots: [...s.roots, ...paths.filter((p) => !s.roots.includes(p))], error: null })),

  removeRoot: (path) => set((s) => ({ roots: s.roots.filter((r) => r !== path) })),

  run: async () => {
    const { roots, busy } = get();
    if (busy) return;
    if (!roots.length) {
      set({ error: "Add a folder to scan first." });
      return;
    }
    set({ busy: true, report: null, error: null, notice: null, selected: new Set(), jobId: null });
    try {
      const prefs = scanPrefs();
      const id = await findDuplicates(roots, {
        algo: "blake3",
        followSymlinks: prefs.followSymlinks,
        includeHidden: prefs.includeHidden,
        minSize: 1,
        maxSize: null,
      });
      set({ jobId: id });
      useJobsStore
        .getState()
        .register(id, "dedup", `Finding duplicates in ${plural(roots.length, "folder")}`);
    } catch (e) {
      set({ busy: false, error: errMsg(e) });
    }
  },

  pickAndRun: async () => {
    if (!get().roots.length) {
      const added = await get().addRoot();
      if (!added) return;
    }
    await get().run();
  },

  cancel: () => {
    const id = get().jobId;
    if (id && get().busy) void useJobsStore.getState().cancel(id);
  },

  toggle: (path) => {
    const { selected, report } = get();
    const next = new Set(selected);
    if (next.has(path)) {
      next.delete(path);
    } else {
      next.add(path);
      const g = groupOf(report, path);
      if (g && g.files.every((f) => next.has(f.path))) {
        toast.error(KEEP_ONE);
        return;
      }
    }
    set({ selected: next });
  },

  keepOnly: (group, keep) => {
    const next = new Set(get().selected);
    for (const f of group.files) {
      if (f.path === keep) next.delete(f.path);
      else next.add(f.path);
    }
    set({ selected: next });
  },

  selectExtras: () => {
    const { report } = get();
    if (!report) return;
    const next = new Set<string>();
    for (const g of report.groups) g.files.slice(1).forEach((f) => next.add(f.path));
    set({ selected: next });
  },

  clearSelection: () => set({ selected: new Set() }),

  trashSelected: async () => {
    const { selected, report } = get();
    if (!selected.size || !report) return;
    if (groupsLeftEmpty(report, selected).length) {
      toast.error("Every copy in a group is selected. Keep at least one copy in each group.");
      return;
    }
    const n = selected.size;
    const ok = await confirm({
      title: `Move ${plural(n, "file")} to the Trash?`,
      body: `One copy of each group stays. This frees about ${formatBytes(selectionBytes(report, selected))}, and you can restore the files from the Trash.`,
      confirmLabel: "Move to Trash",
      tone: "danger",
    });
    if (!ok) return;
    await trash(Array.from(selected));
  },

  trashOne: async (path) => {
    const { report, selected } = get();
    const g = groupOf(report, path);
    if (!g) return;
    const after = new Set(selected);
    after.add(path);
    if (g.files.every((f) => after.has(f.path))) {
      toast.error("This is the last copy you haven't selected. Keep at least one copy.");
      return;
    }
    const ok = await confirm({
      title: "Move this file to the Trash?",
      body: "The other copies in its group stay. You can restore it from the Trash.",
      list: [path],
      confirmLabel: "Move to Trash",
      tone: "danger",
    });
    if (!ok) return;
    await trash([path]);
  },

  onReport: (id, report) => {
    if (id !== get().jobId) return;
    set({ report, busy: false, selected: new Set() });
  },
  onError: (id, message) => {
    if (id !== get().jobId) return;
    set({ error: message, busy: false });
  },
  onDone: (id, cancelled) => {
    if (id !== get().jobId) return;
    set((s) => ({ busy: false, notice: cancelled && !s.report ? "Scan cancelled. Nothing was moved." : s.notice }));
  },
}));

async function trash(paths: string[]) {
  try {
    const r = await moveToTrash(paths);
    const okPaths = new Set(r.items.filter((i) => i.ok).map((i) => i.path));
    if (r.failed) {
      const first = r.items.find((i) => !i.ok);
      toast.error(`${plural(r.failed, "file")} could not be moved${first?.error ? `: ${first.error}` : ""}`);
    }
    if (r.trashed) toast.success(`Moved ${plural(r.trashed, "file")} to the Trash`);
    useDupesStore.setState((s) => {
      if (!s.report) return s;
      const groups = s.report.groups
        .map((g) => {
          const files = g.files.filter((f) => !okPaths.has(f.path));
          return { ...g, files, wastedBytes: g.sizeEach * Math.max(files.length - 1, 0) };
        })
        .filter((g) => g.files.length > 1);
      const totalWastedBytes = groups.reduce((acc, g) => acc + g.wastedBytes, 0);
      const selected = new Set([...s.selected].filter((p) => !okPaths.has(p)));
      return { report: { ...s.report, groups, totalWastedBytes }, selected };
    });
  } catch (e) {
    toast.error(errMsg(e));
  }
}
