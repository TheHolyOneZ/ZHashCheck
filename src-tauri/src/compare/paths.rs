// SPDX-License-Identifier: GPL-3.0-or-later
use super::{compare_folders_blocking, CompareOpts, CompareReport, PairedEntry};
use crate::error::{CoreError, CoreResult};
use crate::hashing::{hash_path, Algo, HashOptions};
use crate::jobs::Job;
use std::fs;
use std::path::Path;
use std::sync::atomic::Ordering;

fn metadata(path: &Path) -> CoreResult<fs::Metadata> {
    fs::metadata(path)
        .map_err(|err| CoreError::msg(format!("Could not access {} ({err})", path.display())))
}

fn digest(path: &Path, size: u64, algo: Algo, job: &Job) -> CoreResult<String> {
    let options = HashOptions {
        algos: vec![algo],
        cancel: job.cancel.clone(),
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
    job.bytes_done.fetch_add(size, Ordering::Relaxed);
    result
        .hashes
        .remove(&algo)
        .ok_or_else(|| CoreError::msg(format!("Missing digest for {}", path.display())))
}

pub fn compare_paths_blocking(
    a: &Path,
    b: &Path,
    opts: &CompareOpts,
    job: &Job,
) -> CoreResult<CompareReport> {
    if job.cancel.load(Ordering::Relaxed) {
        return Err(CoreError::Cancelled);
    }
    let left = metadata(a)?;
    let right = metadata(b)?;
    if left.is_dir() && right.is_dir() {
        return compare_folders_blocking(a, b, opts, job);
    }
    if !left.is_file() || !right.is_file() {
        return Err(CoreError::msg(
            "Select two files or two folders to compare.",
        ));
    }

    let mut report = CompareReport {
        single_file: true,
        root_a: a.display().to_string(),
        root_b: b.display().to_string(),
        algo: opts.algo,
        identical: Vec::new(),
        differ: Vec::new(),
        size_differ: Vec::new(),
        only_a: Vec::new(),
        only_b: Vec::new(),
    };
    // The two inputs are the pair. Their filenames need not match.
    let mut pair = PairedEntry {
        rel: String::new(),
        size_a: left.len(),
        size_b: right.len(),
        hash_a: None,
        hash_b: None,
    };
    job.files_total.store(1, Ordering::Relaxed);
    if pair.size_a != pair.size_b {
        report.size_differ.push(pair);
        return Ok(report);
    }
    job.bytes_total
        .store(left.len().saturating_mul(2), Ordering::Relaxed);
    pair.hash_a = Some(digest(a, pair.size_a, opts.algo, job)?);
    pair.hash_b = Some(digest(b, pair.size_b, opts.algo, job)?);
    if pair.hash_a == pair.hash_b {
        report.identical.push(pair);
    } else {
        report.differ.push(pair);
    }
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::JobId;

    fn compare(a: &Path, b: &Path) -> CoreResult<CompareReport> {
        compare_paths_blocking(a, b, &CompareOpts::default(), &Job::new(JobId::new()))
    }

    #[test]
    fn files_with_different_names_are_compared_by_content() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("old release.zip");
        let b = dir.path().join("new.zip");
        fs::write(&a, b"abc").unwrap();
        fs::write(&b, b"abc").unwrap();
        let same = compare(&a, &b).unwrap();
        assert!(same.single_file);
        assert!(same.identical[0].hash_a.is_some());
        fs::write(&b, b"abd").unwrap();
        let changed = compare(&a, &b).unwrap();
        assert_ne!(changed.differ[0].hash_a, changed.differ[0].hash_b);
        fs::write(&b, b"").unwrap();
        let shorter = compare(&a, &b).unwrap();
        assert!(shorter.size_differ[0].hash_a.is_none());
        fs::write(&a, b"").unwrap();
        assert_eq!(compare(&a, &b).unwrap().identical.len(), 1);
    }

    #[test]
    fn directories_still_pair_entries_by_relative_path() {
        let dir = tempfile::tempdir().unwrap();
        let a = dir.path().join("Old.app");
        let b = dir.path().join("New.app");
        for root in [&a, &b] {
            fs::create_dir_all(root.join("Contents")).unwrap();
            fs::write(root.join("Contents").join("same"), b"abc").unwrap();
        }
        fs::write(b.join("extra"), b"added").unwrap();
        let report = compare(&a, &b).unwrap();
        assert!(!report.single_file);
        assert_eq!(report.identical.len(), 1);
        assert_eq!(report.only_b[0].rel, "extra");
    }

    #[test]
    fn invalid_inputs_fail_before_comparison() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("missing.bin");
        let error = compare(dir.path(), &file).unwrap_err();
        assert!(error.to_string().contains("missing.bin"));
        fs::write(&file, b"data").unwrap();
        assert!(compare(&file, dir.path()).is_err());
        assert!(compare(dir.path(), &file).is_err());
    }
}
