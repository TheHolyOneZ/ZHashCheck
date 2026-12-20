import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented, type SegmentOption } from "@/components/ui/segmented";
import { HashCell } from "@/components/HashCell";
import { Seal } from "@/components/Seal";
import { EmptyState, Notice, ViewHeader } from "@/components/layout";
import { IconCompare, IconFile, IconFolder, IconSwap } from "@/components/icons";
import { useCompareStore, differenceCount, type Side } from "@/store/compare";
import { useDensity } from "@/store/ui";
import { baseName, formatBytes, plural } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { useContextMenu } from "@/hooks/useContextMenu";
import { cn } from "@/lib/utils";
import type { CompareReport } from "@/bindings/CompareReport";
import type { MenuEntry } from "@/store/contextMenu";

type Bucket = "differ" | "sizeDiffer" | "onlyA" | "onlyB" | "identical" | "errors";

function joinPath(root: string, rel: string) {
  if (!rel) return root;
  const sep = root.includes("\\") && !root.includes("/") ? "\\" : "/";
  return `${root.endsWith(sep) ? root.slice(0, -1) : root}${sep}${rel}`;
}

function SideInput({ side }: { side: Side }) {
  const value = useCompareStore((s) => s[side]);
  const setSide = useCompareStore((s) => s.setSide);
  const pick = useCompareStore((s) => s.pick);
  const run = useCompareStore((s) => s.run);
  const label = side.toUpperCase();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={`side-${side}`} className="data w-4 shrink-0 text-center text-[12px] font-semibold text-text-3">
        {label}
      </label>
      <Input
        id={`side-${side}`}
        data
        value={value}
        title={value}
        onChange={(e) => setSide(side, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void run();
        }}
        placeholder={side === "a" ? "/mnt/backup/photos" : "/home/you/Photos"}
      />
      <Button variant="secondary" size="md" icon={<IconFile />} labelClassName="cq-label" onClick={() => void pick(side, false)} title={`Pick a file for ${label}`}>
        File
      </Button>
      <Button variant="secondary" size="md" icon={<IconFolder />} labelClassName="cq-label" onClick={() => void pick(side, true)} title={`Pick a folder for ${label}`}>
        Folder
      </Button>
    </div>
  );
}

function Row({
  path,
  meta,
  side,
  report,
  pad,
  message,
}: {
  path: string;
  meta?: string;
  side: "a" | "b" | "both";
  report: CompareReport;
  pad: string;
  message?: string;
}) {
  const onContextMenu = useContextMenu(() => {
    const items: MenuEntry[] = [{ label: "Copy relative path", onSelect: () => void copyText(path, "Path") }];
    if (side !== "b") items.push({ label: "Copy full path in A", onSelect: () => void copyText(joinPath(report.rootA, path), "Path") });
    if (side !== "a") items.push({ label: "Copy full path in B", onSelect: () => void copyText(joinPath(report.rootB, path), "Path") });
    return items;
  });
  return (
    <div className={cn("flex min-w-0 items-baseline gap-3 hairline-b", pad)} onContextMenu={onContextMenu}>
      {message != null && (
        <span className="data w-4 shrink-0 text-center text-[11px] font-semibold text-text-3">{side.toUpperCase()}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="data block truncate text-[12.5px] text-text-1" title={path}>
          {path || "(the file itself)"}
        </span>
        {message && <span className="selectable block truncate text-sm text-warn">{message}</span>}
      </span>
      {meta && <span className="data shrink-0 text-[11px] text-text-3">{meta}</span>}
    </div>
  );
}

function SingleFileResult({ report }: { report: CompareReport }) {
  const pair = report.identical[0] ?? report.differ[0] ?? report.sizeDiffer[0];
  const same = report.identical.length > 0;
  const sizeDiffers = report.sizeDiffer.length > 0;
  if (!pair) {
    return (
      <div className="space-y-2">
        {report.errors.map((e) => (
          <Notice key={e.side}>
            {e.side.toUpperCase()}: {e.message}
          </Notice>
        ))}
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-center gap-4">
        <Seal verdict={same ? "pass" : "fail"} size={48} stamp />
        <div className="min-w-0">
          <div className={cn("text-lg font-bold", same ? "text-pass" : "text-fail")}>
            {same ? "Same content" : sizeDiffers ? "Different sizes" : "Different content"}
          </div>
          <div className="text-sm text-text-2">
            {same
              ? `${baseName(report.rootA)} and ${baseName(report.rootB)} are byte for byte the same.`
              : sizeDiffers
                ? "The sizes differ, so the files can't be the same. Nothing was read."
                : "Same size, but the bytes differ."}
          </div>
        </div>
      </div>
      <div className="cq mt-5 space-y-3">
        {(["a", "b"] as const).map((side) => {
          const hex = side === "a" ? pair.hashA : pair.hashB;
          const size = side === "a" ? pair.sizeA : pair.sizeB;
          const root = side === "a" ? report.rootA : report.rootB;
          return (
            <div key={side} className="min-w-0">
              <div className="flex items-baseline gap-3">
                <span className="data w-4 text-center text-[12px] font-semibold text-text-3">{side.toUpperCase()}</span>
                <span className="data min-w-0 flex-1 truncate text-[12.5px]" title={root}>
                  {root}
                </span>
                <span className="data shrink-0 text-[11px] text-text-3">{size.toLocaleString()} bytes</span>
              </div>
              {hex && <HashCell algo={report.algo} hex={hex} className="mt-1 pl-7" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FolderResult({ report }: { report: CompareReport }) {
  const density = useDensity();
  const pad = density === "compact" ? "px-5 py-1" : "px-5 py-2";
  const counts: Record<Bucket, number> = {
    differ: report.differ.length,
    sizeDiffer: report.sizeDiffer.length,
    onlyA: report.onlyA.length,
    onlyB: report.onlyB.length,
    identical: report.identical.length,
    errors: report.errors.length,
  };
  const firstNonEmpty = (["differ", "sizeDiffer", "onlyA", "onlyB", "errors"] as Bucket[]).find((b) => counts[b] > 0) ?? "identical";
  const [bucket, setBucket] = useState<Bucket>(firstNonEmpty);
  useEffect(() => setBucket(firstNonEmpty), [report, firstNonEmpty]);

  const options: SegmentOption<Bucket>[] = [
    { value: "differ", label: "Changed", count: counts.differ, tone: "fail", title: "Same path and size, different content" },
    { value: "sizeDiffer", label: "Size differs", count: counts.sizeDiffer, tone: "fail" },
    { value: "onlyA", label: "Only in A", count: counts.onlyA, tone: "warn" },
    { value: "onlyB", label: "Only in B", count: counts.onlyB, tone: "warn" },
    { value: "identical", label: "Same", count: counts.identical, tone: "pass" },
    ...(counts.errors ? [{ value: "errors" as Bucket, label: "Unreadable", count: counts.errors, tone: "warn" as const }] : []),
  ];

  const rows = useMemo(() => {
    switch (bucket) {
      case "onlyA":
        return report.onlyA.map((e) => <Row key={e.rel} path={e.rel} meta={formatBytes(e.size)} side="a" report={report} pad={pad} />);
      case "onlyB":
        return report.onlyB.map((e) => <Row key={e.rel} path={e.rel} meta={formatBytes(e.size)} side="b" report={report} pad={pad} />);
      case "errors":
        return report.errors.map((e, i) => (
          <Row key={`${e.rel}-${e.side}-${i}`} path={e.rel} side={e.side} message={e.message} report={report} pad={pad} />
        ));
      default: {
        const list = bucket === "identical" ? report.identical : bucket === "differ" ? report.differ : report.sizeDiffer;
        return list.map((e) => (
          <Row
            key={e.rel}
            path={e.rel}
            meta={e.sizeA === e.sizeB ? formatBytes(e.sizeA) : `${formatBytes(e.sizeA)} in A, ${formatBytes(e.sizeB)} in B`}
            side="both"
            report={report}
            pad={pad}
          />
        ));
      }
    }
  }, [bucket, report, pad]);

  const diff = differenceCount(report);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-5 pb-3">
        <Seal verdict={diff === 0 && !counts.errors ? "pass" : "fail"} size={22} />
        <span className="text-md font-semibold">
          {diff === 0 ? "No differences" : `${plural(diff, "difference")}`}
          {counts.errors > 0 && <span className="text-warn">, {plural(counts.errors, "path")} unreadable</span>}
        </span>
        <span className="text-sm text-text-3">
          {plural(counts.identical + counts.differ + counts.sizeDiffer, "path")} in both
        </span>
      </div>
      <div className="shrink-0 overflow-x-auto px-5 pb-3">
        <Segmented label="Show" value={bucket} onChange={setBucket} options={options} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto hairline-t">
        {rows.length ? (
          rows
        ) : (
          <p className="px-5 py-8 text-center text-sm text-text-3">
            {bucket === "identical" ? "No file is the same on both sides." : "Nothing here."}
          </p>
        )}
      </div>
    </div>
  );
}

export function CompareView() {
  const s = useCompareStore();
  const ready = !!s.a && !!s.b;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader title="Compare" note="Folders are matched by relative path, so a renamed file shows on both sides." />
      <div className="cq shrink-0 space-y-2 px-5 pb-4 pt-4">
        <SideInput side="a" />
        <SideInput side="b" />
        <div className="flex flex-wrap items-center gap-2 pl-6">
          {s.busy ? (
            <Button variant="secondary" size="md" kbd={["esc"]} onClick={s.cancel}>
              Cancel
            </Button>
          ) : (
            <Button variant="primary" size="md" icon={<IconCompare />} disabled={!ready} onClick={() => void s.run()}>
              Compare
            </Button>
          )}
          <Button variant="quiet" size="md" icon={<IconSwap />} disabled={s.busy || (!s.a && !s.b)} onClick={s.swap}>
            Swap
          </Button>
          {s.busy && <span className="text-sm text-text-3">Reading both sides. Progress shows at the bottom.</span>}
        </div>
        {s.error && <Notice onDismiss={s.clear}>{s.error}</Notice>}
        {s.notice && <Notice tone="plain" onDismiss={s.clear}>{s.notice}</Notice>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col pt-4 hairline-t">
        {s.report ? (
          s.report.singleFile ? (
            <div className="min-h-0 flex-1 overflow-auto px-5 pb-5">
              <SingleFileResult report={s.report} />
            </div>
          ) : (
            <FolderResult report={s.report} />
          )
        ) : (
          !s.busy && (
            <EmptyState icon={IconCompare} title="Pick two files or two folders">
              Drop them on the window together or one at a time. The comparison starts once both sides are filled.
            </EmptyState>
          )
        )}
      </div>
    </div>
  );
}
