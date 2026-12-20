import { useEffect, useRef, type ReactNode } from "react";
import { Command } from "cmdk";
import gsap from "gsap";
import { NAV } from "@/lib/nav";
import { dur, ease, motionDuration } from "@/lib/motion";
import { Kbd } from "@/components/ui/kbd";
import {
  IconAddFiles,
  IconAddFolder,
  IconChecksum,
  IconCompare,
  IconDuplicates,
  IconExport,
  IconClose,
  IconMoon,
  IconSearch,
  IconSun,
  IconSystem,
  IconTrash,
  type IconComponent,
} from "@/components/icons";
import { useUiStore, type Theme } from "@/store/ui";
import { useHashStore } from "@/store/hash";
import { useVerifyStore } from "@/store/verify";
import { useDupesStore } from "@/store/dupes";
import { useCompareStore } from "@/store/compare";
import { useJobsStore } from "@/store/jobs";
import { requestExport } from "@/store/export";

interface Entry {
  id: string;
  label: string;
  icon: IconComponent;
  keys?: string[];
  keywords?: string[];
  disabled?: boolean;
  run: () => void;
}

const GROUP =
  "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-text-3";

function Row({ entry }: { entry: Entry }) {
  const Icon = entry.icon;
  return (
    <Command.Item
      value={`${entry.label} ${entry.id}`}
      keywords={entry.keywords}
      disabled={entry.disabled}
      onSelect={entry.run}
      className="flex min-h-8 cursor-default items-center gap-2.5 rounded-sm px-2.5 text-sm text-text-2 data-[disabled=true]:opacity-45 data-[selected=true]:bg-hover data-[selected=true]:text-text-1"
    >
      <Icon className="text-text-3" />
      <span className="min-w-0 flex-1 truncate">{entry.label}</span>
      {entry.keys && <Kbd keys={entry.keys} />}
    </Command.Item>
  );
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Command.Group heading={heading} className={GROUP}>
      {children}
    </Command.Group>
  );
}

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  const setOpen = useUiStore((s) => s.setPaletteOpen);
  const setView = useUiStore((s) => s.setView);
  const updateSettings = useUiStore((s) => s.updateSettings);
  const theme = useUiStore((s) => s.settings.theme);
  const rows = useHashStore((s) => s.rows.length);
  const job = useJobsStore((s) => s.order.length > 0);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    gsap.fromTo(
      panelRef.current,
      { y: -6, opacity: 0 },
      { y: 0, opacity: 1, duration: motionDuration(dur.ui), ease: ease.settle },
    );
  }, [open]);

  if (!open) return null;

  const close = () => setOpen(false);
  const run = (fn: () => void) => () => {
    close();
    fn();
  };

  const actions: Entry[] = [
    { id: "add-files", label: "Add files", icon: IconAddFiles, keys: ["mod", "O"], keywords: ["hash", "open"], run: run(() => void useHashStore.getState().pickFiles()) },
    { id: "add-folder", label: "Add folder", icon: IconAddFolder, keys: ["mod", "shift", "O"], keywords: ["hash", "directory"], run: run(() => void useHashStore.getState().pickFolder()) },
    { id: "verify-list", label: "Verify a checksum file", icon: IconChecksum, keywords: ["sha256sums", "sums", "check"], run: run(() => void useVerifyStore.getState().pickChecksumAndRun()) },
    { id: "compare", label: "Compare two files or folders", icon: IconCompare, keywords: ["diff"], run: run(() => { setView("compare"); void useCompareStore.getState().pick(useCompareStore.getState().a ? "b" : "a", true); }) },
    { id: "dupes", label: "Find duplicates", icon: IconDuplicates, keywords: ["dedupe", "space"], run: run(() => { setView("duplicates"); void useDupesStore.getState().pickAndRun(); }) },
    { id: "export", label: "Export results", icon: IconExport, disabled: rows === 0, keywords: ["save", "sha256sums"], run: run(() => { setView("hash"); requestExport(); }) },
    { id: "clear", label: "Clear results", icon: IconTrash, disabled: rows === 0, run: run(() => useHashStore.getState().clear()) },
    { id: "cancel", label: "Cancel the running job", icon: IconClose, keys: ["esc"], disabled: !job, run: run(() => void useJobsStore.getState().cancel()) },
  ];

  const themes: { value: Theme; label: string; icon: IconComponent }[] = [
    { value: "dark", label: "Dark theme", icon: IconMoon },
    { value: "light", label: "Light theme", icon: IconSun },
    { value: "system", label: "Match the system theme", icon: IconSystem },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-scrim px-6 pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div ref={panelRef} className="w-[600px] max-w-full">
        <Command
          loop
          label="Command palette"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              close();
            }
          }}
          className="overflow-hidden rounded-md bg-raised text-text-1 shadow-lift"
        >
          <div className="flex h-11 items-center gap-2.5 px-3.5 hairline-b">
            <IconSearch className="text-text-3" />
            <Command.Input
              autoFocus
              placeholder="Search or run a command, like verify or theme"
              className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-text-4 focus-visible:outline-none"
            />
          </div>
          <Command.List className="max-h-[min(60vh,440px)] overflow-y-auto p-1.5">
            <Command.Empty className="px-3 py-6 text-center text-sm text-text-3">
              Nothing matches. Try a view name, or words like hash, verify, theme.
            </Command.Empty>
            <Group heading="Actions">
              {actions.map((a) => (
                <Row key={a.id} entry={a} />
              ))}
            </Group>
            <Group heading="Go to">
              {NAV.map((n) => (
                <Row key={n.id} entry={{ id: `go-${n.id}`, label: n.label, icon: n.icon, keys: ["mod", n.key], run: run(() => setView(n.id)) }} />
              ))}
            </Group>
            <Group heading="Theme">
              {themes.map((t) => (
                <Row
                  key={t.value}
                  entry={{
                    id: `theme-${t.value}`,
                    label: theme === t.value ? `${t.label} (current)` : t.label,
                    icon: t.icon,
                    run: run(() => updateSettings({ theme: t.value })),
                  }}
                />
              ))}
            </Group>
          </Command.List>
          <div className="flex items-center gap-3 px-3.5 py-2 text-xs text-text-3 hairline-t">
            <span className="flex items-center gap-1.5">
              <Kbd keys={["↑"]} />
              <Kbd keys={["↓"]} /> to move
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd keys={["enter"]} /> to run
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd keys={["esc"]} /> to close
            </span>
          </div>
        </Command>
      </div>
    </div>
  );
}
