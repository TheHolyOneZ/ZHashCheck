import { useEffect } from "react";
import { useTheme, useUiStore, type Theme } from "@/store/ui";

const KEY = "zhashcheck.theme";

function resolve(theme: Theme): "light" | "dark" {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return theme;
}

export function applyStoredTheme() {
  let stored: Theme = "system";
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") stored = v;
  } catch {
    stored = "system";
  }
  document.documentElement.dataset.theme = resolve(stored);
}

export function useApplyTheme() {
  const theme = useTheme();
  const loaded = useUiStore((s) => s.settingsLoaded);
  useEffect(() => {
    if (!loaded) return undefined;
    const apply = () => {
      document.documentElement.dataset.theme = resolve(theme);
    };
    apply();
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      return undefined;
    }
    if (theme !== "system") return undefined;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, [theme, loaded]);
}
