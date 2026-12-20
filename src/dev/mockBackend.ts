import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import type { Algo } from "@/bindings/Algo";
import type { Settings } from "@/bindings/Settings";
import type { HistoryEntry } from "@/bindings/HistoryEntry";
import type { CompareReport } from "@/bindings/CompareReport";
import type { DedupReport } from "@/bindings/DedupReport";
import type { ChecksumFileReport } from "@/bindings/ChecksumFileReport";
import type { ExportEntry } from "@/bindings/ExportEntry";

const LEN: Record<Algo, number> = {
  md5: 32, sha1: 40, sha224: 56, sha256: 64, sha384: 96, sha512: 128,
  "sha3-256": 64, "sha3-512": 128, blake2b256: 64, blake2b512: 128, blake2s256: 64,
  blake3: 64, "xxh3-64": 16, "xxh3-128": 32, crc32: 8,
};

function fakeHash(seed: string, algo: Algo): string {
  let h = 2166136261;
  for (const c of `${seed}|${algo}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let out = "";
  while (out.length < LEN[algo]) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out.slice(0, LEN[algo]);
}

const FILES: Record<string, number> = {
  "/home/demo/Downloads/ubuntu-24.04.1-desktop-amd64.iso": 6_114_656_256,
  "/home/demo/Downloads/VLC-3.0.21-win64.exe": 44_850_000,
  "/home/demo/Downloads/SHA256SUMS": 202,
  "/home/demo/Projects/zcore/target/release/zcore-cli": 18_240_000,
  "/home/demo/Photos/2026/IMG_4021.HEIC": 3_250_000,
  "/home/demo/Downloads/locked-backup.7z": 0,
};

const FOLDER: Record<string, string[]> = {
  "/home/demo/Photos": [
    "/home/demo/Photos/2026/IMG_4021.HEIC",
    "/home/demo/Photos/2026/IMG_4022.HEIC",
    "/home/demo/Photos/2026/VID_0112.MP4",
    "/home/demo/Photos/export/VID_0112.MP4",
    "/home/demo/Photos/albums/italy/notes.txt",
  ],
};

let settings: Settings = {
  defaultAlgos: ["sha256", "blake3"],
  theme: "dark",
  density: "comfortable",
  threadCount: null,
  followSymlinks: false,
  includeHidden: false,
  historyRetentionDays: 90,
};

try {
  const saved = localStorage.getItem("zhashcheck.mock.settings");
  if (saved) settings = { ...settings, ...JSON.parse(saved) };
} catch {
  settings = { ...settings };
}

const history: HistoryEntry[] = [];
const cancelled = new Set<string>();
let jobSeq = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const SPEED = params.has("slow") ? 6 : 1;

function newJob(): string {
  jobSeq += 1;
  return `mock-job-${jobSeq}`;
}

async function progress(id: string, stage: string, filesDone: number, filesTotal: number, bytesDone: number, bytesTotal: number) {
  await emit("job:progress", {
    id, stage, filesDone, filesTotal, bytesDone, bytesTotal,
    throughputBps: 412_000_000, etaS: bytesTotal > bytesDone ? Math.ceil((bytesTotal - bytesDone) / 412_000_000) : 0,
  });
}

async function done(id: string, filesDone: number, bytesDone: number) {
  await emit("job:done", { id, filesDone, bytesDone, tookMs: 1840, cancelled: cancelled.has(id) });
}

async function runHash(id: string, paths: string[], algos: Algo[]) {
  const list = paths.flatMap((p) => FOLDER[p] ?? [p]);
  const total = list.reduce((a, p) => a + (FILES[p] ?? 1_048_576), 0);
  let bytes = 0;
  for (let i = 0; i < list.length; i++) {
    const path = list[i]!;
    for (let step = 1; step <= 4; step++) {
      if (cancelled.has(id)) return done(id, i, bytes);
      await sleep(90 * SPEED);
      await progress(id, "hashing", i, list.length, bytes + ((FILES[path] ?? 1_048_576) * step) / 4, total);
    }
    const size = FILES[path] ?? 1_048_576;
    bytes += size;
    if (path.includes("locked")) {
      await emit("job:error", { id, path, message: "I/O error: Permission denied (os error 13)" });
      continue;
    }
    const hashes = Object.fromEntries(algos.map((a) => [a, fakeHash(path, a)]));
    await emit("job:file_done", { id, path, hashes, bytes: size, tookMs: 140 + i * 30 });
    history.unshift({ id: history.length + 1, path, bytes: size, createdAt: Math.floor(Date.now() / 1000), hashes, pinned: false });
  }
  await progress(id, "hashing", list.length, list.length, total, total);
  await done(id, list.length, total);
}

function seedHistory() {
  const paths = Object.keys(FILES).filter((p) => !p.includes("locked"));
  const now = Math.floor(Date.now() / 1000);
  paths.forEach((p, i) => {
    history.push({
      id: i + 100,
      path: p,
      bytes: FILES[p]!,
      createdAt: now - (i + 1) * 86400 * 3,
      hashes: { sha256: fakeHash(p, "sha256"), blake3: fakeHash(p, "blake3") },
      pinned: false,
    });
  });
}

function compareReport(a: string, b: string): CompareReport {
  const single = /\.[a-z0-9]+$/i.test(a) && /\.[a-z0-9]+$/i.test(b);
  if (single) {
    const same = !b.includes("new");
    return {
      singleFile: true, rootA: a, rootB: b, algo: "blake3",
      identical: same ? [{ rel: "", sizeA: 3_250_000, sizeB: 3_250_000, hashA: fakeHash(a, "blake3"), hashB: fakeHash(a, "blake3") }] : [],
      differ: same ? [] : [{ rel: "", sizeA: 3_250_000, sizeB: 3_250_000, hashA: fakeHash(a, "blake3"), hashB: fakeHash(b, "blake3") }],
      sizeDiffer: [], onlyA: [], onlyB: [], errors: [],
    };
  }
  const pair = (rel: string, size: number, same: boolean) => ({
    rel, sizeA: size, sizeB: size, hashA: fakeHash(rel, "blake3"), hashB: same ? fakeHash(rel, "blake3") : fakeHash(`${rel}!`, "blake3"),
  });
  return {
    singleFile: false, rootA: a, rootB: b, algo: "blake3",
    identical: ["2026/IMG_4022.HEIC", "2026/IMG_4023.HEIC", "2026/VID_0112.MP4", "albums/italy/cover.jpg", "albums/italy/day-1.jpg", "export/VID_0112.MP4"].map((r) => pair(r, 3_100_000, true)),
    differ: [pair("2026/IMG_4021.HEIC", 3_250_000, false), pair("albums/italy/notes.txt", 812, false)],
    sizeDiffer: [{ rel: "albums/italy/day-2.jpg", sizeA: 2_410_000, sizeB: 2_398_000, hashA: null, hashB: null }],
    onlyA: [{ rel: "2025/old-scan-renamed.pdf", size: 812_000 }],
    onlyB: [{ rel: "2025/old-scan.pdf", size: 812_000 }, { rel: "2026/IMG_4100.HEIC", size: 3_000_000 }],
    errors: [{ rel: "private/locked.heic", side: "b", message: "Permission denied (os error 13)" }],
  };
}

function dedupReport(roots: string[]): DedupReport {
  const g = (size: number, files: string[]) => ({
    hash: fakeHash(files[0]!, "blake3"), algo: "blake3" as Algo, sizeEach: size,
    files: files.map((path) => ({ path, size })), wastedBytes: size * (files.length - 1),
  });
  const groups = [
    g(702_046_208, ["/home/demo/Downloads/ubuntu-24.04.1-desktop-amd64.iso", "/home/demo/Downloads/ubuntu-24.04.1-desktop-amd64 (1).iso"]),
    g(48_020_000, ["/home/demo/Downloads/VID_0112.MP4", "/home/demo/Photos/2026/VID_0112.MP4", "/home/demo/Photos/export/VID_0112.MP4"]),
    g(3_250_000, ["/home/demo/Photos/2026/IMG_4021.HEIC", "/home/demo/Photos/backup/IMG_4021.HEIC"]),
  ];
  return {
    roots, algo: "blake3", groups, totalFilesScanned: 4_812,
    totalWastedBytes: groups.reduce((a, x) => a + x.wastedBytes, 0), linkedSkipped: 2,
  };
}

function checksumReport(path: string, root: string): ChecksumFileReport {
  const names = [
    "ubuntu-24.04.1-desktop-amd64.iso",
    "ubuntu-24.04.1-live-server-amd64.iso",
    "ubuntu-24.04.1-netboot-amd64.tar.gz",
    "ubuntu-24.04.1-wsl-amd64.wsl",
    "ubuntu-24.04.1-desktop-arm64.iso",
  ];
  const entries = names.map((n, i) => {
    const expected = fakeHash(n, "sha256");
    if (i === 2) {
      const computed = `${expected.slice(0, 21)}${expected[21] === "a" ? "b" : "a"}${expected.slice(22)}`;
      return { path: n, algo: "sha256" as Algo, tried: ["sha256" as Algo], expected, outcome: "fail" as const, computed, error: null };
    }
    if (i === 3) return { path: n, algo: "sha256" as Algo, tried: ["sha256" as Algo], expected, outcome: "missing" as const, computed: null, error: null };
    return { path: n, algo: "sha256" as Algo, tried: ["sha256" as Algo], expected, outcome: "pass" as const, computed: expected, error: null };
  });
  return { kind: "gnu", checksumPath: path, root, entries, passed: 3, failed: 1, missing: 1, errors: 0 };
}

function render(entries: ExportEntry[], format: string, algo: Algo | null) {
  const a = algo ?? "sha256";
  if (format === "gnu" || format === "bsd") {
    const lines = entries
      .filter((e) => e.hashes[a])
      .map((e) => (format === "gnu" ? `${e.hashes[a]}  ${e.path}` : `${a.toUpperCase()} (${e.path}) = ${e.hashes[a]}`));
    return { text: lines.join("\n") + (lines.length ? "\n" : ""), count: lines.length };
  }
  return { text: JSON.stringify(entries, null, 2), count: entries.length };
}

export function installMockBackend() {
  (window as unknown as Record<string, unknown>).__TAURI_OS_PLUGIN_INTERNALS__ = {
    platform: params.get("os") ?? "linux",
    os_type: "linux", family: "unix", arch: "x86_64", version: "6.0", exe_extension: "", eol: "\n",
  };
  mockWindows("main");
  if (!params.has("empty")) seedHistory();

  mockIPC(
    async (cmd, raw) => {
      const args = (raw ?? {}) as Record<string, unknown>;
      switch (cmd) {
        case "get_settings":
          return settings;
        case "set_settings":
          settings = args.settings as Settings;
          localStorage.setItem("zhashcheck.mock.settings", JSON.stringify(settings));
          return null;
        case "hash_files": {
          const id = newJob();
          void runHash(id, args.paths as string[], args.algos as Algo[]);
          return id;
        }
        case "hash_text":
          return Object.fromEntries((args.algos as Algo[]).map((a) => [a, fakeHash(String(args.text), a)]));
        case "cancel_job":
          cancelled.add(String(args.id));
          return null;
        case "verify_paste": {
          const id = newJob();
          const path = String(args.path);
          const expected = String(args.hash).trim().toLowerCase();
          const algo: Algo = expected.length === 64 ? "sha256" : expected.length === 128 ? "sha512" : "md5";
          void (async () => {
            for (let i = 1; i <= 6; i++) {
              await sleep(120 * SPEED);
              await progress(id, "verifying", 0, 1, (FILES[path] ?? 1e9) * (i / 6), FILES[path] ?? 1e9);
            }
            const computed = expected.startsWith("0") ? `${expected.slice(0, 9)}${expected[9] === "f" ? "e" : "f"}${expected.slice(10)}` : expected;
            await emit("paste:report", {
              id,
              report: { path, algo, outcome: computed === expected ? "pass" : "fail", computed, expected, tried: [algo] },
            });
            await done(id, 1, FILES[path] ?? 1e9);
          })();
          return id;
        }
        case "verify_checksum_file": {
          const id = newJob();
          const path = String(args.checksumPath);
          void (async () => {
            for (let i = 1; i <= 5; i++) {
              await sleep(150 * SPEED);
              await progress(id, "verifying", i, 5, i * 1.2e9, 6e9);
            }
            await emit("verify:report", { id, report: checksumReport(path, (args.rootDir as string) || "/home/demo/Downloads") });
            await done(id, 5, 6e9);
          })();
          return { jobId: id, outside: [], entries: 5 };
        }
        case "compare_folders": {
          const id = newJob();
          void (async () => {
            for (let i = 1; i <= 5; i++) {
              if (cancelled.has(id)) return done(id, 0, 0);
              await sleep(160 * SPEED);
              await progress(id, i < 2 ? "scanning" : "hashing", i * 4, 20, i * 4e7, 2e8);
            }
            await emit("compare:report", { id, report: compareReport(String(args.a), String(args.b)) });
            await done(id, 20, 2e8);
          })();
          return id;
        }
        case "find_duplicates": {
          const id = newJob();
          void (async () => {
            const stages = ["scanning", "quick check", "hashing", "hashing", "hashing"];
            for (let i = 0; i < stages.length; i++) {
              if (cancelled.has(id)) return done(id, 0, 0);
              await sleep(180 * SPEED);
              await progress(id, stages[i]!, i * 3, 15, i > 1 ? (i - 1) * 3e8 : 0, i > 1 ? 9e8 : 0);
            }
            await emit("dedup:report", { id, report: dedupReport(args.roots as string[]) });
            await done(id, 15, 9e8);
          })();
          return id;
        }
        case "move_to_trash": {
          const paths = args.paths as string[];
          return { items: paths.map((path) => ({ path, ok: true, error: null })), trashed: paths.length, failed: 0 };
        }
        case "export_results":
          return render(args.entries as ExportEntry[], String(args.format), (args.algo as Algo) ?? null);
        case "get_history": {
          const q = String(args.query ?? "").toLowerCase();
          const list = q
            ? history.filter((h) => h.path.toLowerCase().includes(q) || Object.values(h.hashes).some((x) => x?.includes(q)))
            : history;
          const offset = Number(args.offset ?? 0);
          return list.slice(offset, offset + Number(args.limit ?? 200));
        }
        case "clear_history":
          history.length = 0;
          return null;
        case "open_external":
          return null;
        case "plugin:dialog|open": {
          const options = (args.options ?? {}) as { directory?: boolean; multiple?: boolean; title?: string };
          if (options.directory) return options.multiple ? ["/home/demo/Photos"] : "/home/demo/Photos";
          if (options.title?.toLowerCase().includes("checksum")) return "/home/demo/Downloads/SHA256SUMS";
          return options.multiple ? Object.keys(FILES) : "/home/demo/Downloads/ubuntu-24.04.1-desktop-amd64.iso";
        }
        case "plugin:dialog|save":
          return "/home/demo/Downloads/SHA256SUMS";
        case "plugin:app|version":
          return "0.1.0";
        case "plugin:window|is_maximized":
          return false;
        default:
          return null;
      }
    },
    { shouldMockEvents: true },
  );
}
