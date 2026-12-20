import { create } from "zustand";
import { cancelJob } from "@/lib/ipc";

export type JobKind = "hash" | "compare" | "dedup" | "verify-file" | "verify-paste";

export interface JobInfo {
  id: string;
  kind: JobKind;
  label: string;
  startedAt: number;
  stage: string | null;
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  bytesTotal: number;
  throughputBps: number;
  etaS: number | null;
  cancelling: boolean;
}

export interface FinishedJob {
  kind: JobKind;
  label: string;
  summary: string;
  cancelled: boolean;
  at: number;
}

export interface ProgressPatch {
  id: string;
  stage: string | null;
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  bytesTotal: number;
  throughputBps: number;
  etaS: number | null;
}

interface JobsState {
  running: Record<string, JobInfo>;
  order: string[];
  last: FinishedJob | null;
  register: (id: string, kind: JobKind, label: string) => void;
  progress: (p: ProgressPatch) => void;
  finish: (id: string, summary: string, cancelled: boolean) => void;
  kindOf: (id: string) => JobKind | undefined;
  current: () => JobInfo | null;
  cancel: (id?: string) => Promise<void>;
}

export const useJobsStore = create<JobsState>((set, get) => ({
  running: {},
  order: [],
  last: null,

  register: (id, kind, label) =>
    set((s) => ({
      running: {
        ...s.running,
        [id]: {
          id,
          kind,
          label,
          startedAt: Date.now(),
          stage: null,
          filesDone: 0,
          filesTotal: 0,
          bytesDone: 0,
          bytesTotal: 0,
          throughputBps: 0,
          etaS: null,
          cancelling: false,
        },
      },
      order: [...s.order.filter((x) => x !== id), id],
    })),

  progress: (p) =>
    set((s) => {
      const cur = s.running[p.id];
      if (!cur) return s;
      return { running: { ...s.running, [p.id]: { ...cur, ...p } } };
    }),

  finish: (id, summary, cancelled) =>
    set((s) => {
      const cur = s.running[id];
      if (!cur) return s;
      const running = { ...s.running };
      delete running[id];
      return {
        running,
        order: s.order.filter((x) => x !== id),
        last: { kind: cur.kind, label: cur.label, summary, cancelled, at: Date.now() },
      };
    }),

  kindOf: (id) => get().running[id]?.kind,

  current: () => {
    const { order, running } = get();
    const id = order[order.length - 1];
    return id ? running[id] ?? null : null;
  },

  cancel: async (id) => {
    const target = id ?? get().order[get().order.length - 1];
    if (!target) return;
    set((s) => {
      const cur = s.running[target];
      if (!cur) return s;
      return { running: { ...s.running, [target]: { ...cur, cancelling: true } } };
    });
    try {
      await cancelJob(target);
    } catch {
      return;
    }
  },
}));
