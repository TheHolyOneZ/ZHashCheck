import { create } from "zustand";

interface ExportState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useExportStore = create<ExportState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export function requestExport() {
  useExportStore.getState().setOpen(true);
}
