import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/switch";
import { Ridge, HexShort } from "@/components/Fingerprint";
import { EmptyState, Notice, ViewHeader } from "@/components/layout";
import { IconAddFolder, IconClose, IconDuplicates, IconTrash } from "@/components/icons";
import { useDupesStore, selectionBytes } from "@/store/dupes";
import { useDensity } from "@/store/ui";
import { formatBytes, plural } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { useContextMenu } from "@/hooks/useContextMenu";
import { cn } from "@/lib/utils";
import type { DuplicateGroup } from "@/bindings/DuplicateGroup";
import type { DuplicateFile } from "@/bindings/DuplicateFile";
import type { MenuEntry } from "@/store/contextMenu";

function FileRow({ g, f, pad }: { g: DuplicateGroup; f: DuplicateFile; pad: string }) {
  const selected = useDupesStore((s) => s.selected.has(f.path));
  const { toggle, keepOnly, trashOne } = useDupesStore.getState();
  const onContextMenu = useContextMenu(() => {
    const items: MenuEntry[] = [
      { label: "Copy path", onSelect: () => void copyText(f.path, "Path") },
      { label: "Copy hash", onSelect: () => void copyText(g.hash, "Hash") },
      { type: "separator" },
      { label: selected ? "Clear selection" : "Select for the Trash", onSelect: () => toggle(f.path) },
      { label: "Keep this copy, select the others", onSelect: () => keepOnly(g, f.path) },
      { type: "separator" },
      { label: "Move to Trash", danger: true, note: "The other copies stay", onSelect: () => void trashOne(f.path) },
    ];
    return items;
  });
  return (
    <div
      onClick={() => toggle(f.path)}
      onContextMenu={onContextMenu}
      className={cn(
        "flex min-w-0 cursor-default items-center gap-3 transition-colors duration-tap",
        pad,
        selected ? "bg-accent-soft" : "hover:bg-hover",
      )}
    >
      <Checkbox checked={selected} onChange={() => toggle(f.path)} label={`Select ${f.path}`} />
      <span className={cn("data min-w-0 flex-1 truncate text-[12.5px]", selected ? "text-text-1" : "text-text-2")} title={f.path}>
        {f.path}
      </span>
      {selected && <span className="shrink-0 text-xs font-medium text-fail">To Trash</span>}
    </div>
  );
}

function Group({ g, pad }: { g: DuplicateGroup; pad: string }) {
  return (
    <div className="pb-1 hairline-b">
      <div className="flex min-w-0 items-center gap-3 px-5 pb-1 pt-3">
        <Ridge hex={g.hash} />
        <HexShort hex={g.hash} head={8} tail={4} className="data text-[11px] text-text-3" />
        <span className="min-w-0 flex-1 truncate text-xs text-text-3">
          {plural(g.files.length, "copy", "copies")} of {formatBytes(g.sizeEach)}
        </span>
        <span className="data shrink-0 text-[11px] text-text-2">{formatBytes(g.wastedBytes)} extra</span>
      </div>
      {g.files.map((f) => (
        <FileRow key={f.path} g={g} f={f} pad={pad} />
      ))}
    </div>
  );
}

export function DuplicatesView() {
  const s = useDupesStore();
  const density = useDensity();
  const pad = density === "compact" ? "px-5 py-1" : "px-5 py-1.5";
  const n = s.selected.size;
  const r = s.report;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader
        title="Duplicates"
        note="Copies go to the Trash, never deleted for good."
        actions={
          n > 0 && (
            <Button
              variant="danger"
              icon={<IconTrash />}
              className="shadow-[inset_0_0_0_1px_var(--fail-line)]"
              onClick={() => void s.trashSelected()}
            >
              Move {plural(n, "file")} to Trash
            </Button>
          )
        }
      />

      <div className="cq shrink-0 px-5 py-4 hairline-b">
        <div className="mb-2 flex items-baseline gap-3">
          <h2 className="text-md font-semibold">Folders to scan</h2>
          <span className="cq-wide text-sm text-text-3">Subfolders are included. Same size first, then a quick check, then BLAKE3.</span>
        </div>
        {s.roots.length > 0 && (
          <div className="mb-3">
            {s.roots.map((root) => (
              <div key={root} className="group flex min-w-0 items-center gap-2 py-1 hairline-b">
                <span className="data min-w-0 flex-1 truncate text-[12.5px]" title={root}>
                  {root}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  icon={<IconClose size={14} />}
                  aria-label={`Stop scanning ${root}`}
                  title="Remove from the list"
                  disabled={s.busy}
                  onClick={() => s.removeRoot(root)}
                />
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" icon={<IconAddFolder />} disabled={s.busy} onClick={() => void s.addRoot()}>
            Add folder
          </Button>
          {s.busy ? (
            <Button variant="secondary" size="md" kbd={["esc"]} onClick={s.cancel}>
              Cancel
            </Button>
          ) : (
            <Button variant="primary" size="md" icon={<IconDuplicates />} disabled={!s.roots.length} onClick={() => void s.run()}>
              Find duplicates
            </Button>
          )}
          {s.busy && <span className="text-sm text-text-3">Scanning. Progress shows at the bottom.</span>}
        </div>
        {s.error && <Notice className="mt-3">{s.error}</Notice>}
        {s.notice && <Notice tone="plain" className="mt-3">{s.notice}</Notice>}
      </div>

      {r ? (
        <>
          <div className="cq flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 hairline-b">
            <span className="text-md font-semibold">
              {r.groups.length ? `${plural(r.groups.length, "group")}, ${formatBytes(r.totalWastedBytes)} to reclaim` : "No duplicates"}
            </span>
            <span className="cq-wide text-sm text-text-3">
              {plural(r.totalFilesScanned, "file")} scanned
              {r.linkedSkipped > 0 && `, ${plural(r.linkedSkipped, "hard link")} counted once`}
            </span>
            <span className="flex-1" />
            {r.groups.length > 0 && (
              <>
                <Button variant="quiet" onClick={s.selectExtras} title="Keeps the first file of each group">
                  Select all but the first
                </Button>
                {n > 0 && (
                  <Button variant="quiet" onClick={s.clearSelection}>
                    Clear selection
                  </Button>
                )}
              </>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {r.groups.length ? (
              r.groups.map((g) => <Group key={g.hash} g={g} pad={pad} />)
            ) : (
              <EmptyState icon={IconDuplicates} title="Every file is unique">
                No two files in these folders have the same content.
              </EmptyState>
            )}
          </div>
          {n > 0 && (
            <div className="flex shrink-0 items-center gap-3 px-5 py-2 text-sm hairline-t">
              <span className="text-text-2">
                {plural(n, "file")} selected, <span className="data text-[12px]">{formatBytes(selectionBytes(r, s.selected))}</span>
              </span>
              <span className="cq-wide text-text-3">One copy of each group always stays.</span>
            </div>
          )}
        </>
      ) : (
        !s.busy && (
          <EmptyState icon={IconDuplicates} title="Find files you have more than once">
            Add one or more folders, or drop them on the window. Nothing is moved until you pick files and confirm.
          </EmptyState>
        )
      )}
    </div>
  );
}
