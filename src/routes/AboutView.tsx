import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { toast } from "sonner";
import { ViewHeader } from "@/components/layout";
import iconUrl from "@/assets/icon.png";
import { IconExternal } from "@/components/icons";
import { openExternal } from "@/lib/ipc";
import { errMsg } from "@/lib/format";

async function open(url: string) {
  try {
    await openExternal(url);
  } catch (e) {
    toast.error(`Couldn't open the link: ${errMsg(e)}`);
  }
}

const LINKS = [
  { label: "Project page and downloads", detail: "zsync.eu/zhashcheck", url: "https://zsync.eu/zhashcheck/" },
  { label: "Source code", detail: "github.com/TheHolyOneZ/ZHashCheck", url: "https://github.com/TheHolyOneZ/ZHashCheck" },
  { label: "Report a problem", detail: "github.com/TheHolyOneZ/ZHashCheck/issues", url: "https://github.com/TheHolyOneZ/ZHashCheck/issues" },
  { label: "TheHolyOneZ on GitHub", detail: "github.com/TheHolyOneZ", url: "https://github.com/TheHolyOneZ" },
  { label: "More tools by the same author", detail: "zsync.eu", url: "https://zsync.eu/" },
];

const PARTS: [string, string][] = [
  ["Window and system access", "Tauri 2"],
  ["Hashing, scanning, jobs", "Rust with rayon"],
  ["Algorithms", "sha2, sha3, md-5, sha1, blake2, blake3, xxhash-rust, crc32fast"],
  ["History and settings", "SQLite through rusqlite"],
  ["Trash", "the trash crate, using your system Trash"],
  ["Interface", "React 18 and TypeScript, Tailwind CSS with in-house components"],
  ["Type", "Schibsted Grotesk and Azeret Mono, bundled with the app"],
];

export function AboutView() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(null));
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader title="About" />
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="max-w-[760px] px-5 py-8">
          <div className="flex items-center gap-5">
            <img src={iconUrl} width={64} height={64} alt="" className="shrink-0" />
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-[-0.02em]">ZHashCheck</h2>
              <p className="mt-1 text-sm text-text-2">
                Hashes, verifies, compares and de-duplicates files on your computer. Nothing leaves it.
              </p>
              <p className="data mt-1 text-[11px] text-text-3">
                {version ? `Version ${version}` : "Version unknown"}, GPL-3.0-or-later
              </p>
            </div>
          </div>

          <section className="mt-9">
            <h3 className="mb-1 text-md font-semibold">Links</h3>
            <div>
              {LINKS.map((l) => (
                <button
                  key={l.url}
                  type="button"
                  onClick={() => void open(l.url)}
                  className="group -mx-2 flex w-[calc(100%+16px)] min-w-0 items-center gap-3 rounded-sm px-2 py-2.5 text-left transition-colors duration-ui hairline-b hover:bg-hover"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{l.label}</span>
                    <span className="data block truncate text-[11px] text-text-3">{l.detail}</span>
                  </span>
                  <IconExternal size={14} className="shrink-0 text-text-3 group-hover:text-text-1" />
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-text-3">Links open in your browser. The app itself never goes online.</p>
          </section>

          <section className="mt-9">
            <h3 className="mb-1 text-md font-semibold">Made with</h3>
            <dl>
              {PARTS.map(([what, how]) => (
                <div key={what} className="flex min-w-0 gap-6 py-2 hairline-b">
                  <dt className="w-[200px] shrink-0 text-sm text-text-3 max-[900px]:w-[150px]">{what}</dt>
                  <dd className="min-w-0 flex-1 text-sm text-text-1">{how}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mt-9">
            <h3 className="mb-1.5 text-md font-semibold">License</h3>
            <p className="max-w-[64ch] text-sm text-text-2">
              ZHashCheck is free software. You can share and change it under the terms of the GNU General Public
              License, version 3 or any later version. It comes with no warranty.
            </p>
            <button
              type="button"
              onClick={() => void open("https://www.gnu.org/licenses/gpl-3.0.html")}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xs text-sm font-medium text-accent-text hover:underline"
            >
              Read the full license <IconExternal size={13} />
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
