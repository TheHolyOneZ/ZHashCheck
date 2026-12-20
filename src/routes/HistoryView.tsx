import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HashCell } from "@/components/HashCell";
import { EmptyState, Notice, ViewHeader } from "@/components/layout";
import { IconHistory, IconRefresh, IconSearch, IconTrash } from "@/components/icons";
import { clearHistory, getHistory } from "@/lib/ipc";
import { algoLabel, errMsg, formatBytes, plural, sortAlgos } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { useContextMenu } from "@/hooks/useContextMenu";
import { useDensity, useUiStore } from "@/store/ui";
import { useHashStore } from "@/store/hash";
import { useJobsStore } from "@/store/jobs";
import { confirm } from "@/store/confirm";
import { cn } from "@/lib/utils";
import type { HistoryEntry } from "@/bindings/HistoryEntry";
import type { Algo } from "@/bindings/Algo";
import type { MenuEntry } from "@/store/contextMenu";

const PAGE = 200;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function HistoryRow({ e, pad }: { e: HistoryEntry; pad: string }) {
  const algos = sortAlgos(Object.keys(e.hashes) as Algo[]).filter((a) => !!e.hashes[a]);
  const onContextMenu = useContextMenu(() => {
    const sha256 = e.hashes.sha256;
    const items: MenuEntry[] = [
      { label: "Copy path", onSelect: () => void copyText(e.path, "Path") },
      ...(sha256 ? [{ label: "Copy as a sha256sum line", onSelect: () => void copyText(`${sha256}  ${e.path}`, "Line") }] : []),
      { label: "Copy all hashes", onSelect: () => void copyText(algos.map((a) => `${algoLabel(a)}: ${e.hashes[a]}`).join("\n"), "Hashes") },
      { type: "separator" },
      {
        label: "Hash this file again",
        note: "Shows the result on the Hash tab",
        onSelect: () => {
          useUiStore.getState().setView("hash");
          void useHashStore.getState().start([e.path]);
        },
      },
    ];
    return items;
  });
  return (
    <div className={cn("hairline-b", pad)} onContextMenu={onContextMenu}>
      <div className="flex min-w-0 items-baseline gap-3">
        <span className="data min-w-0 flex-1 truncate text-[12.5px]" title={e.path}>
          {e.path}
        </span>
        <span className="data shrink-0 text-[11px] text-text-3">{formatBytes(e.bytes)}</span>
        <span className="cq-label shrink-0 text-xs text-text-3">{dateFormat.format(new Date(e.createdAt * 1000))}</span>
      </div>
      <div className="mt-1.5 flex flex-col gap-0.5">
        {algos.map((a) => (
          <HashCell key={a} algo={a} hex={e.hashes[a]!} />
        ))}
      </div>
    </div>
  );
}

export function HistoryView() {
  const density = useDensity();
  const pad = density === "compact" ? "px-5 py-1.5" : "px-5 py-3";
  const retention = useUiStore((s) => s.settings.historyRetentionDays);
  const hashRunning = useJobsStore((s) => Object.values(s.running).some((j) => j.kind === "hash"));
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async (q: string, offset = 0) => {
    const mine = ++seq.current;
    setBusy(true);
    setError(null);
    try {
      const page = await getHistory(PAGE, offset, q.trim() || null);
      if (mine !== seq.current) return;
      setEntries((prev) => (offset ? [...prev, ...page] : page));
      setMore(page.length === PAGE);
    } catch (e) {
      if (mine === seq.current) setError(errMsg(e));
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(query), query ? 200 : 0);
    return () => clearTimeout(t);
  }, [query, load]);

  const queryRef = useRef(query);
  queryRef.current = query;
  const wasRunning = useRef(hashRunning);
  useEffect(() => {
    if (wasRunning.current && !hashRunning) void load(queryRef.current);
    wasRunning.current = hashRunning;
  }, [hashRunning, load]);

  async function purge() {
    const ok = await confirm({
      title: "Clear all history?",
      body: "Every saved path and hash is removed from this computer. This can't be undone. Your files are not touched.",
      confirmLabel: "Clear history",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await clearHistory();
      setEntries([]);
      setMore(false);
      toast.success("History cleared");
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader
        title="History"
        note={retention ? `Kept on this computer for ${plural(retention, "day")}.` : "Kept on this computer until you clear it."}
        actions={
          <>
            <Button variant="quiet" icon={<IconRefresh />} labelClassName="cq-label" disabled={busy} onClick={() => void load(query)} title="Refresh">
              Refresh
            </Button>
            <Button variant="danger" icon={<IconTrash />} labelClassName="cq-label" disabled={!entries.length && !query} onClick={() => void purge()} title="Clear history">
              Clear
            </Button>
          </>
        }
      />
      <div className="shrink-0 px-5 py-2.5 hairline-b">
        <div className="well flex h-8 items-center gap-2 rounded-sm px-2.5">
          <IconSearch size={14} className="text-text-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by path or hash, like ubuntu or 5891b5b5"
            aria-label="Search history"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-sm placeholder:text-text-4 focus-visible:outline-none"
          />
        </div>
      </div>
      <div className="cq min-h-0 flex-1 overflow-auto">
        {error && <Notice className="m-5">{error}</Notice>}
        {entries.length === 0 && !busy ? (
          query ? (
            <EmptyState icon={IconSearch} title="Nothing matches">
              No saved path or hash contains “{query.trim()}”. Check the spelling, or search for part of the hash.
            </EmptyState>
          ) : (
            <EmptyState icon={IconHistory} title="No history yet">
              Every file you hash on the Hash tab is saved here, so you can find a hash again later.
            </EmptyState>
          )
        ) : (
          <>
            {entries.map((e) => (
              <HistoryRow key={e.id} e={e} pad={pad} />
            ))}
            {more && (
              <div className="flex justify-center py-4">
                <Button variant="secondary" disabled={busy} onClick={() => void load(query, entries.length)}>
                  Show more
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
