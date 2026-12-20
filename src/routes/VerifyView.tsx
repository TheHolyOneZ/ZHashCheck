import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Seal, VERDICT_LABEL, type Verdict } from "@/components/Seal";
import { HexFull, Ridge, firstDiff } from "@/components/Fingerprint";
import { FieldLabel, Notice, Section, ViewHeader } from "@/components/layout";
import { IconCopy, IconFolder, IconChevron } from "@/components/icons";
import { useVerifyStore } from "@/store/verify";
import { useDensity } from "@/store/ui";
import { algoLabel, baseName, plural } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { useContextMenu } from "@/hooks/useContextMenu";
import { cn } from "@/lib/utils";
import type { Algo } from "@/bindings/Algo";
import type { ChecksumEntryResult } from "@/bindings/ChecksumEntryResult";
import type { VerifyOutcome } from "@/bindings/VerifyOutcome";

const LEN_ALGOS: Record<number, string> = {
  8: "CRC-32",
  16: "XXH3-64",
  32: "MD5 or XXH3-128",
  40: "SHA-1",
  56: "SHA-224",
  64: "SHA-256, SHA3-256, BLAKE2b-256, BLAKE2s-256 or BLAKE3",
  96: "SHA-384",
  128: "SHA-512, SHA3-512 or BLAKE2b-512",
};

function lengthHint(raw: string): string | null {
  const hex = raw.replace(/\s+/g, "");
  if (!hex) return null;
  if (!/^[0-9a-fA-F]+$/.test(hex)) return "Only 0-9 and a-f belong in a hash. Check what you pasted.";
  const algos = LEN_ALGOS[hex.length];
  if (!algos) return `${hex.length} characters doesn't match any supported algorithm.`;
  return algos.includes(",") || algos.includes(" or ")
    ? `${hex.length} characters: could be ${algos}. All of them are tried in one read.`
    : `${hex.length} characters: ${algos}.`;
}

function verdictOf(o: VerifyOutcome): Verdict {
  return o;
}

function HexLine({ label, hex, diffAt }: { label: string; hex: string; diffAt?: number | null }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-2.5">
        <span className="w-[72px] shrink-0 text-xs font-medium text-text-3">{label}</span>
        <Ridge hex={hex} count={24} breakAt={diffAt} />
        <Button
          variant="ghost"
          size="xs"
          className="ml-auto"
          icon={<IconCopy size={13} />}
          onClick={() => void copyText(hex, `${label} hash`)}
          aria-label={`Copy the ${label.toLowerCase()} hash`}
        >
          Copy
        </Button>
      </div>
      <HexFull hex={hex} diffAt={diffAt} className="selectable data text-[12.5px] leading-[1.7] text-text-1" />
    </div>
  );
}

function PastePane() {
  const s = useVerifyStore();
  const hint = lengthHint(s.expected);
  const r = s.paste;
  const diffAt = r && r.outcome === "fail" ? firstDiff(r.expected, r.computed) : null;
  const ambiguous = r && r.tried.length > 1;

  return (
    <Section title="Check one file" note="Paste the hash a download page lists and pick the file you downloaded.">
      <div className="space-y-3">
        <div>
          <FieldLabel htmlFor="verify-file">File</FieldLabel>
          <div className="flex gap-1.5">
            <Input
              id="verify-file"
              data
              value={s.filePath}
              onChange={(e) => s.set({ filePath: e.target.value })}
              placeholder="/home/you/Downloads/ubuntu-24.04.1-desktop-amd64.iso"
            />
            <Button variant="secondary" size="md" icon={<IconFolder />} onClick={s.pickFile} aria-label="Choose a file" title="Choose a file" />
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="verify-hash">Expected hash</FieldLabel>
          <Input
            id="verify-hash"
            data
            value={s.expected}
            onChange={(e) => s.set({ expected: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") void s.runPaste();
            }}
            placeholder="Paste it here, like c2e5b1c5e8a4f0d3…"
          />
          <p className={cn("mt-1.5 min-h-[19px] text-sm", hint?.startsWith("Only") || hint?.includes("doesn't") ? "text-warn" : "text-text-3")}>
            {hint ?? "The algorithm is picked from the length of the hash."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" size="md" disabled={s.pasteBusy} kbd={["enter"]} onClick={() => void s.runPaste()}>
            {s.pasteBusy ? "Checking" : "Check file"}
          </Button>
          {s.pasteBusy && <span className="text-sm text-text-3">Reading the file. Progress shows at the bottom.</span>}
        </div>
        {s.pasteError && <Notice>{s.pasteError}</Notice>}

        {r && (
          <div className="mt-2 pt-5 hairline-t" aria-live="polite">
            <div className="flex items-center gap-4">
              <Seal verdict={verdictOf(r.outcome)} size={58} stamp />
              <div className="min-w-0">
                <div className={cn("text-xl font-bold tracking-[-0.02em]", r.outcome === "pass" ? "text-pass" : "text-fail")}>
                  {r.outcome === "pass" ? "It matches" : "It doesn't match"}
                </div>
                <div className="mt-0.5 truncate text-sm text-text-2" title={r.path}>
                  {r.outcome === "pass" ? (
                    <>
                      {baseName(r.path)} has the {algoLabel(r.algo)} hash you expected.
                    </>
                  ) : ambiguous ? (
                    <>None of {r.tried.map(algoLabel).join(", ")} gave the hash you expected.</>
                  ) : (
                    <>
                      The {algoLabel(r.algo)} hash of {baseName(r.path)} is different. Download the file again.
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-5 space-y-4">
              <HexLine label="Expected" hex={r.expected} diffAt={diffAt} />
              <HexLine label={r.outcome === "pass" ? "Computed" : `${algoLabel(r.algo)}`} hex={r.computed} diffAt={diffAt} />
              {diffAt != null && (
                <p className="text-sm text-text-3">
                  The first difference is character {diffAt + 1} of {r.expected.length}.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

type Filter = "all" | "fail" | "missing" | "pass";

function EntryRow({ e, pad }: { e: ChecksumEntryResult; pad: string }) {
  const [open, setOpen] = useState(false);
  const canOpen = e.outcome === "fail" || e.outcome === "error";
  const diffAt = e.computed && e.outcome === "fail" ? firstDiff(e.expected, e.computed) : null;
  const onContextMenu = useContextMenu(() => [
    { label: "Copy path", onSelect: () => void copyText(e.path, "Path") },
    { label: "Copy expected hash", onSelect: () => void copyText(e.expected, "Expected hash") },
    ...(e.computed ? [{ label: "Copy computed hash", onSelect: () => void copyText(e.computed!, "Computed hash") }] : []),
  ]);
  const algoText =
    e.outcome === "fail" && e.tried.length > 1 ? `${e.tried.length} tried` : algoLabel(e.algo as Algo);
  return (
    <div className="hairline-b" onContextMenu={onContextMenu}>
      <button
        type="button"
        disabled={!canOpen}
        aria-expanded={canOpen ? open : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cn("flex w-full min-w-0 items-center gap-3 text-left disabled:cursor-default", pad, canOpen && "hover:bg-hover")}
      >
        <span className="flex w-[118px] shrink-0 items-center gap-2">
          <Seal verdict={verdictOf(e.outcome)} size={18} />
          <span
            className={cn(
              "text-xs font-medium",
              e.outcome === "pass" && "text-pass",
              e.outcome === "fail" && "text-fail",
              (e.outcome === "missing" || e.outcome === "error") && "text-warn",
            )}
          >
            {VERDICT_LABEL[verdictOf(e.outcome)]}
          </span>
        </span>
        <span className="data min-w-0 flex-1 truncate text-[12.5px] text-text-1" title={e.path}>
          {e.path}
        </span>
        <span className="cq-label w-[92px] shrink-0 truncate text-right text-xs text-text-3" title={e.tried.map(algoLabel).join(", ")}>
          {algoText}
        </span>
        <IconChevron
          size={14}
          className={cn("shrink-0 text-text-3 transition-transform duration-ui", open && "rotate-180", !canOpen && "invisible")}
        />
      </button>
      {open && canOpen && (
        <div className="space-y-3 px-4 pb-4 pl-[136px] max-[1100px]:pl-4">
          {e.error ? (
            <p className="selectable text-sm text-warn">{e.error}</p>
          ) : (
            <>
              <HexLine label="Expected" hex={e.expected} diffAt={diffAt} />
              {e.computed && <HexLine label={algoLabel(e.algo as Algo)} hex={e.computed} diffAt={diffAt} />}
              {e.tried.length > 1 && (
                <p className="text-sm text-text-3">Tried {e.tried.map(algoLabel).join(", ")}. None matched.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ListPane() {
  const s = useVerifyStore();
  const density = useDensity();
  const pad = density === "compact" ? "px-3 py-1" : "px-3 py-2";
  const [filter, setFilter] = useState<Filter>("all");
  const r = s.report;
  const shown = useMemo(() => {
    if (!r) return [];
    if (filter === "all") return r.entries;
    if (filter === "missing") return r.entries.filter((e) => e.outcome === "missing" || e.outcome === "error");
    return r.entries.filter((e) => e.outcome === filter);
  }, [r, filter]);

  return (
    <Section
      title="Check a checksum list"
      note="A file like SHA256SUMS or B3SUMS from a release. Every line is checked against the file it names."
    >
      <div className="space-y-3">
        <div>
          <FieldLabel htmlFor="verify-list">Checksum list</FieldLabel>
          <div className="flex gap-1.5">
            <Input
              id="verify-list"
              data
              value={s.checksumPath}
              onChange={(e) => s.set({ checksumPath: e.target.value })}
              placeholder="/home/you/Downloads/SHA256SUMS"
            />
            <Button variant="secondary" size="md" icon={<IconFolder />} onClick={() => void s.pickChecksum()} aria-label="Choose a checksum list" title="Choose a checksum list" />
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="verify-root">Folder with the files</FieldLabel>
          <div className="flex gap-1.5">
            <Input
              id="verify-root"
              data
              value={s.rootDir}
              onChange={(e) => s.set({ rootDir: e.target.value })}
              placeholder="Leave empty to use the list's own folder"
            />
            <Button variant="secondary" size="md" icon={<IconFolder />} onClick={() => void s.pickRoot()} aria-label="Choose a folder" title="Choose a folder" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {s.fileBusy ? (
            <Button variant="secondary" size="md" kbd={["esc"]} onClick={s.cancelFile}>
              Cancel
            </Button>
          ) : (
            <Button variant="primary" size="md" onClick={() => void s.runFile()}>
              Verify all
            </Button>
          )}
          {s.fileBusy && <span className="text-sm text-text-3">Checking every file. Progress shows at the bottom.</span>}
        </div>
        {s.fileError && <Notice>{s.fileError}</Notice>}
        {s.fileNotice && <Notice tone="plain">{s.fileNotice}</Notice>}

        {r && (
          <div className="mt-2 pt-4 hairline-t">
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Segmented
                label="Show"
                size="xs"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: "All", count: r.entries.length },
                  { value: "fail", label: "Don't match", count: r.failed, tone: "fail" },
                  { value: "missing", label: "Missing", count: r.missing + r.errors, tone: "warn" },
                  { value: "pass", label: "Match", count: r.passed, tone: "pass" },
                ]}
              />
              <span className="data truncate text-[11px] text-text-3" title={r.checksumPath}>
                {baseName(r.checksumPath)}
              </span>
            </div>
            {shown.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-3">
                {filter === "fail" ? "Every file that is there matches." : `No ${filter === "missing" ? "missing" : "matching"} files.`}
              </p>
            ) : (
              <div className="cq -mx-3 rounded-sm">
                {shown.map((e, i) => (
                  <EntryRow key={`${e.path}-${i}`} e={e} pad={pad} />
                ))}
              </div>
            )}
            <p className="mt-3 text-sm text-text-3">
              Of {plural(r.entries.length, "file")}: {r.passed} {r.passed === 1 ? "matches" : "match"},{" "}
              {r.failed} {r.failed === 1 ? "doesn't" : "don't"}, {r.missing} missing
              {r.errors ? `, ${r.errors} unreadable` : ""}.
            </p>
          </div>
        )}
      </div>
    </Section>
  );
}

export function VerifyView() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader title="Verify" note="Check a download against the hash its publisher lists." />
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="grid min-w-0 grid-cols-1 min-[1180px]:grid-cols-2">
          <div className="min-w-0 px-5 py-5 min-[1180px]:shadow-[inset_-1px_0_0_var(--line-1)] max-[1179px]:hairline-b">
            <PastePane />
          </div>
          <div className="min-w-0 px-5 py-5">
            <ListPane />
          </div>
        </div>
      </div>
    </div>
  );
}
