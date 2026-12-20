import { create } from "zustand";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import type { Algo } from "@/bindings/Algo";
import { hashFiles } from "@/lib/ipc";
import { baseName, errMsg, plural } from "@/lib/format";
import { scanPrefs, useUiStore } from "@/store/ui";
import { useJobsStore } from "@/store/jobs";

export interface HashRow {
  id: string;
  path: string;
  bytes: number;
  hashes: Partial<Record<Algo, string>>;
  tookMs: number;
  error?: string;
}

interface HashState {
  rows: HashRow[];
  jobId: string | null;
  running: boolean;
  start: (paths: string[], opts?: { replace?: boolean }) => Promise<void>;
  pickFiles: () => Promise<void>;
  pickFolder: () => Promise<void>;
  appendRow: (row: Omit<HashRow, "id">) => void;
  finish: (id: string) => void;
  removeRow: (id: string) => void;
  clear: () => void;
}

let seq = 0;

function describe(paths: string[]): string {
  if (paths.length === 1) return `Hashing ${baseName(paths[0] ?? "")}`;
  return `Hashing ${plural(paths.length, "item")}`;
}

export const useHashStore = create<HashState>((set, get) => ({
  rows: [],
  jobId: null,
  running: false,

  start: async (paths, opts) => {
    if (!paths.length) return;
    const algos = useUiStore.getState().settings.defaultAlgos;
    if (!algos.length) {
      toast.error("Pick at least one algorithm first.");
      return;
    }
    const replace = opts?.replace ?? true;
    set((s) => ({ rows: replace ? [] : s.rows.filter((r) => !paths.includes(r.path)), running: true }));
    try {
      const id = await hashFiles(paths, algos, scanPrefs());
      set({ jobId: id });
      useJobsStore.getState().register(id, "hash", describe(paths));
    } catch (e) {
      set({ running: false });
      toast.error(`Hashing didn't start: ${errMsg(e)}`);
    }
  },

  pickFiles: async () => {
    const sel = await openDialog({ multiple: true });
    if (!sel) return;
    useUiStore.getState().setView("hash");
    await get().start(Array.isArray(sel) ? sel : [sel]);
  },

  pickFolder: async () => {
    const sel = await openDialog({ directory: true });
    if (typeof sel !== "string") return;
    useUiStore.getState().setView("hash");
    await get().start([sel]);
  },

  appendRow: (row) => {
    seq += 1;
    set((s) => ({ rows: [{ ...row, id: `row-${seq}` }, ...s.rows] }));
  },

  finish: (id) => {
    if (get().jobId === id) set({ running: false });
  },

  removeRow: (id) => set((s) => ({ rows: s.rows.filter((r) => r.id !== id) })),

  clear: () => set({ rows: [] }),
}));
