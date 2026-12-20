mod checksum_file;

pub use checksum_file::{hint_from_file_name, parse_checksum_file, ChecksumEntry, ChecksumKind};

use crate::error::{CoreError, CoreResult};
use crate::hashing::{hash_path, Algo, HashOptions, ProgressCb};
use serde::Serialize;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use subtle::ConstantTimeEq;
use ts_rs::TS;

#[derive(Debug, Copy, Clone, Serialize, TS, PartialEq, Eq)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "lowercase")]
pub enum VerifyOutcome {
    Pass,
    Fail,
    Missing,
    Error,
}

pub struct Verified {
    pub algo: Algo,
    pub outcome: VerifyOutcome,
    pub computed: String,
    pub tried: Vec<Algo>,
}

pub fn verify_file_against_hash(
    path: &Path,
    expected: &str,
    algo: Option<Algo>,
) -> CoreResult<(Algo, VerifyOutcome, String)> {
    let v = verify_file_with(path, expected, algo, Arc::new(AtomicBool::new(false)), None)?;
    Ok((v.algo, v.outcome, v.computed))
}

pub fn normalize_expected(expected: &str) -> CoreResult<String> {
    let norm: String = expected
        .trim()
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect::<String>()
        .to_ascii_lowercase();
    if norm.is_empty() {
        return Err(CoreError::msg("Paste the expected hash first."));
    }
    hex::decode(&norm).map_err(|_| {
        CoreError::msg("That hash has characters other than 0-9 and a-f, or an odd length.")
    })?;
    Ok(norm)
}

pub fn verify_file_with(
    path: &Path,
    expected: &str,
    algo: Option<Algo>,
    cancel: Arc<AtomicBool>,
    progress: Option<ProgressCb>,
) -> CoreResult<Verified> {
    let expected_norm = normalize_expected(expected)?;

    let candidates: Vec<Algo> = match algo {
        Some(a) => vec![a],
        None => {
            let by_len = Algo::from_hex_len(expected_norm.len());
            if by_len.is_empty() {
                return Err(CoreError::msg(format!(
                    "No supported algorithm makes a {}-character hash.",
                    expected_norm.len()
                )));
            }
            by_len
        }
    };

    let opts = HashOptions {
        algos: candidates.clone(),
        cancel,
        allow_mmap: true,
    };
    let result = hash_path(path, &opts, progress)?;

    for a in &candidates {
        if let Some(got) = result.hashes.get(a) {
            if bool::from(got.as_bytes().ct_eq(expected_norm.as_bytes())) {
                return Ok(Verified {
                    algo: *a,
                    outcome: VerifyOutcome::Pass,
                    computed: got.clone(),
                    tried: candidates.clone(),
                });
            }
        }
    }

    let first = candidates.first().copied().unwrap_or(Algo::Sha256);
    let computed = result.hashes.get(&first).cloned().unwrap_or_default();
    Ok(Verified {
        algo: first,
        outcome: VerifyOutcome::Fail,
        computed,
        tried: candidates,
    })
}

pub fn resolve_entry(root: &Path, entry: &str) -> (PathBuf, bool) {
    let rel = Path::new(entry);
    if rel.is_absolute() || rel.has_root() {
        return (rel.to_path_buf(), false);
    }
    let mut depth: i64 = 0;
    let mut inside = true;
    for c in rel.components() {
        match c {
            Component::ParentDir => {
                depth -= 1;
                if depth < 0 {
                    inside = false;
                }
            }
            Component::Normal(_) => depth += 1,
            Component::CurDir => {}
            Component::Prefix(_) | Component::RootDir => inside = false,
        }
    }
    (root.join(rel), inside)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entries_outside_the_root_are_flagged() {
        let root = Path::new("/srv/release");
        assert!(resolve_entry(root, "a/b.iso").1);
        assert!(resolve_entry(root, "./a/../b.iso").1);
        assert!(!resolve_entry(root, "../secret").1);
        assert!(!resolve_entry(root, "a/../../secret").1);
        assert!(!resolve_entry(root, "/etc/passwd").1);
    }

    #[test]
    fn ambiguous_hash_tries_every_candidate_in_one_pass() {
        let mut t = tempfile::NamedTempFile::new().unwrap();
        std::io::Write::write_all(&mut t, b"abc").unwrap();
        let blake3 = "6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85";
        let (algo, outcome, _) = verify_file_against_hash(t.path(), blake3, None).unwrap();
        assert_eq!(outcome, VerifyOutcome::Pass);
        assert_eq!(algo, Algo::Blake3);
        let wrong = "0".repeat(64);
        let (_, outcome, _) = verify_file_against_hash(t.path(), &wrong, None).unwrap();
        assert_eq!(outcome, VerifyOutcome::Fail);
    }
}
