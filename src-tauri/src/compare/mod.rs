use crate::error::{CoreError, CoreResult};
use crate::hashing::{hash_path, Algo, HashOptions};
use crate::jobs::{byte_progress, Job};
use crate::scan::{walk_results, ScanOpts};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct CompareOpts {
    pub algo: Algo,
    pub follow_symlinks: bool,
    pub include_hidden: bool,
}

impl Default for CompareOpts {
    fn default() -> Self {
        Self {
            algo: Algo::Blake3,
            follow_symlinks: false,
            include_hidden: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct PairedEntry {
    pub rel: String,
    #[ts(type = "number")]
    pub size_a: u64,
    #[ts(type = "number")]
    pub size_b: u64,
    pub hash_a: Option<String>,
    pub hash_b: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct SoloEntry {
    pub rel: String,
    #[ts(type = "number")]
    pub size: u64,
}

#[derive(Debug, Clone, Copy, Serialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "lowercase")]
pub enum CompareSide {
    A,
    B,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct CompareError {
    pub rel: String,
    pub side: CompareSide,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct CompareReport {
    pub single_file: bool,
    pub root_a: String,
    pub root_b: String,
    pub algo: Algo,
    pub identical: Vec<PairedEntry>,
    pub differ: Vec<PairedEntry>,
    pub size_differ: Vec<PairedEntry>,
    pub only_a: Vec<SoloEntry>,
    pub only_b: Vec<SoloEntry>,
    pub errors: Vec<CompareError>,
}

fn open_meta(path: &Path) -> CoreResult<std::fs::Metadata> {
    std::fs::metadata(path)
        .map_err(|err| CoreError::msg(format!("Can't open {} ({err})", path.display())))
}

pub fn compare_paths_blocking(
    a: &Path,
    b: &Path,
    opts: &CompareOpts,
    job: &Job,
) -> CoreResult<CompareReport> {
    let left = open_meta(a)?;
    let right = open_meta(b)?;
    if left.is_dir() && right.is_dir() {
        return compare_folders_blocking(a, b, opts, job);
    }
    if !left.is_file() || !right.is_file() {
        return Err(CoreError::msg(
            "Pick two files or two folders. A file can't be compared with a folder.",
        ));
    }

    let mut report = empty_report(a, b, opts.algo, true);
    let mut pair = PairedEntry {
        rel: String::new(),
        size_a: left.len(),
        size_b: right.len(),
        hash_a: None,
        hash_b: None,
    };
    job.files_total.store(2, Ordering::Relaxed);
    if pair.size_a != pair.size_b {
        job.files_done.store(2, Ordering::Relaxed);
        report.size_differ.push(pair);
        return Ok(report);
    }
    job.bytes_total
        .store(left.len().saturating_mul(2), Ordering::Relaxed);
    let ha = comparison_hash(a, pair.size_a, opts.algo, job);
    let hb = comparison_hash(b, pair.size_b, opts.algo, job);
    if job.cancel.load(Ordering::Relaxed) {
        return Err(CoreError::Cancelled);
    }
    match (ha, hb) {
        (Ok(ha), Ok(hb)) => {
            let same = ha == hb;
            pair.hash_a = Some(ha);
            pair.hash_b = Some(hb);
            if same {
                report.identical.push(pair);
            } else {
                report.differ.push(pair);
            }
        }
        (ha, hb) => {
            for (side, res) in [(CompareSide::A, ha), (CompareSide::B, hb)] {
                if let Err(message) = res {
                    report.errors.push(CompareError {
                        rel: String::new(),
                        side,
                        message,
                    });
                }
            }
        }
    }
    Ok(report)
}

fn empty_report(a: &Path, b: &Path, algo: Algo, single_file: bool) -> CompareReport {
    CompareReport {
        single_file,
        root_a: a.display().to_string(),
        root_b: b.display().to_string(),
        algo,
        identical: Vec::new(),
        differ: Vec::new(),
        size_differ: Vec::new(),
        only_a: Vec::new(),
        only_b: Vec::new(),
        errors: Vec::new(),
    }
}

fn file_sizes(
    root: &Path,
    opts: &ScanOpts,
    job: &Job,
    side: CompareSide,
    errors: &mut Vec<CompareError>,
) -> CoreResult<HashMap<PathBuf, u64>> {
    let mut sizes = HashMap::new();
    for item in walk_results(root, opts) {
        if job.cancel.load(Ordering::Relaxed) {
            return Err(CoreError::Cancelled);
        }
        match item {
            Ok(file) => {
                if let Ok(rel) = file.path.strip_prefix(root) {
                    sizes.insert(rel.to_path_buf(), file.size);
                }
            }
            Err(err) => {
                if err.depth() == 0 {
                    return Err(CoreError::msg(format!(
                        "Can't read {} ({err})",
                        root.display()
                    )));
                }
                let rel = err
                    .path()
                    .and_then(|p| p.strip_prefix(root).ok())
                    .map(|p| p.display().to_string())
                    .unwrap_or_else(|| root.display().to_string());
                let message = err
                    .io_error()
                    .map(|e| e.to_string())
                    .unwrap_or_else(|| err.to_string());
                errors.push(CompareError { rel, side, message });
            }
        }
    }
    Ok(sizes)
}

fn comparison_hash(path: &Path, size: u64, algo: Algo, job: &Job) -> Result<String, String> {
    let options = HashOptions {
        algos: vec![algo],
        cancel: job.cancel.clone(),
        allow_mmap: false,
    };
    let result = hash_path(path, &options, Some(byte_progress(job)));
    job.files_done.fetch_add(1, Ordering::Relaxed);
    let mut result = result.map_err(|err| match err {
        CoreError::Io(io) => io.to_string(),
        other => other.to_string(),
    })?;
    if result.bytes != size {
        return Err(format!(
            "Changed while comparing: expected {size} bytes, read {}",
            result.bytes
        ));
    }
    result
        .hashes
        .remove(&algo)
        .ok_or_else(|| "No digest was produced".to_string())
}

type HashedPair = (PathBuf, u64, Result<String, String>, Result<String, String>);

pub fn compare_folders_blocking(
    a: &Path,
    b: &Path,
    opts: &CompareOpts,
    job: &Job,
) -> CoreResult<CompareReport> {
    let scan_opts = ScanOpts {
        follow_symlinks: opts.follow_symlinks,
        include_hidden: opts.include_hidden,
        ..Default::default()
    };
    let mut report = empty_report(a, b, opts.algo, false);
    let map_a = file_sizes(a, &scan_opts, job, CompareSide::A, &mut report.errors)?;
    let map_b = file_sizes(b, &scan_opts, job, CompareSide::B, &mut report.errors)?;

    let mut to_hash: Vec<(PathBuf, u64)> = Vec::new();
    for (rel, sz) in &map_a {
        match map_b.get(rel) {
            None => report.only_a.push(SoloEntry {
                rel: rel.display().to_string(),
                size: *sz,
            }),
            Some(other) if other != sz => report.size_differ.push(PairedEntry {
                rel: rel.display().to_string(),
                size_a: *sz,
                size_b: *other,
                hash_a: None,
                hash_b: None,
            }),
            Some(_) => to_hash.push((rel.clone(), *sz)),
        }
    }
    for (rel, sz) in &map_b {
        if !map_a.contains_key(rel) {
            report.only_b.push(SoloEntry {
                rel: rel.display().to_string(),
                size: *sz,
            });
        }
    }

    let total_bytes: u64 = to_hash.iter().map(|(_, s)| *s).sum::<u64>() * 2;
    job.bytes_total.store(total_bytes, Ordering::Relaxed);
    job.files_total
        .store((to_hash.len() as u64) * 2, Ordering::Relaxed);

    let hashed: Vec<HashedPair> = to_hash
        .into_par_iter()
        .map(|(rel, sz)| {
            let ha = comparison_hash(&a.join(&rel), sz, opts.algo, job);
            let hb = comparison_hash(&b.join(&rel), sz, opts.algo, job);
            (rel, sz, ha, hb)
        })
        .collect();

    if job.cancel.load(Ordering::Relaxed) {
        return Err(CoreError::Cancelled);
    }

    for (rel, sz, ha, hb) in hashed {
        let rel = rel.display().to_string();
        match (ha, hb) {
            (Ok(ha), Ok(hb)) => {
                let same = ha == hb;
                let entry = PairedEntry {
                    rel,
                    size_a: sz,
                    size_b: sz,
                    hash_a: Some(ha),
                    hash_b: Some(hb),
                };
                if same {
                    report.identical.push(entry);
                } else {
                    report.differ.push(entry);
                }
            }
            (ha, hb) => {
                for (side, res) in [(CompareSide::A, ha), (CompareSide::B, hb)] {
                    if let Err(message) = res {
                        report.errors.push(CompareError {
                            rel: rel.clone(),
                            side,
                            message,
                        });
                    }
                }
            }
        }
    }

    for list in [
        &mut report.identical,
        &mut report.differ,
        &mut report.size_differ,
    ] {
        list.sort_by(|x, y| x.rel.cmp(&y.rel));
    }
    report.only_a.sort_by(|x, y| x.rel.cmp(&y.rel));
    report.only_b.sort_by(|x, y| x.rel.cmp(&y.rel));
    report.errors.sort_by(|x, y| x.rel.cmp(&y.rel));
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::JobId;
    use std::fs;

    fn job() -> Job {
        Job::new(JobId::new())
    }

    #[test]
    fn missing_root_fails_instead_of_returning_an_empty_comparison() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("missing-root");
        let err = compare_paths_blocking(&missing, dir.path(), &CompareOpts::default(), &job())
            .unwrap_err();
        assert!(err.to_string().contains("missing-root"));
    }

    #[test]
    fn folders_are_paired_by_relative_path() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        fs::write(a.path().join("same.txt"), b"same").unwrap();
        fs::write(b.path().join("same.txt"), b"same").unwrap();
        fs::write(a.path().join("differ.txt"), b"version A").unwrap();
        fs::write(b.path().join("differ.txt"), b"version B").unwrap();
        fs::write(a.path().join("renamed-old.txt"), b"moved").unwrap();
        fs::write(b.path().join("renamed-new.txt"), b"moved").unwrap();
        let r =
            compare_paths_blocking(a.path(), b.path(), &CompareOpts::default(), &job()).unwrap();
        assert!(!r.single_file);
        assert_eq!(r.identical.len(), 1);
        assert_eq!(r.differ.len(), 1);
        assert_eq!(r.only_a[0].rel, "renamed-old.txt");
        assert_eq!(r.only_b[0].rel, "renamed-new.txt");
        assert!(r.errors.is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn a_broken_link_is_an_error_entry_not_a_difference() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink("absent", a.path().join("broken-link")).unwrap();
        let mut opts = CompareOpts::default();
        let r = compare_paths_blocking(a.path(), b.path(), &opts, &job()).unwrap();
        assert!(r.errors.is_empty());
        opts.follow_symlinks = true;
        let r = compare_paths_blocking(a.path(), b.path(), &opts, &job()).unwrap();
        assert_eq!(r.errors.len(), 1);
        assert_eq!(r.errors[0].rel, "broken-link");
        assert_eq!(r.errors[0].side, CompareSide::A);
        assert!(r.differ.is_empty());
    }

    #[test]
    fn a_file_that_changes_size_after_the_scan_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("changed.bin");
        fs::write(&file, b"original").unwrap();
        fs::write(&file, b"short").unwrap();
        let err = comparison_hash(&file, 8, Algo::Blake3, &job()).unwrap_err();
        assert!(err.contains("Changed while comparing"));
        fs::remove_file(&file).unwrap();
        assert!(comparison_hash(&file, 8, Algo::Blake3, &job()).is_err());
    }

    #[test]
    fn two_files_with_different_names_are_compared_by_content() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("old release.zip");
        let b = dir.path().join("new.zip");
        fs::write(&a, b"abc").unwrap();
        fs::write(&b, b"abc").unwrap();
        let same = compare_paths_blocking(&a, &b, &CompareOpts::default(), &job()).unwrap();
        assert!(same.single_file);
        assert_eq!(same.identical.len(), 1);
        fs::write(&b, b"abd").unwrap();
        let changed = compare_paths_blocking(&a, &b, &CompareOpts::default(), &job()).unwrap();
        assert_eq!(changed.differ.len(), 1);
        fs::write(&b, b"").unwrap();
        let shorter = compare_paths_blocking(&a, &b, &CompareOpts::default(), &job()).unwrap();
        assert_eq!(shorter.size_differ.len(), 1);
    }

    #[test]
    fn a_file_and_a_folder_are_refused() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("f.bin");
        fs::write(&file, b"data").unwrap();
        assert!(
            compare_paths_blocking(&file, dir.path(), &CompareOpts::default(), &job()).is_err()
        );
    }

    #[test]
    fn cancelled_comparison_returns_cancelled() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        fs::write(a.path().join("x"), b"1").unwrap();
        fs::write(b.path().join("x"), b"1").unwrap();
        let j = job();
        j.cancel.store(true, Ordering::Relaxed);
        let err =
            compare_paths_blocking(a.path(), b.path(), &CompareOpts::default(), &j).unwrap_err();
        assert!(matches!(err, CoreError::Cancelled));
    }
}
