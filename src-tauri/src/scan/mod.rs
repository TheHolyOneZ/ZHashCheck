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
    pub identity: Option<(u64, u64)>,
}

pub fn walk(root: &Path, opts: &ScanOpts) -> Vec<ScannedFile> {
    walk_results(root, opts).filter_map(Result::ok).collect()
}

pub fn walk_results<'a>(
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
            let meta = match entry.metadata() {
                Ok(meta) => meta,
                Err(error) => return Some(Err(error)),
            };
            let size = meta.len();
            if opts.min_size.is_some_and(|min| size < min)
                || opts.max_size.is_some_and(|max| size > max)
            {
                return None;
            }
            Some(Ok(ScannedFile {
                path: entry.into_path(),
                size,
                identity: identity(&meta),
            }))
        })
}

#[cfg(unix)]
fn identity(meta: &std::fs::Metadata) -> Option<(u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    Some((meta.dev(), meta.ino()))
}

#[cfg(not(unix))]
fn identity(_meta: &std::fs::Metadata) -> Option<(u64, u64)> {
    None
}

fn is_hidden(name: &std::ffi::OsStr) -> bool {
    name.to_str().map(|s| s.starts_with('.')).unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hidden_files_are_skipped_unless_asked() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("seen.txt"), b"a").unwrap();
        std::fs::write(dir.path().join(".hidden.txt"), b"b").unwrap();
        std::fs::create_dir(dir.path().join(".git")).unwrap();
        std::fs::write(dir.path().join(".git").join("HEAD"), b"c").unwrap();
        assert_eq!(walk(dir.path(), &ScanOpts::default()).len(), 1);
        let all = ScanOpts {
            include_hidden: true,
            ..Default::default()
        };
        assert_eq!(walk(dir.path(), &all).len(), 3);
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_are_followed_only_when_asked() {
        let dir = tempfile::tempdir().unwrap();
        let target = tempfile::tempdir().unwrap();
        std::fs::write(target.path().join("inside.txt"), b"a").unwrap();
        std::os::unix::fs::symlink(target.path(), dir.path().join("link")).unwrap();
        assert_eq!(walk(dir.path(), &ScanOpts::default()).len(), 0);
        let follow = ScanOpts {
            follow_symlinks: true,
            ..Default::default()
        };
        assert_eq!(walk(dir.path(), &follow).len(), 1);
    }
}
