import { create } from "zustand";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import type { PasteVerify } from "@/bindings/PasteVerify";
import type { ChecksumFileReport } from "@/bindings/ChecksumFileReport";
import { verifyChecksumFile, verifyPaste } from "@/lib/ipc";
import { baseName, errMsg, plural } from "@/lib/format";
import { useJobsStore } from "@/store/jobs";
import { useUiStore } from "@/store/ui";
import { confirm } from "@/store/confirm";

interface VerifyState {
  filePath: string;
  expected: string;
  pasteBusy: boolean;
  pasteJob: string | null;
  paste: PasteVerify | null;
  pasteError: string | null;

  checksumPath: string;
  rootDir: string;
  fileBusy: boolean;
  fileJob: string | null;
  report: ChecksumFileReport | null;
  fileError: string | null;
  fileNotice: string | null;

  set: (patch: Partial<Pick<VerifyState, "filePath" | "expected" | "checksumPath" | "rootDir">>) => void;
  pickFile: () => Promise<void>;
  runPaste: () => Promise<void>;
  pickChecksum: () => Promise<boolean>;
  pickRoot: () => Promise<void>;
  runFile: (allowOutside?: boolean) => Promise<void>;
  pickChecksumAndRun: () => Promise<void>;
  cancelFile: () => void;

  onPaste: (id: string, r: PasteVerify) => void;
  onReport: (id: string, r: ChecksumFileReport) => void;
  onError: (id: string, message: string) => void;
  onDone: (id: string, cancelled: boolean) => void;
}

export const useVerifyStore = create<VerifyState>((set, get) => ({
  filePath: "",
  expected: "",
  pasteBusy: false,
  pasteJob: null,
  paste: null,
  pasteError: null,

  checksumPath: "",
  rootDir: "",
  fileBusy: false,
  fileJob: null,
  report: null,
  fileError: null,
  fileNotice: null,

  set: (patch) => set(patch),

  pickFile: async () => {
    const p = await openDialog({ multiple: false });
    if (typeof p === "string") set({ filePath: p, paste: null, pasteError: null });
  },

  runPaste: async () => {
    const { filePath, expected, pasteBusy } = get();
    if (pasteBusy) return;
    if (!filePath.trim() || !expected.trim()) {
      set({ pasteError: "Pick a file and paste the hash you expect." });
      return;
    }
    set({ pasteBusy: true, paste: null, pasteError: null, pasteJob: null });
    try {
      const id = await verifyPaste(filePath.trim(), expected.trim(), null);
      set({ pasteJob: id });
      useJobsStore.getState().register(id, "verify-paste", `Checking ${baseName(filePath)}`);
    } catch (e) {
      set({ pasteBusy: false, pasteError: errMsg(e) });
    }
  },

  pickChecksum: async () => {
    const p = await openDialog({ multiple: false, title: "Pick a checksum list" });
    if (typeof p !== "string") return false;
    set({ checksumPath: p, report: null, fileError: null, fileNotice: null });
    return true;
  },

  pickRoot: async () => {
    const p = await openDialog({ directory: true });
    if (typeof p === "string") set({ rootDir: p });
  },

  runFile: async (allowOutside = false) => {
    const { checksumPath, rootDir, fileBusy } = get();
    if (fileBusy) return;
    if (!checksumPath.trim()) {
      set({ fileError: "Pick a checksum list first." });
      return;
    }
    set({ fileBusy: true, report: null, fileError: null, fileNotice: null, fileJob: null });
    try {
      const start = await verifyChecksumFile(checksumPath.trim(), rootDir.trim() || null, allowOutside);
      if (!start.jobId) {
        set({ fileBusy: false });
        const ok = await confirm({
          title: `Check ${plural(start.outside.length, "file")} outside the folder?`,
          body: "These entries point outside the folder the list is checked against. A list from someone else should not reach other places on your disk. Check them only if you made the list yourself.",
          list: start.outside.slice(0, 8),
          confirmLabel: "Check them too",
        });
        if (ok) await get().runFile(true);
        else set({ fileNotice: "Nothing was checked. Pick a different folder or list." });
        return;
      }
      set({ fileJob: start.jobId });
      useJobsStore.getState().register(start.jobId, "verify-file", `Verifying ${baseName(checksumPath)}`);
    } catch (e) {
      set({ fileBusy: false, fileError: errMsg(e) });
    }
  },

  pickChecksumAndRun: async () => {
    useUiStore.getState().setView("verify");
    const picked = await get().pickChecksum();
    if (picked) await get().runFile();
  },

  cancelFile: () => {
    const id = get().fileJob;
    if (id && get().fileBusy) void useJobsStore.getState().cancel(id);
  },

  onPaste: (id, r) => {
    if (id !== get().pasteJob) return;
    set({ paste: r, pasteBusy: false });
  },
  onReport: (id, r) => {
    if (id !== get().fileJob) return;
    set({ report: r, fileBusy: false });
    if (r.failed) toast.error(`${plural(r.failed, "file")} did not match`);
  },
  onError: (id, message) => {
    if (id === get().pasteJob) set({ pasteError: message, pasteBusy: false });
    if (id === get().fileJob) set({ fileError: message, fileBusy: false });
  },
  onDone: (id, cancelled) => {
    if (id === get().pasteJob) set({ pasteBusy: false });
    if (id === get().fileJob) {
      set((s) => ({
        fileBusy: false,
        fileNotice: cancelled && !s.report ? "Verification cancelled." : s.fileNotice,
      }));
    }
  },
}));
