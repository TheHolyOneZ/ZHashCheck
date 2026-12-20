mod prefilter;

use crate::error::{CoreError, CoreResult};
use crate::hashing::{hash_path, Algo, HashOptions};
use crate::jobs::{byte_progress, Job};
use crate::scan::{walk, ScanOpts, ScannedFile};
use prefilter::prefilter_hash;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct DedupOpts {
    pub algo: Algo,
    pub follow_symlinks: bool,
    pub include_hidden: bool,
    #[ts(type = "number | null")]
    pub min_size: Option<u64>,
    #[ts(type = "number | null")]
    pub max_size: Option<u64>,
}

impl Default for DedupOpts {
    fn default() -> Self {
        Self {
            algo: Algo::Blake3,
            follow_symlinks: false,
            include_hidden: false,
            min_size: Some(1),
            max_size: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct DuplicateFile {
    pub path: String,
    #[ts(type = "number")]
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub algo: Algo,
    #[ts(type = "number")]
    pub size_each: u64,
    pub files: Vec<DuplicateFile>,
    #[ts(type = "number")]
    pub wasted_bytes: u64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct DedupReport {
    pub roots: Vec<String>,
    pub algo: Algo,
    pub groups: Vec<DuplicateGroup>,
    #[ts(type = "number")]
    pub total_files_scanned: u64,
    #[ts(type = "number")]
    pub total_wasted_bytes: u64,
    #[ts(type = "number")]
    pub linked_skipped: u64,
}

fn check_cancel(job: &Job) -> CoreResult<()> {
    if job.cancel.load(Ordering::Relaxed) {
        Err(CoreError::Cancelled)
    } else {
        Ok(())
    }
}

fn collapse_same_identity(files: Vec<ScannedFile>) -> (Vec<ScannedFile>, u64) {
    let mut seen_paths: HashSet<PathBuf> = HashSet::new();
    let mut seen_ids: HashSet<(u64, u64)> = HashSet::new();
    let mut out = Vec::with_capacity(files.len());
    let mut skipped = 0u64;
    for f in files {
        if !seen_paths.insert(f.path.clone()) {
            skipped += 1;
            continue;
        }
        if let Some(id) = f.identity {
            if !seen_ids.insert(id) {
                skipped += 1;
                continue;
            }
        }
        out.push(f);
    }
    (out, skipped)
}

fn collapse_same_file(paths: Vec<PathBuf>) -> (Vec<PathBuf>, u64) {
    if cfg!(unix) {
        return (paths, 0);
    }
    let mut kept: Vec<PathBuf> = Vec::with_capacity(paths.len());
    let mut skipped = 0u64;
    for p in paths {
        if kept
            .iter()
            .any(|k| same_file::is_same_file(k, &p).unwrap_or(false))
        {
            skipped += 1;
        } else {
            kept.push(p);
        }
    }
    (kept, skipped)
}

pub fn find_duplicates_blocking(
    roots: &[PathBuf],
    opts: &DedupOpts,
    job: &Job,
) -> CoreResult<DedupReport> {
    let scan_opts = ScanOpts {
        follow_symlinks: opts.follow_symlinks,
        include_hidden: opts.include_hidden,
        min_size: opts.min_size,
        max_size: opts.max_size,
    };

    job.set_stage("scanning");
    let mut all: Vec<ScannedFile> = Vec::new();
    for r in roots {
        check_cancel(job)?;
        all.extend(walk(r, &scan_opts));
    }
    let total_scanned = all.len() as u64;
    let (all, mut linked_skipped) = collapse_same_identity(all);

    let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
    for f in all {
        by_size.entry(f.size).or_default().push(f.path);
    }
    by_size.retain(|_, v| v.len() > 1);
    check_cancel(job)?;

    job.set_stage("quick check");
    let candidates: u64 = by_size.values().map(|v| v.len() as u64).sum();
    job.files_total.store(candidates, Ordering::Relaxed);
    job.files_done.store(0, Ordering::Relaxed);
    let cancel = job.cancel.clone();
    let prefiltered: Vec<(u64, Vec<PathBuf>)> = by_size
        .into_par_iter()
        .flat_map_iter(|(size, paths)| {
            let mut buckets: HashMap<u64, Vec<PathBuf>> = HashMap::new();
            for p in paths {
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                if let Ok(digest) = prefilter_hash(&p, size) {
                    buckets.entry(digest).or_default().push(p);
                }
                job.files_done.fetch_add(1, Ordering::Relaxed);
            }
            buckets
                .into_values()
                .filter(|v| v.len() > 1)
                .map(move |v| (size, v))
        })
        .collect();
    check_cancel(job)?;

    job.set_stage("hashing");
    let survivors: u64 = prefiltered.iter().map(|(_, v)| v.len() as u64).sum();
    let survivor_bytes: u64 = prefiltered
        .iter()
        .map(|(size, v)| size * v.len() as u64)
        .sum();
    job.files_total.store(survivors, Ordering::Relaxed);
    job.files_done.store(0, Ordering::Relaxed);
    job.bytes_total.store(survivor_bytes, Ordering::Relaxed);
    job.bytes_done.store(0, Ordering::Relaxed);

    let algo = opts.algo;
    let hashed: Vec<(u64, Vec<(String, PathBuf)>)> = prefiltered
        .into_par_iter()
        .map(|(size, paths)| {
            let mut out = Vec::with_capacity(paths.len());
            for p in paths {
                if job.cancel.load(Ordering::Relaxed) {
                    break;
                }
                let opts_h = HashOptions {
                    algos: vec![algo],
                    cancel: job.cancel.clone(),
                    allow_mmap: false,
                };
                if let Ok(mut r) = hash_path(&p, &opts_h, Some(byte_progress(job))) {
                    if r.bytes == size {
                        if let Some(h) = r.hashes.remove(&algo) {
                            out.push((h, p));
                        }
                    }
                }
                job.files_done.fetch_add(1, Ordering::Relaxed);
            }
            (size, out)
        })
        .collect();
    check_cancel(job)?;

    let mut groups: Vec<DuplicateGroup> = Vec::new();
    for (size, items) in hashed {
        let mut by_hash: HashMap<String, Vec<PathBuf>> = HashMap::new();
        for (h, p) in items {
            by_hash.entry(h).or_default().push(p);
        }
        for (hash, paths) in by_hash {
            let (mut paths, skipped) = collapse_same_file(paths);
            linked_skipped += skipped;
            if paths.len() < 2 {
                continue;
            }
            paths.sort_by(|a, b| {
                a.as_os_str()
                    .len()
                    .cmp(&b.as_os_str().len())
                    .then_with(|| a.cmp(b))
            });
            let n = paths.len() as u64;
            groups.push(DuplicateGroup {
                hash,
                algo,
                size_each: size,
                wasted_bytes: size * (n - 1),
                files: paths
                    .into_iter()
                    .map(|p| DuplicateFile {
                        path: p.display().to_string(),
                        size,
                    })
                    .collect(),
            });
        }
    }

    groups.sort_by(|a, b| {
        b.wasted_bytes
            .cmp(&a.wasted_bytes)
            .then_with(|| a.hash.cmp(&b.hash))
    });
    let total_wasted: u64 = groups.iter().map(|g| g.wasted_bytes).sum();

    Ok(DedupReport {
        roots: roots.iter().map(|p| p.display().to_string()).collect(),
        algo: opts.algo,
        groups,
        total_files_scanned: total_scanned,
        total_wasted_bytes: total_wasted,
        linked_skipped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::JobId;
    use std::io::Write;
    use std::path::Path;

    fn write(dir: &Path, name: &str, body: &[u8]) -> PathBuf {
        let p = dir.join(name);
        let mut f = std::fs::File::create(&p).unwrap();
        f.write_all(body).unwrap();
        p
    }

    fn run(roots: &[PathBuf], opts: &DedupOpts) -> DedupReport {
        find_duplicates_blocking(roots, opts, &Job::new(JobId::new())).unwrap()
    }

    #[test]
    fn groups_identical_files_and_sets_bytes_total() {
        let dir = tempfile::tempdir().unwrap();
        let body = b"identical bytes for hashing!".repeat(100);
        write(dir.path(), "dup_a (1).bin", &body);
        write(dir.path(), "dup_a.bin", &body);
        write(dir.path(), "dup_c.bin", &body);
        write(
            dir.path(),
            "other.bin",
            &b"totally different content here.".repeat(100),
        );
        write(dir.path(), "short.txt", b"short");
        let job = Job::new(JobId::new());
        let r = find_duplicates_blocking(&[dir.path().to_path_buf()], &DedupOpts::default(), &job)
            .unwrap();
        assert_eq!(r.groups.len(), 1);
        assert_eq!(r.groups[0].files.len(), 3);
        assert!(r.groups[0].files[0].path.ends_with("dup_a.bin"));
        assert_eq!(r.groups[0].wasted_bytes, 2 * body.len() as u64);
        assert_eq!(
            job.bytes_total.load(Ordering::Relaxed),
            3 * body.len() as u64
        );
    }

    #[cfg(unix)]
    #[test]
    fn hard_links_are_not_reclaimable() {
        let dir = tempfile::tempdir().unwrap();
        let body = b"same inode twice".repeat(64);
        let a = write(dir.path(), "a.bin", &body);
        std::fs::hard_link(&a, dir.path().join("a-link.bin")).unwrap();
        let r = run(&[dir.path().to_path_buf()], &DedupOpts::default());
        assert!(r.groups.is_empty());
        assert_eq!(r.linked_skipped, 1);
    }

    #[cfg(unix)]
    #[test]
    fn a_file_reached_twice_through_a_followed_link_counts_once() {
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real");
        std::fs::create_dir(&real).unwrap();
        write(&real, "one.bin", &b"only one copy".repeat(64));
        std::os::unix::fs::symlink(&real, dir.path().join("alias")).unwrap();
        let opts = DedupOpts {
            follow_symlinks: true,
            ..Default::default()
        };
        let r = run(&[dir.path().to_path_buf()], &opts);
        assert!(r.groups.is_empty());
        let overlapping = run(
            &[dir.path().to_path_buf(), real.clone()],
            &DedupOpts::default(),
        );
        assert!(overlapping.groups.is_empty());
    }

    #[test]
    fn hidden_files_follow_the_setting() {
        let dir = tempfile::tempdir().unwrap();
        let body = b"hidden twin".repeat(64);
        write(dir.path(), "visible.bin", &body);
        write(dir.path(), ".hidden.bin", &body);
        assert!(run(&[dir.path().to_path_buf()], &DedupOpts::default())
            .groups
            .is_empty());
        let opts = DedupOpts {
            include_hidden: true,
            ..Default::default()
        };
        assert_eq!(run(&[dir.path().to_path_buf()], &opts).groups.len(), 1);
    }

    #[test]
    fn cancelled_scan_returns_cancelled() {
        let dir = tempfile::tempdir().unwrap();
        write(dir.path(), "a", b"x");
        let job = Job::new(JobId::new());
        job.cancel.store(true, Ordering::Relaxed);
        let err =
            find_duplicates_blocking(&[dir.path().to_path_buf()], &DedupOpts::default(), &job)
                .unwrap_err();
        assert!(matches!(err, CoreError::Cancelled));
    }
}
