// Copyright (c) 2026 TheHolyOneZ

use crate::error::{CoreError, CoreResult};
use crate::hashing::{hash_path, Algo, HashOptions};
use crate::jobs::Job;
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
    pub size_a: u64,
    pub size_b: u64,
    pub hash_a: Option<String>,
    pub hash_b: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct SoloEntry {
    pub rel: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct CompareReport {
    pub root_a: String,
    pub root_b: String,
    pub algo: Algo,
    pub identical: Vec<PairedEntry>,
    pub differ: Vec<PairedEntry>,
    pub only_a: Vec<SoloEntry>,
    pub only_b: Vec<SoloEntry>,

    pub size_differ: Vec<PairedEntry>,
}

fn file_sizes(root: &Path, opts: &ScanOpts, job: &Job) -> CoreResult<HashMap<PathBuf, u64>> {
    let mut sizes = HashMap::new();
    for file in walk_results(root, opts) {
        if job.cancel.load(Ordering::Relaxed) {
            return Err(CoreError::Cancelled);
        }
        let file = file
            .map_err(|err| CoreError::msg(format!("Could not scan {} ({err})", root.display())))?;
        let relative = file.path.strip_prefix(root).map_err(|_| {
            CoreError::msg(format!(
                "Unexpected path {} under {}",
                file.path.display(),
                root.display()
            ))
        })?;
        sizes.insert(relative.to_owned(), file.size);
    }
    Ok(sizes)
}

fn comparison_hash(path: &Path, size: u64, algo: Algo, job: &Job) -> CoreResult<String> {
    let options = HashOptions {
        algos: vec![algo],
        cancel: job.cancel.clone(),
        // A concurrent truncation can invalidate a memory map before we can report it.
        allow_mmap: false,
    };
    let mut result = hash_path(path, &options, None).map_err(|err| match err {
        CoreError::Cancelled => err,
        _ => CoreError::msg(format!("Could not read {} ({err})", path.display())),
    })?;
    if result.bytes != size {
        return Err(CoreError::msg(format!(
            "File size changed during comparison ({})",
            path.display()
        )));
    }
    let hash = result
        .hashes
        .remove(&algo)
        .ok_or_else(|| CoreError::msg(format!("Missing digest for {}", path.display())))?;
    job.files_done.fetch_add(1, Ordering::Relaxed);
    job.bytes_done.fetch_add(size, Ordering::Relaxed);
    Ok(hash)
}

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
    let map_a = file_sizes(a, &scan_opts, job)?;
    let map_b = file_sizes(b, &scan_opts, job)?;

    let mut only_a: Vec<SoloEntry> = Vec::new();
    let mut only_b: Vec<SoloEntry> = Vec::new();
    let mut size_differ: Vec<PairedEntry> = Vec::new();
    let mut to_hash: Vec<(PathBuf, u64)> = Vec::new();

    for (rel, sz) in &map_a {
        match map_b.get(rel) {
            None => only_a.push(SoloEntry {
                rel: rel.display().to_string(),
                size: *sz,
            }),
            Some(other) if other != sz => size_differ.push(PairedEntry {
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
            only_b.push(SoloEntry {
                rel: rel.display().to_string(),
                size: *sz,
            });
        }
    }

    let total_bytes: u64 = to_hash.iter().map(|(_, s)| *s).sum::<u64>() * 2;
    job.bytes_total.store(total_bytes, Ordering::Relaxed);
    job.files_total
        .store((to_hash.len() as u64) * 2, Ordering::Relaxed);

    let paired: CoreResult<Vec<PairedEntry>> = to_hash
        .par_iter()
        .map(|(rel, sz)| {
            let path_a = a.join(rel);
            let path_b = b.join(rel);
            let ha = comparison_hash(&path_a, *sz, opts.algo, job)?;
            let hb = comparison_hash(&path_b, *sz, opts.algo, job)?;
            Ok(PairedEntry {
                rel: rel.display().to_string(),
                size_a: *sz,
                size_b: *sz,
                hash_a: Some(ha),
                hash_b: Some(hb),
            })
        })
        .collect();

    let (identical, differ): (Vec<PairedEntry>, Vec<PairedEntry>) = paired?
        .into_iter()
        .partition(|p| matches!((&p.hash_a, &p.hash_b), (Some(a), Some(b)) if a == b));

    Ok(CompareReport {
        root_a: a.display().to_string(),
        root_b: b.display().to_string(),
        algo: opts.algo,
        identical,
        differ,
        only_a,
        only_b,
        size_differ,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::JobId;
    use std::fs;

    #[test]
    fn missing_root_fails_instead_of_returning_an_empty_comparison() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("missing-root");
        let job = Job::new(JobId::new());
        let error = compare_folders_blocking(&missing, dir.path(), &CompareOpts::default(), &job)
            .unwrap_err();
        assert!(error.to_string().contains("missing-root"));
    }

    #[cfg(unix)]
    #[test]
    fn reports_a_broken_link_only_when_following_links() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink("absent", a.path().join("broken-link")).unwrap();
        let job = Job::new(JobId::new());
        let mut opts = CompareOpts::default();
        compare_folders_blocking(a.path(), b.path(), &opts, &job).unwrap();
        opts.follow_symlinks = true;
        let error = compare_folders_blocking(a.path(), b.path(), &opts, &job).unwrap_err();
        assert!(error.to_string().contains("broken-link"));
    }

    #[test]
    fn a_file_changed_or_removed_after_scan_cannot_produce_a_digest() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("changed.bin");
        let job = Job::new(JobId::new());
        fs::write(&file, b"original").unwrap();
        let size =
            file_sizes(dir.path(), &ScanOpts::default(), &job).unwrap()[Path::new("changed.bin")];
        fs::write(&file, b"short").unwrap();
        let err = comparison_hash(&file, size, Algo::Blake3, &job).unwrap_err();
        assert!(err.to_string().contains("changed.bin"));
        fs::remove_file(&file).unwrap();
        let err = comparison_hash(&file, size, Algo::Blake3, &job).unwrap_err();
        assert!(err.to_string().contains("changed.bin"));
    }
}
