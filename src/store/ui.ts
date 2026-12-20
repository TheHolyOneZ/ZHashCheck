import { create } from "zustand";
import { toast } from "sonner";
import type { Algo } from "@/bindings/Algo";
import type { Settings } from "@/bindings/Settings";
import type { ScanPrefs } from "@/bindings/ScanPrefs";
import { getSettings, setSettings } from "@/lib/ipc";
import { errMsg } from "@/lib/format";

export type ViewId = "hash" | "verify" | "compare" | "duplicates" | "history" | "settings" | "about" | "qa";
export type Theme = "system" | "light" | "dark";
export type Density = "comfortable" | "compact";

export const DEFAULT_SETTINGS: Settings = {
  defaultAlgos: ["sha256", "blake3"],
  theme: "system",
  density: "comfortable",
  threadCount: null,
  followSymlinks: false,
  includeHidden: false,
  historyRetentionDays: 90,
};

export interface UiState {
  view: ViewId;
  setView: (v: ViewId) => void;

  settings: Settings;
  settingsLoaded: boolean;
  loadSettings: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => void;

  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiState>((set, get) => ({
  view: "hash",
  setView: (view) => set({ view }),

  settings: DEFAULT_SETTINGS,
  settingsLoaded: false,
  loadSettings: async () => {
    try {
      const s = await getSettings();
      set({ settings: { ...DEFAULT_SETTINGS, ...s }, settingsLoaded: true });
    } catch (e) {
      set({ settingsLoaded: true });
      toast.error(`Settings could not be loaded: ${errMsg(e)}`);
    }
  },
  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      setSettings(get().settings).catch((e) => toast.error(`Settings were not saved: ${errMsg(e)}`));
    }, 250);
  },

  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));

export function useTheme(): Theme {
  return useUiStore((s) => s.settings.theme as Theme);
}

export function useDensity(): Density {
  return useUiStore((s) => (s.settings.density === "compact" ? "compact" : "comfortable"));
}

export function useDefaultAlgos(): Algo[] {
  return useUiStore((s) => s.settings.defaultAlgos);
}

export function scanPrefs(): ScanPrefs {
  const s = useUiStore.getState().settings;
  return { followSymlinks: s.followSymlinks, includeHidden: s.includeHidden };
}
