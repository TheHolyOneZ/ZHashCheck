import type { ReactNode } from "react";
import { create } from "zustand";

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  list?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
}

interface ConfirmState {
  request: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
  open: (opts: ConfirmOptions) => Promise<boolean>;
  settle: (ok: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  open: (opts) =>
    new Promise<boolean>((resolve) => {
      get().request?.resolve(false);
      set({ request: { ...opts, resolve } });
    }),
  settle: (ok) => {
    const req = get().request;
    set({ request: null });
    req?.resolve(ok);
  },
}));

export function confirm(opts: ConfirmOptions): Promise<boolean> {
  return useConfirmStore.getState().open(opts);
}
