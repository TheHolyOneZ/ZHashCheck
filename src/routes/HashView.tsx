import { useMemo, useRef, type CSSProperties } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { HashCell } from "@/components/HashCell";
import { ExportDialog } from "@/components/ExportDialog";
import { EmptyState, ViewHeader } from "@/components/layout";
import {
  IconAddFiles,
  IconAddFolder,
  IconExport,
  IconFingerprint,
  IconTrash,
} from "@/components/icons";
import { useHashStore, type HashRow } from "@/store/hash";
import { useDensity, useUiStore } from "@/store/ui";
import { useJobsStore } from "@/store/jobs";
import { requestExport } from "@/store/export";
import { ALL_ALGOS, algoLabel, formatBytes, formatDuration, isLegacy, plural, sortAlgos } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { useContextMenu } from "@/hooks/useContextMenu";
import { cn } from "@/lib/utils";
import type { Algo } from "@/bindings/Algo";
import type { MenuEntry } from "@/store/contextMenu";

const VIRT_THRESHOLD = 150;

function AlgoChips() {
  const algos = useUiStore((s) => s.settings.defaultAlgos);
  const update = useUiStore((s) => s.updateSettings);
  const toggle = (a: Algo) => {
    const next = algos.includes(a) ? algos.filter((x) => x !== a) : sortAlgos([...algos, a]);
    update({ defaultAlgos: next });
  };
  return (
    <div className="cq flex shrink-0 items-start gap-3 px-5 py-2.5 hairline-b">
      <span id="algos-label" className="mt-[5px] shrink-0 text-xs font-medium text-text-3">
        Algorithms
      </span>
      <div role="group" aria-labelledby="algos-label" className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {ALL_ALGOS.map((a) => {
          const on = algos.includes(a);
          return (
            <button
              key={a}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(a)}
              title={isLegacy(a) ? `${algoLabel(a)} is broken for security. Use it only to match an old list.` : undefined}
              className={cn(
                "inline-flex h-6 items-center gap-1.5 rounded-xs px-2 text-xs font-medium tabular-nums transition-colors duration-ui",
                on
                  ? "bg-accent-soft text-text-1 shadow-[inset_0_0_0_1px_var(--accent-line)]"
                  : "text-text-3 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-text-1 hover:shadow-[inset_0_0_0_1px_var(--line-3)]",
              )}
            >
              {isLegacy(a) && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-warn" />}
              {algoLabel(a)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RowBody({ r }: { r: HashRow }) {
  const entries = sortAlgos(Object.keys(r.hashes) as Algo[]).map((a) => [a, r.hashes[a]!] as const);
  return (
    <>
      <div className="flex min-w-0 items-baseline gap-3">
        <div className="data min-w-0 flex-1 truncate text-[12.5px] text-text-1" title={r.path}>
          {r.path}
        </div>
        {!r.error && (
          <div className="data shrink-0 text-[11px] text-text-3">
            {formatBytes(r.bytes)}
            <span className="cq-label ml-2.5">{formatDuration(r.tookMs / 1000)}</span>
          </div>
        )}
      </div>
      {r.error ? (
        <div className="mt-1 text-sm text-fail">{r.error}</div>
      ) : (
        <div className="mt-1.5 flex flex-col gap-0.5">
          {entries.map(([algo, hex]) => (
            <HashCell key={algo} algo={algo} hex={hex} />
          ))}
        </div>
      )}
    </>
  );
}

function RowItem({
  r,
  refCb,
  index,
  className,
  style,
}: {
  r: HashRow;
  refCb?: (el: HTMLElement | null) => void;
  index?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const running = useHashStore((s) => s.running);
  const onContextMenu = useContextMenu(() => {
    const sha256 = r.hashes.sha256;
    const all = sortAlgos(Object.keys(r.hashes) as Algo[])
      .map((a) => `${algoLabel(a)}: ${r.hashes[a]}`)
      .join("\n");
    const items: MenuEntry[] = [
      { label: "Copy path", onSelect: () => void copyText(r.path, "Path") },
      ...(sha256 ? [{ label: "Copy as a sha256sum line", onSelect: () => void copyText(`${sha256}  ${r.path}`, "Line") }] : []),
      { label: "Copy all hashes", disabled: !all, onSelect: () => void copyText(all, "Hashes") },
      { type: "separator" },
      { label: "Hash this file again", disabled: running, onSelect: () => void useHashStore.getState().start([r.path], { replace: false }) },
      { label: "Remove from the list", note: "The file itself stays where it is", onSelect: () => useHashStore.getState().removeRow(r.id) },
    ];
    return items;
  });
  return (
    <div ref={refCb} data-index={index} className={className} style={style} onContextMenu={onContextMenu}>
      <RowBody r={r} />
    </div>
  );
}

function Skeleton() {
  return (
    <div className="px-5 py-4" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="py-3 hairline-b" style={{ opacity: 1 - i * 0.25 }}>
          <div className="h-3 w-2/5 animate-pulse rounded-xs bg-line-2" />
          <div className="mt-2.5 h-2.5 w-3/5 animate-pulse rounded-xs bg-line-1" />
          <div className="mt-1.5 h-2.5 w-1/2 animate-pulse rounded-xs bg-line-1" />
        </div>
      ))}
    </div>
  );
}

export function HashView() {
  const rows = useHashStore((s) => s.rows);
  const running = useHashStore((s) => s.running);
  const jobId = useHashStore((s) => s.jobId);
  const density = useDensity();
  const algoCount = useUiStore((s) => s.settings.defaultAlgos.length);
  const cancel = useJobsStore((s) => s.cancel);
  const pad = density === "compact" ? "px-5 py-1.5" : "px-5 py-3";

  const parentRef = useRef<HTMLDivElement>(null);
  const estimate = 32 + algoCount * 22 + (density === "compact" ? 12 : 24);
  const useVirt = rows.length >= VIRT_THRESHOLD;
  const virt = useVirtualizer({
    count: useVirt ? rows.length : 0,
    getScrollElement: () => parentRef.current,
    estimateSize: () => estimate,
    measureElement: (el) => el.getBoundingClientRect().height,
    overscan: 8,
  });

  const totals = useMemo(() => {
    let bytes = 0;
    let errors = 0;
    for (const r of rows) {
      bytes += r.bytes || 0;
      if (r.error) errors++;
    }
    return { bytes, errors };
  }, [rows]);

  const { pickFiles, pickFolder, clear } = useHashStore.getState();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader
        title="Hash"
        note="Each file is read once for every algorithm you pick."
        actions={
          <>
            <Button variant="secondary" icon={<IconAddFiles />} labelClassName="cq-label" onClick={pickFiles} title="Add files">
              Add files
            </Button>
            <Button variant="secondary" icon={<IconAddFolder />} labelClassName="cq-label" onClick={pickFolder} title="Add folder">
              Add folder
            </Button>
            {running ? (
              <Button variant="quiet" kbd={["esc"]} onClick={() => jobId && void cancel(jobId)}>
                Cancel
              </Button>
            ) : (
              rows.length > 0 && (
                <>
                  <Button variant="quiet" icon={<IconExport />} labelClassName="cq-label" onClick={requestExport} title="Export">
                    Export
                  </Button>
                  <Button variant="quiet" icon={<IconTrash />} labelClassName="cq-label" onClick={clear} title="Clear the list">
                    Clear
                  </Button>
                </>
              )
            )}
          </>
        }
      />
      <AlgoChips />

      <div ref={parentRef} className="cq min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? (
          running ? (
            <Skeleton />
          ) : (
            <EmptyState
              icon={IconFingerprint}
              title="Drop files anywhere to hash them"
              actions={
                <>
                  <Button variant="primary" size="md" kbd={["mod", "O"]} onClick={pickFiles}>
                    Add files
                  </Button>
                  <Button variant="secondary" size="md" kbd={["mod", "shift", "O"]} onClick={pickFolder}>
                    Add folder
                  </Button>
                </>
              }
            >
              {algoCount === 0
                ? "Turn on at least one algorithm above first."
                : "Each file is read once, however many algorithms you turn on above. Click a hash to copy it."}
            </EmptyState>
          )
        ) : useVirt ? (
          <div className="relative" style={{ height: virt.getTotalSize() }}>
            {virt.getVirtualItems().map((vi) => {
              const r = rows[vi.index];
              if (!r) return null;
              return (
                <RowItem
                  key={r.id}
                  r={r}
                  refCb={virt.measureElement}
                  index={vi.index}
                  className={cn("absolute left-0 right-0 hairline-b", pad)}
                  style={{ top: vi.start }}
                />
              );
            })}
          </div>
        ) : (
          rows.map((r) => <RowItem key={r.id} r={r} className={cn("hairline-b", pad)} />)
        )}
      </div>

      {rows.length > 0 && (
        <div className="flex shrink-0 items-center gap-4 px-5 py-1.5 text-xs text-text-3 hairline-t">
          <span>
            {plural(rows.length, "file")}, <span className="data text-[11px]">{formatBytes(totals.bytes)}</span>
          </span>
          {totals.errors > 0 && <span className="text-fail">{plural(totals.errors, "file")} couldn't be read</span>}
          <span className="ml-auto flex items-center gap-1.5 max-[900px]:hidden">
            Right-click a row for more, or press <Kbd keys={["mod", "K"]} />
          </span>
        </div>
      )}
      <ExportDialog />
    </div>
  );
}
