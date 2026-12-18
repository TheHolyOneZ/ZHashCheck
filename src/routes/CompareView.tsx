// Copyright (c) 2026 TheHolyOneZ

import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { toast } from "sonner";
import { ArrowLeftRight, File, FolderOpen, GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HashCell } from "@/components/HashCell";
import { differenceCount, useCompareStore } from "@/store/compare";
import { errMsg, formatBytes } from "@/lib/format";
import { useContextMenu } from "@/hooks/useContextMenu";
import { useUiStore } from "@/store/ui";
import type { CompareReport } from "@/bindings/CompareReport";

type Bucket = "identical" | "differ" | "sizeDiffer" | "onlyA" | "onlyB";

function PathInput({ side }: { side: "a" | "b" }) {
  const path = useCompareStore((s) => s[side]);
  const select = useCompareStore((s) => s.select);
  const run = useCompareStore((s) => s.run);
  const label = side.toUpperCase();

  async function pick(directory: boolean) {
    try {
      const value = await openDialog({ directory });
      if (typeof value === "string") select({ [side]: value });
    } catch (error) {
      toast.error(errMsg(error));
    }
  }

  return (
    <div className="flex items-center gap-2">
      <label className="text-xs font-medium" htmlFor={side}>{label}</label>
      <Input id={side} value={path} title={path} className="min-w-0 font-mono text-xs"
        onChange={(e) => select({ [side]: e.target.value }, false)}
        onKeyDown={(e) => { if (e.key === "Enter") run(); }}
        placeholder="Drop a file or folder, or enter a path" />
      <Button variant="outline" size="sm" onClick={() => pick(false)} aria-label={"Pick file " + label}>
        <File className="h-4 w-4" /> File
      </Button>
      <Button variant="outline" size="sm" onClick={() => pick(true)} aria-label={"Pick folder " + label}>
        <FolderOpen className="h-4 w-4" /> Folder
      </Button>
    </div>
  );
}

export function CompareView() {
  const { a, b, select, run, stop, busy, report, error, includeHidden } = useCompareStore();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <h1 className="text-sm font-semibold">Compare</h1>
        <span className="ml-3 text-xs text-muted-foreground">
          Drop two files or two folders together or one at a time.
        </span>
      </header>
      <div className="space-y-4 overflow-auto p-4">
        <Card>
          <CardHeader>
            <CardTitle>Files or folders</CardTitle>
            <p className="text-xs text-muted-foreground">
              Comparison starts when both sides are selected. Folders are matched by relative path.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <PathInput side="a" />
            <PathInput side="b" />
            <div className="flex flex-wrap items-center gap-2">
              <label className="mr-auto flex items-center gap-2 text-xs">
                <input type="checkbox" className="accent-primary" checked={includeHidden}
                  onChange={(e) => {
                    useCompareStore.setState({ includeHidden: e.target.checked });
                    select({});
                  }} />
                Include hidden files
              </label>
              <Button size="sm" variant="ghost" disabled={!a && !b} onClick={() => select({ a: "", b: "" })}>Clear</Button>
              <Button size="sm" variant="outline" disabled={!a && !b} onClick={() => select({ a: b, b: a })}>
                <ArrowLeftRight className="h-4 w-4" /> Swap
              </Button>
              {busy ? (
                <Button size="sm" variant="outline" onClick={stop}>Cancel comparison</Button>
              ) : (
                <Button size="sm" onClick={run} disabled={!a || !b}>
                  <GitCompareArrows className="h-4 w-4" /> Compare
                </Button>
              )}
            </div>
            {busy && <p className="text-xs" role="status">Comparing…</p>}
            {error && <p role="alert" className="break-all text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          </CardContent>
        </Card>
        {report && <Results report={report} />}
      </div>
    </div>
  );
}

function Results({ report }: { report: CompareReport }) {
  const density = useUiStore((s) => s.density);
  const rowPad = density === "compact" ? "px-2 py-1" : "px-2 py-1.5";
  const counts = {
    differ: report.differ.length,
    sizeDiffer: report.sizeDiffer.length,
    onlyA: report.onlyA.length,
    onlyB: report.onlyB.length,
    identical: report.identical.length,
  };
  const [bucket, setBucket] = useState<Bucket>(() => {
    const order: Bucket[] = ["differ", "sizeDiffer", "onlyA", "onlyB"];
    return order.find((id) => counts[id]) ?? "identical";
  });
  const changes = differenceCount(report);
  let summary = changes ? "Differences found" : "No differences found";
  if (report.singleFile) {
    summary = changes ? "File contents differ" : "File contents match";
    if (counts.sizeDiffer) summary = "File sizes differ";
  }
  const pair = report.identical[0] ?? report.differ[0] ?? report.sizeDiffer[0];
  return (
    <Card>
      <CardHeader>
        <CardTitle role="status" className={changes ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
          {summary}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {report.singleFile && pair ? (
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-3">
              <span>A · {pair.sizeA.toLocaleString()} bytes</span>
              {pair.hashA && <HashCell className="min-w-0 flex-1" algo={report.algo} hex={pair.hashA} full />}
            </div>
            <div className="flex items-center gap-3">
              <span>B · {pair.sizeB.toLocaleString()} bytes</span>
              {pair.hashB && <HashCell className="min-w-0 flex-1" algo={report.algo} hex={pair.hashB} full />}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Tab on={bucket === "differ"}      onClick={() => setBucket("differ")}      label="Differ"      count={counts.differ}     tone="rose" />
              <Tab on={bucket === "sizeDiffer"}  onClick={() => setBucket("sizeDiffer")}  label="Size differ" count={counts.sizeDiffer} tone="rose" />
              <Tab on={bucket === "onlyA"}       onClick={() => setBucket("onlyA")}       label="Only in A"   count={counts.onlyA}      tone="amber" />
              <Tab on={bucket === "onlyB"}       onClick={() => setBucket("onlyB")}       label="Only in B"   count={counts.onlyB}      tone="amber" />
              <Tab on={bucket === "identical"}   onClick={() => setBucket("identical")}   label="Identical"   count={counts.identical}  tone="emerald" />
            </div>
            <div className="mt-3 max-h-[60vh] overflow-auto rounded-md border">
              {renderBucket(report, bucket, rowPad, report.rootA, report.rootB)}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Tab({ on, onClick, label, count, tone }: {
  on: boolean; onClick: () => void; label: string; count: number;
  tone: "emerald" | "rose" | "amber";
}) {
  const toneCls = {
    emerald: "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10",
    rose: "text-rose-700 dark:text-rose-300 bg-rose-500/10",
    amber: "text-amber-700 dark:text-amber-300 bg-amber-500/10",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition " +
        (on ? `${toneCls} ring-1 ring-inset ring-current` : "text-muted-foreground hover:text-foreground")
      }
    >
      {label}
      <span className="rounded bg-background/50 px-1 text-[10px]">{count}</span>
    </button>
  );
}

function renderBucket(r: CompareReport, b: Bucket, rowPad: string, rootA: string, rootB: string) {
  if (b === "onlyA" || b === "onlyB") {
    const list = b === "onlyA" ? r.onlyA : r.onlyB;
    const side: "a" | "b" = b === "onlyA" ? "a" : "b";
    if (!list.length) return <Empty />;
    return list.map((e, i) => (
      <Row
        key={`${e.rel}-${i}`}
        path={e.rel}
        meta={formatBytes(Number(e.size))}
        rowPad={rowPad}
        rootA={rootA}
        rootB={rootB}
        side={side}
      />
    ));
  }
  const list = b === "identical" ? r.identical : b === "differ" ? r.differ : r.sizeDiffer;
  if (!list.length) return <Empty />;
  return list.map((e, i) => (
    <Row
      key={`${e.rel}-${i}`}
      path={e.rel}
      meta={`${formatBytes(Number(e.sizeA))} / ${formatBytes(Number(e.sizeB))}`}
      rowPad={rowPad}
      rootA={rootA}
      rootB={rootB}
      side="both"
    />
  ));
}

function joinPath(root: string, rel: string) {
  if (!root) return rel;
  const sep = root.includes("\\") && !root.includes("/") ? "\\" : "/";
  const trimmed = root.endsWith(sep) ? root.slice(0, -1) : root;
  return `${trimmed}${sep}${rel}`;
}

async function copy(text: string, label: string) {
  try {
    await writeText(text);
    toast.success(`${label} copied`);
  } catch (e) {
    toast.error(`Copy failed: ${errMsg(e)}`);
  }
}

function Row({
  path,
  meta,
  rowPad,
  rootA,
  rootB,
  side,
}: {
  path: string;
  meta: string;
  rowPad: string;
  rootA: string;
  rootB: string;
  side: "a" | "b" | "both";
}) {
  const onContextMenu = useContextMenu(() => {
    const items: Array<{ label: string; onSelect: () => void } | { type: "separator" }> = [
      { label: "Copy relative path", onSelect: () => copy(path, "Path") },
    ];
    if (side === "a" || side === "both") {
      items.push({ label: "Copy full path in A", onSelect: () => copy(joinPath(rootA, path), "Path") });
    }
    if (side === "b" || side === "both") {
      items.push({ label: "Copy full path in B", onSelect: () => copy(joinPath(rootB, path), "Path") });
    }
    return items;
  });
  return (
    <div
      className={`flex items-center gap-2 border-b text-[12px] last:border-0 ${rowPad}`}
      onContextMenu={onContextMenu}
    >
      <span className="flex-1 truncate font-mono" title={path}>{path}</span>
      <span className="text-[10px] text-muted-foreground">{meta}</span>
    </div>
  );
}

function Empty() {
  return <div className="p-6 text-center text-xs text-muted-foreground">No entries.</div>;
}
