import {
  IconCompare,
  IconDuplicates,
  IconFlask,
  IconHash,
  IconHistory,
  IconInfo,
  IconSettings,
  IconVerify,
  type IconComponent,
} from "@/components/icons";
import type { ViewId } from "@/store/ui";

export interface NavItem {
  id: ViewId;
  label: string;
  icon: IconComponent;
  key: string;
  group: "work" | "app";
}

const BASE: NavItem[] = [
  { id: "hash", label: "Hash", icon: IconHash, key: "1", group: "work" },
  { id: "verify", label: "Verify", icon: IconVerify, key: "2", group: "work" },
  { id: "compare", label: "Compare", icon: IconCompare, key: "3", group: "work" },
  { id: "duplicates", label: "Duplicates", icon: IconDuplicates, key: "4", group: "work" },
  { id: "history", label: "History", icon: IconHistory, key: "5", group: "work" },
  { id: "settings", label: "Settings", icon: IconSettings, key: "6", group: "app" },
  { id: "about", label: "About", icon: IconInfo, key: "7", group: "app" },
];

export const NAV: NavItem[] = import.meta.env.DEV
  ? [...BASE, { id: "qa", label: "Self-test", icon: IconFlask, key: "8", group: "app" }]
  : BASE;

export function navLabel(id: ViewId): string {
  return NAV.find((n) => n.id === id)?.label ?? id;
}
