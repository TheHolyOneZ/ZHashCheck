import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { algoLabel, isLegacy, isNonCrypto } from "@/lib/format";
import { copyText } from "@/lib/clipboard";
import { useContextMenu } from "@/hooks/useContextMenu";
import { HexFull, HexShort, Ridge } from "@/components/Fingerprint";
import { IconCheck, IconCopy } from "@/components/icons";
import type { Algo } from "@/bindings/Algo";

interface Props {
  algo: Algo;
  hex: string;
  className?: string;
  full?: boolean;
  label?: string;
}

export function HashCell({ algo, hex, className, full = false, label }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy(text = hex, what = algoLabel(algo)) {
    const ok = await copyText(text, what, true);
    if (!ok) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1400);
  }

  const onContextMenu = useContextMenu(() => [
    { label: `Copy ${algoLabel(algo)}`, onSelect: () => copy() },
    { label: "Copy in uppercase", onSelect: () => copy(hex.toUpperCase()) },
    { label: `Copy as "${algoLabel(algo)}: hash"`, onSelect: () => copy(`${algoLabel(algo)}: ${hex}`) },
  ]);

  const legacy = isLegacy(algo);
  const note = legacy
    ? `${algoLabel(algo)} is broken for security. Use it only to match a publisher who lists nothing newer.`
    : isNonCrypto(algo)
      ? `${algoLabel(algo)} spots accidental changes, not tampering.`
      : undefined;

  return (
    <div className={cn("hash-cell group flex min-w-0 items-center gap-2.5", className)} onContextMenu={onContextMenu}>
      <span
        className={cn("w-[86px] shrink-0 truncate text-xs font-medium", legacy ? "text-warn" : "text-text-3")}
        title={note}
      >
        {label ?? algoLabel(algo)}
      </span>
      <Ridge hex={hex} className={cn("hash-ridge transition-colors duration-ui", copied && "text-accent")} />
      <button
        type="button"
        onClick={() => copy()}
        title={copied ? "Copied" : `Copy ${algoLabel(algo)}`}
        aria-label={`Copy ${algoLabel(algo)} ${hex}`}
        className={cn(
          "data -mx-1 flex min-w-0 items-center gap-2 rounded-xs px-1 py-0.5 text-left text-[12px] transition-colors duration-ui",
          copied ? "text-accent-text" : "text-text-1 hover:bg-hover",
        )}
      >
        {full ? (
          <HexFull hex={hex} />
        ) : (
          <>
            <span className="hex-long">
              <HexShort hex={hex} head={16} tail={12} />
            </span>
            <span className="hex-short">
              <HexShort hex={hex} head={8} tail={8} />
            </span>
          </>
        )}
        <span
          className={cn(
            "flex shrink-0 items-center gap-1 font-ui text-xs transition-opacity duration-ui",
            copied ? "text-accent-text opacity-100" : "text-text-3 opacity-0 group-hover:opacity-100",
          )}
          aria-live="polite"
        >
          {copied ? (
            <>
              <IconCheck size={13} /> Copied
            </>
          ) : (
            <IconCopy size={13} />
          )}
        </span>
      </button>
    </div>
  );
}
