import { useEffect } from "react";
import { toast } from "sonner";
import type { UnlistenFn } from "@tauri-apps/api/event";
import {
  onCompareReport,
  onDedupReport,
  onJobDone,
  onJobError,
  onJobFileDone,
  onJobProgress,
  onPasteReport,
  onVerifyReport,
} from "@/lib/ipc";
import { formatBytes, formatDuration, plural } from "@/lib/format";
import { useJobsStore, type JobKind } from "@/store/jobs";
import { useHashStore } from "@/store/hash";
import { useCompareStore, differenceCount } from "@/store/compare";
import { useDupesStore } from "@/store/dupes";
import { useVerifyStore } from "@/store/verify";

type Pending = { id: string; at: number; run: (kind: JobKind) => void };

const pending: Pending[] = [];
const MAX_PENDING = 2000;
const PENDING_MS = 15_000;

function route(id: string, run: (kind: JobKind) => void) {
  const kind = useJobsStore.getState().kindOf(id);
  if (kind) {
    run(kind);
    return;
  }
  const now = Date.now();
  while (pending.length && (pending.length >= MAX_PENDING || now - pending[0]!.at > PENDING_MS)) {
    pending.shift();
  }
  pending.push({ id, at: now, run });
}

function replay(id: string) {
  const kind = useJobsStore.getState().kindOf(id);
  if (!kind) return;
  for (let i = 0; i < pending.length; ) {
    const p = pending[i]!;
    if (p.id === id) {
      pending.splice(i, 1);
      p.run(kind);
    } else {
      i++;
    }
  }
}

let unsubscribeRegister: (() => void) | null = null;

function summary(kind: JobKind, filesDone: number, bytesDone: number, tookMs: number): string {
  const took = formatDuration(tookMs / 1000);
  switch (kind) {
    case "hash":
      return `Hashed ${plural(filesDone, "file")}, ${formatBytes(bytesDone)} in ${took}`;
    case "compare": {
      const r = useCompareStore.getState().report;
      if (!r) return `Comparison finished in ${took}`;
      const diff = differenceCount(r);
      return diff ? `Compared: ${plural(diff, "difference")} in ${took}` : `Compared: no differences, ${took}`;
    }
    case "dedup": {
      const r = useDupesStore.getState().report;
      if (!r) return `Scan finished in ${took}`;
      return `Found ${plural(r.groups.length, "duplicate group")}, ${formatBytes(r.totalWastedBytes)} to reclaim`;
    }
    case "verify-file": {
      const r = useVerifyStore.getState().report;
      if (!r) return `Verification finished in ${took}`;
      return `Verified ${plural(r.entries.length, "file")}: ${r.passed} passed, ${r.failed} failed`;
    }
    case "verify-paste": {
      const r = useVerifyStore.getState().paste;
      return r ? `Checked one file: ${r.outcome === "pass" ? "it matches" : "it does not match"}` : `Check finished in ${took}`;
    }
  }
}

export function useJobEvents() {
  useEffect(() => {
    let lastSeen = new Set(Object.keys(useJobsStore.getState().running));
    unsubscribeRegister = useJobsStore.subscribe((s) => {
      const ids = Object.keys(s.running);
      for (const id of ids) if (!lastSeen.has(id)) replay(id);
      lastSeen = new Set(ids);
    });

    const subs: Array<Promise<UnlistenFn>> = [
      onJobProgress((p) =>
        route(p.id, () =>
          useJobsStore.getState().progress({
            id: p.id,
            stage: p.stage,
            filesDone: Number(p.filesDone),
            filesTotal: Number(p.filesTotal),
            bytesDone: Number(p.bytesDone),
            bytesTotal: Number(p.bytesTotal),
            throughputBps: Number(p.throughputBps),
            etaS: p.etaS == null ? null : Number(p.etaS),
          }),
        ),
      ),
      onJobFileDone((e) =>
        route(e.id, (kind) => {
          if (kind !== "hash") return;
          useHashStore.getState().appendRow({
            path: e.path,
            bytes: Number(e.bytes),
            hashes: e.hashes,
            tookMs: Number(e.tookMs),
          });
        }),
      ),
      onJobError((e) =>
        route(e.id, (kind) => {
          if (kind === "hash") {
            if (e.path) {
              useHashStore.getState().appendRow({ path: e.path, bytes: 0, hashes: {}, tookMs: 0, error: e.message });
            } else {
              toast.error(e.message);
            }
            return;
          }
          if (kind === "compare") useCompareStore.getState().onError(e.id, e.message);
          if (kind === "dedup") useDupesStore.getState().onError(e.id, e.message);
          if (kind === "verify-file" || kind === "verify-paste") useVerifyStore.getState().onError(e.id, e.message);
        }),
      ),
      onCompareReport((id, r) => route(id, () => useCompareStore.getState().onReport(id, r))),
      onDedupReport((id, r) => route(id, () => useDupesStore.getState().onReport(id, r))),
      onVerifyReport((id, r) => route(id, () => useVerifyStore.getState().onReport(id, r))),
      onPasteReport((id, r) => route(id, () => useVerifyStore.getState().onPaste(id, r))),
      onJobDone((e) =>
        route(e.id, (kind) => {
          if (kind === "hash") useHashStore.getState().finish(e.id);
          if (kind === "compare") useCompareStore.getState().onDone(e.id, e.cancelled);
          if (kind === "dedup") useDupesStore.getState().onDone(e.id, e.cancelled);
          if (kind === "verify-file" || kind === "verify-paste") useVerifyStore.getState().onDone(e.id, e.cancelled);
          const text = e.cancelled
            ? "Cancelled"
            : summary(kind, Number(e.filesDone), Number(e.bytesDone), Number(e.tookMs));
          useJobsStore.getState().finish(e.id, text, e.cancelled);
        }),
      ),
    ];

    return () => {
      unsubscribeRegister?.();
      unsubscribeRegister = null;
      subs.forEach((p) => p.then((un) => un()).catch(() => undefined));
    };
  }, []);
}
