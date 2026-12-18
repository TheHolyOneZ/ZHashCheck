// Copyright (c) 2026 TheHolyOneZ

use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Default)]
pub struct ScanOpts {
    pub follow_symlinks: bool,
    pub include_hidden: bool,
    pub min_size: Option<u64>,
    pub max_size: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct ScannedFile {
    pub path: PathBuf,
    pub size: u64,
}

pub fn walk(root: &Path, opts: &ScanOpts) -> Vec<ScannedFile> {
    walk_results(root, opts).filter_map(Result::ok).collect()
}

// Comparison needs every scan error. Other callers can keep scanning readable files.
pub(crate) fn walk_results<'a>(
    root: &Path,
    opts: &'a ScanOpts,
) -> impl Iterator<Item = Result<ScannedFile, walkdir::Error>> + 'a {
    WalkDir::new(root)
        .follow_links(opts.follow_symlinks)
        .into_iter()
        .filter_entry(move |entry| {
            opts.include_hidden || entry.depth() == 0 || !is_hidden(entry.file_name())
        })
        .filter_map(move |entry| {
            let entry = match entry {
                Ok(entry) if entry.file_type().is_file() => entry,
                Ok(_) => return None,
                Err(error) => return Some(Err(error)),
            };
            let size = match entry.metadata() {
                Ok(meta) => meta.len(),
                Err(error) => return Some(Err(error)),
            };
            if opts.min_size.is_some_and(|min| size < min)
                || opts.max_size.is_some_and(|max| size > max)
            {
                return None;
            }
            Some(Ok(ScannedFile {
                path: entry.into_path(),
                size,
            }))
        })
}

fn is_hidden(name: &std::ffi::OsStr) -> bool {
    name.to_str().map(|s| s.starts_with('.')).unwrap_or(false)
}
