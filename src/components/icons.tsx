import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  File,
  FilePlus2,
  FileCheck2,
  Files,
  Fingerprint,
  FlaskConical,
  FolderOpen,
  FolderPlus,
  GitCompareArrows,
  Hash,
  History,
  Info,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

function weighted(Icon: LucideIcon) {
  function Weighted({ size = 16, strokeWidth = 1.75, ...rest }: LucideProps) {
    return <Icon size={size} strokeWidth={strokeWidth} absoluteStrokeWidth aria-hidden {...rest} />;
  }
  Weighted.displayName = Icon.displayName;
  return Weighted;
}

export type IconComponent = ReturnType<typeof weighted>;

export const IconSwap = weighted(ArrowLeftRight);
export const IconCheck = weighted(Check);
export const IconChevron = weighted(ChevronDown);
export const IconAlert = weighted(CircleAlert);
export const IconCopy = weighted(Copy);
export const IconExport = weighted(Download);
export const IconExternal = weighted(ExternalLink);
export const IconFile = weighted(File);
export const IconAddFiles = weighted(FilePlus2);
export const IconChecksum = weighted(FileCheck2);
export const IconDuplicates = weighted(Files);
export const IconFingerprint = weighted(Fingerprint);
export const IconFlask = weighted(FlaskConical);
export const IconFolder = weighted(FolderOpen);
export const IconAddFolder = weighted(FolderPlus);
export const IconCompare = weighted(GitCompareArrows);
export const IconHash = weighted(Hash);
export const IconHistory = weighted(History);
export const IconInfo = weighted(Info);
export const IconSystem = weighted(Monitor);
export const IconMoon = weighted(Moon);
export const IconRefresh = weighted(RefreshCw);
export const IconSearch = weighted(Search);
export const IconSettings = weighted(Settings);
export const IconVerify = weighted(ShieldCheck);
export const IconSun = weighted(Sun);
export const IconTrash = weighted(Trash2);
export const IconClose = weighted(X);
