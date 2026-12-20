import { platform } from "@tauri-apps/plugin-os";

export type Os = "macos" | "windows" | "linux";

function detect(): Os {
  try {
    const p = platform();
    if (p === "macos" || p === "ios") return "macos";
    if (p === "windows") return "windows";
    return "linux";
  } catch {
    const ua = navigator.userAgent;
    if (/Mac OS X|Macintosh/i.test(ua)) return "macos";
    if (/Windows/i.test(ua)) return "windows";
    return "linux";
  }
}

export const os: Os = detect();
export const isMac = os === "macos";

const NAMES: Record<string, string> = isMac
  ? { mod: "⌘", shift: "⇧", alt: "⌥", enter: "Return", esc: "Esc", comma: ",", backspace: "⌫" }
  : { mod: "Ctrl", shift: "Shift", alt: "Alt", enter: "Enter", esc: "Esc", comma: ",", backspace: "Backspace" };

export function keyName(key: string): string {
  return NAMES[key.toLowerCase()] ?? key.toUpperCase();
}

export function shortcutText(keys: string[]): string {
  return keys.map(keyName).join(isMac ? "" : "+");
}
