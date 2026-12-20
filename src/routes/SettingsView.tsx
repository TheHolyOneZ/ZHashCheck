import { useEffect, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { SettingRow, ViewHeader } from "@/components/layout";
import { useUiStore, type Density, type Theme } from "@/store/ui";
import { ALL_ALGOS, algoLabel, isLegacy, sortAlgos } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Algo } from "@/bindings/Algo";

function NumberField({
  id,
  value,
  onCommit,
  placeholder,
  min,
  max,
  unit,
}: {
  id: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  placeholder?: string;
  min: number;
  max: number;
  unit?: string;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => setText(value == null ? "" : String(value)), [value]);
  function commit() {
    const t = text.trim();
    if (!t) {
      onCommit(null);
      return;
    }
    const n = Math.round(Number(t));
    if (!Number.isFinite(n)) {
      setText(value == null ? "" : String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, n));
    setText(String(clamped));
    onCommit(clamped);
  }
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        inputMode="numeric"
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        className="data w-20 text-right text-[12px]"
      />
      {unit && <span className="text-sm text-text-3">{unit}</span>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-1 text-md font-semibold">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

export function SettingsView() {
  const s = useUiStore((u) => u.settings);
  const update = useUiStore((u) => u.updateSettings);
  const loaded = useUiStore((u) => u.settingsLoaded);
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : undefined;

  function toggleAlgo(a: Algo) {
    const on = s.defaultAlgos.includes(a);
    update({ defaultAlgos: on ? s.defaultAlgos.filter((x) => x !== a) : sortAlgos([...s.defaultAlgos, a]) });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader title="Settings" note={loaded ? "Changes are saved as you make them." : "Loading your settings"} />
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="max-w-[760px] px-5 py-6">
          <Group title="Hashing">
            <div className="py-3.5 hairline-b">
              <div className="text-sm font-semibold">Algorithms</div>
              <p className="mt-0.5 text-sm text-text-3">
                Turned on for every new hash. The chips on the Hash tab change the same list.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Algorithms">
                {ALL_ALGOS.map((a) => {
                  const on = s.defaultAlgos.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleAlgo(a)}
                      className={cn(
                        "inline-flex h-6 items-center gap-1.5 rounded-xs px-2 text-xs font-medium transition-colors duration-ui",
                        on
                          ? "bg-accent-soft text-text-1 shadow-[inset_0_0_0_1px_var(--accent-line)]"
                          : "text-text-3 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-text-1",
                      )}
                    >
                      {isLegacy(a) && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-warn" />}
                      {algoLabel(a)}
                    </button>
                  );
                })}
              </div>
            </div>
            <SettingRow
              label="Files read at once"
              htmlFor="threads"
              note={`Empty uses every core${cores ? ` (${cores} here)` : ""}. A lower number leaves the computer more responsive. Takes effect after a restart.`}
              control={
                <NumberField
                  id="threads"
                  value={s.threadCount}
                  placeholder="Auto"
                  min={1}
                  max={256}
                  onCommit={(v) => update({ threadCount: v })}
                />
              }
            />
          </Group>

          <Group title="Folders">
            <SettingRow
              label="Follow symbolic links"
              htmlFor="symlinks"
              note="Scan what links point to. A file reached twice through links still counts once in Duplicates."
              control={<Switch id="symlinks" label="Follow symbolic links" checked={s.followSymlinks} onChange={(v) => update({ followSymlinks: v })} />}
            />
            <SettingRow
              label="Include hidden files"
              htmlFor="hidden"
              note="Names that start with a dot, like .git or .cache. Applies to Hash, Compare and Duplicates."
              control={<Switch id="hidden" label="Include hidden files" checked={s.includeHidden} onChange={(v) => update({ includeHidden: v })} />}
            />
          </Group>

          <Group title="Appearance">
            <SettingRow
              label="Theme"
              note="Match the system follows your light or dark setting."
              control={
                <Segmented<Theme>
                  label="Theme"
                  size="xs"
                  value={s.theme as Theme}
                  onChange={(v) => update({ theme: v })}
                  options={[
                    { value: "dark", label: "Dark" },
                    { value: "light", label: "Light" },
                    { value: "system", label: "Match the system" },
                  ]}
                />
              }
            />
            <SettingRow
              label="Density"
              note="Compact fits about twice as many rows."
              control={
                <Segmented<Density>
                  label="Density"
                  size="xs"
                  value={s.density === "compact" ? "compact" : "comfortable"}
                  onChange={(v) => update({ density: v })}
                  options={[
                    { value: "comfortable", label: "Comfortable" },
                    { value: "compact", label: "Compact" },
                  ]}
                />
              }
            />
          </Group>

          <Group title="History">
            <SettingRow
              label="Keep history for"
              htmlFor="retention"
              note="Older entries are removed at startup and after each new hash. 0 keeps everything."
              control={
                <NumberField
                  id="retention"
                  value={s.historyRetentionDays}
                  min={0}
                  max={36500}
                  unit="days"
                  onCommit={(v) => update({ historyRetentionDays: v ?? 0 })}
                />
              }
            />
          </Group>

          <p className="max-w-[60ch] text-sm text-text-3">
            ZHashCheck makes no network requests. Settings and history stay in a small database in your app data folder.
          </p>
        </div>
      </div>
    </div>
  );
}
