import { useEffect, useMemo, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import type { Algo } from "@/bindings/Algo";
import type { ExportFormat } from "@/bindings/ExportFormat";
import type { ExportEntry } from "@/bindings/ExportEntry";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { FieldLabel } from "@/components/layout";
import { exportResults } from "@/lib/ipc";
import { ALL_ALGOS, algoLabel, baseName, errMsg, plural, sortAlgos } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useHashStore } from "@/store/hash";
import { useExportStore } from "@/store/export";

const FORMATS: { value: ExportFormat; label: string; note: string }[] = [
  { value: "gnu", label: "Checksum list", note: "One line per file, like sha256sum or b3sum. Other tools can check it." },
  { value: "bsd", label: "Tagged list", note: "Lines like SHA256 (file) = hash. Each line names its algorithm." },
  { value: "json", label: "JSON", note: "Every file with every hash you computed." },
  { value: "csv", label: "CSV", note: "A table with one column per algorithm, for spreadsheets." },
  { value: "markdown", label: "Markdown", note: "A table you can paste into notes or an issue." },
];

const SUMS_NAME: Partial<Record<Algo, string>> = {
  blake3: "B3SUMS",
  blake2b512: "B2SUMS",
  md5: "MD5SUMS",
  sha1: "SHA1SUMS",
};

function defaultName(format: ExportFormat, algo: Algo): string {
  if (format === "json") return "hashes.json";
  if (format === "csv") return "hashes.csv";
  if (format === "markdown") return "hashes.md";
  return SUMS_NAME[algo] ?? `${algo.replace(/-/g, "").toUpperCase()}SUMS`;
}

export function ExportDialog() {
  const open = useExportStore((s) => s.open);
  const setOpen = useExportStore((s) => s.setOpen);
  const rows = useHashStore((s) => s.rows);
  const entries: ExportEntry[] = useMemo(
    () =>
      rows
        .filter((r) => !r.error)
        .map((r) => ({ path: r.path, bytes: r.bytes, hashes: r.hashes as Record<Algo, string> })),
    [rows],
  );
  const counts = useMemo(() => {
    const m = new Map<Algo, number>();
    for (const e of entries) for (const a of Object.keys(e.hashes) as Algo[]) m.set(a, (m.get(a) ?? 0) + 1);
    return m;
  }, [entries]);
  const computed = sortAlgos([...counts.keys()]);

  const [format, setFormat] = useState<ExportFormat>("gnu");
  const [algo, setAlgo] = useState<Algo>("sha256");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (!counts.has(algo)) setAlgo(computed[0] ?? "sha256");
  }, [open, counts, algo, computed]);

  const perAlgo = format === "gnu" || format === "bsd";
  const willWrite = perAlgo ? counts.get(algo) ?? 0 : entries.length;
  const fmt = FORMATS.find((f) => f.value === format)!;

  async function run() {
    if (!willWrite) return;
    setBusy(true);
    try {
      const out = await exportResults(entries, format, perAlgo ? algo : null);
      const path = await saveDialog({ defaultPath: defaultName(format, algo), title: "Save the export" });
      if (!path) return;
      await writeTextFile(path, out.text);
      toast.success(`Exported ${plural(out.count, perAlgo ? "line" : "file")} to ${baseName(path)}`);
      setOpen(false);
    } catch (e) {
      toast.error(`Export failed: ${errMsg(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Export these results?"
      description={`${plural(entries.length, "file")} in the list.`}
      footer={
        <>
          <Button variant="quiet" size="md" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="md" disabled={!willWrite || busy} onClick={run}>
            {willWrite ? `Export ${plural(willWrite, perAlgo ? "line" : "file")}` : "Nothing to export"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <FieldLabel>Format</FieldLabel>
          <Segmented
            label="Format"
            value={format}
            onChange={setFormat}
            size="xs"
            options={FORMATS.map((f) => ({ value: f.value, label: f.label }))}
          />
          <p className="mt-1.5 text-sm text-text-3">{fmt.note}</p>
        </div>
        {perAlgo && (
          <div>
            <FieldLabel>Algorithm</FieldLabel>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Algorithm">
              {ALL_ALGOS.filter((a) => counts.has(a)).map((a) => {
                const on = a === algo;
                const n = counts.get(a) ?? 0;
                return (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setAlgo(a)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-xs px-2 text-xs font-medium transition-colors duration-ui",
                      on
                        ? "bg-accent-soft text-text-1 shadow-[inset_0_0_0_1px_var(--accent-line)]"
                        : "text-text-2 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-text-1",
                    )}
                  >
                    {algoLabel(a)}
                    {n < entries.length && <span className="data text-[10px] text-text-3">{n}</span>}
                  </button>
                );
              })}
            </div>
            {computed.length === 0 && <p className="mt-1.5 text-sm text-text-3">No hashes were computed yet.</p>}
            {computed.length > 0 && (
              <p className="mt-1.5 text-sm text-text-3">
                Only algorithms you computed are listed. Turn more on above the list and hash again to add them.
              </p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
