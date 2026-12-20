<div align="center">

<img src="./src-tauri/icons/icon.png" alt="ZHashCheck" width="128" height="128" />

# ZHashCheck

### File hashing that stays on your computer.

Drag a file in and get its hashes. Check a download. Compare two files or two folders.
Find duplicates and move the extras to the Trash.

<p>
  <a href="https://zsync.eu/zhashcheck/#download"><img alt="Download" src="https://img.shields.io/badge/download-zsync.eu%2Fzhashcheck-08707F?style=flat-square" /></a>
  <a href="./LICENSE"><img alt="License" src="https://img.shields.io/badge/license-GPL--3.0--or--later-1A7A45?style=flat-square" /></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square" />
  <img alt="Offline" src="https://img.shields.io/badge/network-none-475569?style=flat-square" />
</p>

<sub>Built with <a href="https://tauri.app">Tauri v2</a>, React, Rust and TypeScript</sub>

</div>

---

## What is ZHashCheck?

ZHashCheck is a desktop app that computes the *fingerprint* (hash) of any file on your computer, so you can:

- **Make sure a download isn't corrupted or tampered with**
- **Find duplicate files that take up disk space**
- **Compare two files or two folders to see what changed**
- **Read or write checksum lists** such as the `SHA256SUMS` files published by Ubuntu, Debian, VLC and most open-source projects

You don't need to know what a hash is to use it. Drop a file in the window and ZHashCheck shows you the answer.

> ZHashCheck makes no network requests. Your history stays in a small database on your own computer.

![ZHashCheck hashing six installers with SHA-256 and BLAKE3](docs/screenshots/hash.jpg)

---

## Tour of the app

<table>
<tr>
<td><img src="docs/screenshots/verify.jpg" alt="A download checked against its published SHA-256: it matches" /></td>
<td><img src="docs/screenshots/verify-fail.jpg" alt="A copy with one changed byte: it doesn't match, and the first difference is marked" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/checksum.jpg" alt="A SHA256SUMS list checked against its folder: six files, six matches" /></td>
<td><img src="docs/screenshots/compare.jpg" alt="Two versions of a source folder compared by content" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/duplicates.jpg" alt="Duplicate installers found in Downloads and on the Desktop, extras selected for the Trash" /></td>
<td><img src="docs/screenshots/light.jpg" alt="The Verify tab in the light theme" /></td>
</tr>
</table>

<sub>Real screens with real results: ZIssueSweep's published installers checked against its own SHA256SUMS.txt, one copy with a single flipped byte, and this app's source compared between 0.1.0 and 0.2.0.</sub>

<table>
  <tr>
    <th align="left" width="160">Tab</th>
    <th align="left">What it does</th>
  </tr>
  <tr>
    <td><strong>Hash</strong></td>
    <td>Drop files or a whole folder anywhere in the window. Every algorithm you turn on is computed from one read pass over each file. Results appear as files finish. Click a hash to copy it. Export the list as a checksum file (GNU or BSD tagged), JSON, CSV or Markdown.</td>
  </tr>
  <tr>
    <td><strong>Verify</strong></td>
    <td>Paste a hash from a download page to check your file. When the length fits several algorithms (64 characters could be SHA-256, SHA3-256, BLAKE2 or BLAKE3), all of them are tried in the same read. Or open a whole checksum list (<code>SHA256SUMS</code>, <code>B3SUMS</code>, <code>b2sum</code> output, BSD tagged lines, PGP-signed lists) and check every file in it. Entries that point outside the folder are only checked after you agree.</td>
  </tr>
  <tr>
    <td><strong>Compare</strong></td>
    <td>Pick or drop two files, or two folders. Two files are compared by content, whatever their names. Folders are matched by relative path: you see which files are the same, which changed, which differ in size, which exist on one side only, and which could not be read. A renamed file shows up as only in A plus only in B.</td>
  </tr>
  <tr>
    <td><strong>Duplicates</strong></td>
    <td>Pick one or more folders to scan. ZHashCheck groups files with identical content. Hard links and files reached twice through links count once, because removing them frees nothing. <strong>Files go to the OS Trash</strong>, never deleted for good, and the app never lets you select every copy of a group.</td>
  </tr>
  <tr>
    <td><strong>History</strong></td>
    <td>Files you hash are saved in a small local SQLite database. Search your whole history by path or by any part of a hash. Entries older than the retention you set (90 days by default) are removed automatically.</td>
  </tr>
  <tr>
    <td><strong>Settings</strong></td>
    <td>Default algorithms, theme (dark, light or match the system), density, whether to follow symbolic links and include hidden files, how many files are read at once, and how long history is kept.</td>
  </tr>
  <tr>
    <td><strong>About</strong></td>
    <td>Version, links, license and credits.</td>
  </tr>
</table>

---

## Get it

> **Pre-built installers are on the project homepage, not on GitHub.**
> GitHub hosts the source. Downloads are at **[zsync.eu/zhashcheck](https://zsync.eu/zhashcheck/#download)**.

<table>
  <tr>
    <td align="center" width="33%">
      <h3>Windows</h3>
      The <code>.msi</code> installer<br/>
      <sub>Windows 10 and 11</sub>
    </td>
    <td align="center" width="33%">
      <h3>macOS</h3>
      The <code>.dmg</code><br/>
      <sub>macOS 10.15 Catalina or newer</sub>
    </td>
    <td align="center" width="33%">
      <h3>Linux</h3>
      <code>.deb</code>, <code>.rpm</code> or <code>AppImage</code><br/>
      <sub>Most current distributions</sub>
    </td>
  </tr>
</table>

**[Download ZHashCheck from the homepage](https://zsync.eu/zhashcheck/#download)**

<sub>Prefer to build it yourself? See [Building from source](#building-from-source) below.</sub>

---

## Why check a hash?

When you download a file, two things can go wrong:

1. The download can **get corrupted** on the way, and the file ends up broken.
2. Someone can **tamper with the file**, and you get something other than what was published.

Most trustworthy projects publish a **hash** (a long string of letters and digits) next to each download. If the hash of *your* file matches *theirs*, the file is byte for byte what they published.

With ZHashCheck:

- **Drag the file in.** Hashing starts right away.
- **Comparisons run in constant time**, so checking a hash leaks no timing information.
- **The algorithm is picked from the hash length**, and when a length fits several algorithms, all of them are tried.

---

## What makes ZHashCheck different?

<table>
<tr><td>

### One read pass for all algorithms

Each file is read from disk once and every algorithm you picked is fed from that single read. Adding MD5 to SHA-256 and BLAKE3 costs no extra disk reads. It still takes at least as long as the slowest algorithm needs for the bytes.

</td><td>

### Offline

No HTTP client, no telemetry, no auto-updater. You can check this yourself: `cargo tree | grep -iE "reqwest|ureq|hyper"` returns nothing.

</td></tr>
<tr><td>

### Careful duplicate removal

The duplicate finder narrows down in three steps (size, then a quick XXH3 check of each file's first and last 64 KB, then a full BLAKE3 hash), so it only fully reads files that could be duplicates. Every removal goes to your OS Trash after you confirm it.

</td><td>

### Keyboard-first

<kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>Cmd</kbd>+<kbd>K</kbd> on macOS) opens the command palette with every action. <kbd>Ctrl</kbd>+<kbd>1</kbd> to <kbd>7</kbd> switch tabs, <kbd>Ctrl</kbd>+<kbd>O</kbd> adds files, <kbd>Esc</kbd> cancels a running job. Right-click rows for more.

</td></tr>
</table>

---

## Supported algorithms

<details>
<summary><strong>The full list</strong></summary>

| Family | Algorithms | Notes |
|---|---|---|
| **Modern (recommended)** | SHA-256, SHA-512, BLAKE3, BLAKE2b-256, BLAKE2b-512, BLAKE2s-256, SHA3-256, SHA3-512 | Use these for new work. |
| **Common** | SHA-224, SHA-384 | Less common, still secure. |
| **Legacy** | MD5, SHA-1 | Marked with a warning dot. Still useful to match a publisher who only lists them, but **not safe for security**. |
| **Non-cryptographic** | XXH3-64, XXH3-128, CRC-32 | Very fast. Good for spotting accidental changes, not tampering. |

</details>

---

## Tech stack

<details>
<summary>What's under the hood</summary>

| Layer | Tech |
|---|---|
| Desktop shell | [Tauri v2](https://tauri.app), frameless window with its own title bar |
| Backend | Rust (`tokio` and `rayon`) |
| Hashing | `sha2`, `sha3`, `md-5`, `sha1`, `blake3`, `blake2`, `xxhash-rust`, `crc32fast` |
| Frontend | React 18, TypeScript and Vite |
| Styling | Tailwind CSS 3 with its default palette replaced by the app's own tokens, in-house components, GSAP for the few moving parts |
| Type | Schibsted Grotesk and Azeret Mono, bundled through Fontsource (no font CDN) |
| UI state | Zustand |
| Big lists | TanStack Virtual |
| Local database | SQLite through `rusqlite` |
| Types | `ts-rs`, Rust structs turned into TypeScript automatically |

No HTTP client. No auto-updater. No telemetry. No crash reporter.

</details>

---

## Building from source

> Skip this if you only want to use the app. Get a pre-built installer from **[zsync.eu/zhashcheck](https://zsync.eu/zhashcheck/#download)**.

**Requirements:** [pnpm](https://pnpm.io), [Rust 1.94+](https://rustup.rs), and your platform's [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
git clone https://github.com/TheHolyOneZ/ZHashCheck.git
cd ZHashCheck
pnpm install
pnpm tauri dev
pnpm tauri build
```

The installer for your OS lands in `src-tauri/target/release/bundle/`.

### Other useful commands

```bash
pnpm typecheck
pnpm lint
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

`pnpm dev` on its own opens the interface in a browser with a built-in mock backend, so you can work on the UI without the Rust side. Add `?empty` to start with no history, `?slow` to slow jobs down, or `?os=macos` to see macOS key labels.

---

## Privacy and safety

- **No network calls.** The dependency tree has no HTTP client or updater.
- **All data is local.** History and settings live in a SQLite file in the OS app data folder, and old history is removed after the retention you set.
- **Constant-time comparisons.** Checking a hash never leaks timing information.
- **Deletions go through the Trash.** Duplicates are moved to the OS Trash with the `trash` crate, after a confirmation. The only direct delete in the code is the developer self-test, which runs in development builds only and only removes its own folder inside the system temp directory.
- **Only what you pick.** The app reads the files and folders you pick or drop in. A checksum list can't send it outside its folder unless you agree.

---

## Credits

**TheHolyOneZ**, author, maintainer and designer.
[GitHub](https://github.com/TheHolyOneZ) and [zsync.eu](https://zsync.eu/), with more projects and contact details.

---

## Links

| | |
|---|---|
| **Project homepage** | <https://zsync.eu/zhashcheck/> |
| **Downloads (Windows, macOS, Linux)** | <https://zsync.eu/zhashcheck/#download> (the only place pre-built binaries are published) |
| **Source code** | <https://github.com/TheHolyOneZ/ZHashCheck> |
| **Report a bug or request a feature** | <https://github.com/TheHolyOneZ/ZHashCheck/issues> |
| **Developer's GitHub** | <https://github.com/TheHolyOneZ> |
| **Developer's other projects** | <https://zsync.eu/> |
| **License (GPL-3.0)** | <https://www.gnu.org/licenses/gpl-3.0.html> |

---

## License

ZHashCheck is free software: you can redistribute it and/or modify it under the
terms of the **GNU General Public License** as published by the Free Software
Foundation, either **version 3 of the License, or (at your option) any later
version**.

ZHashCheck is distributed in the hope that it will be useful, but **WITHOUT ANY
WARRANTY**; without even the implied warranty of MERCHANTABILITY or FITNESS FOR
A PARTICULAR PURPOSE. See the [GNU General Public License](https://www.gnu.org/licenses/gpl-3.0.html) for more details.

See [LICENSE](./LICENSE) for the full text.

---

<div align="center">

<sub>By <a href="https://github.com/TheHolyOneZ">TheHolyOneZ</a>. No telemetry, no network, history stays local.</sub>

</div>
