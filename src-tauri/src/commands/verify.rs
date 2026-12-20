use crate::error::{AppError, CmdResult, CoreError};
use crate::hashing::Algo;
use crate::jobs;
use crate::verify::{
    hint_from_file_name, normalize_expected, parse_checksum_file, resolve_entry, verify_file_with,
    ChecksumKind, VerifyOutcome,
};
use rayon::prelude::*;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use tauri::AppHandle;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct PasteVerify {
    pub path: String,
    pub algo: Algo,
    pub outcome: VerifyOutcome,
    pub computed: String,
    pub expected: String,
    pub tried: Vec<Algo>,
}

fn user_error(message: impl Into<String>) -> AppError {
    AppError {
        kind: "error".into(),
        message: message.into(),
    }
}

#[tauri::command]
pub async fn verify_paste(
    app: AppHandle,
    path: String,
    hash: String,
    algo: Option<Algo>,
) -> CmdResult<String> {
    let expected = normalize_expected(&hash)?;
    if algo.is_none() && Algo::from_hex_len(expected.len()).is_empty() {
        return Err(user_error(format!(
            "No supported algorithm makes a {}-character hash.",
            expected.len()
        )));
    }
    let p = PathBuf::from(&path);
    let meta = std::fs::metadata(&p).map_err(|e| user_error(format!("Can't open {path} ({e})")))?;
    if !meta.is_file() {
        return Err(user_error(format!("{path} is a folder. Pick a file.")));
    }

    let job = jobs::create();
    let job_id = job.id.0.clone();
    job.files_total.store(1, Ordering::Relaxed);
    job.bytes_total.store(meta.len(), Ordering::Relaxed);
    job.set_stage("verifying");
    jobs::spawn_ticker(app.clone(), job.clone());

    tauri::async_runtime::spawn_blocking(move || {
        let res = verify_file_with(
            &p,
            &expected,
            algo,
            job.cancel.clone(),
            Some(jobs::byte_progress(&job)),
        );
        job.files_done.store(1, Ordering::Relaxed);
        match res {
            Ok(v) if !jobs::is_cancelled(&job) => jobs::emit_report(
                &app,
                "paste:report",
                &job,
                PasteVerify {
                    path,
                    algo: v.algo,
                    outcome: v.outcome,
                    computed: v.computed,
                    expected,
                    tried: v.tried,
                },
            ),
            Ok(_) | Err(CoreError::Cancelled) => {}
            Err(e) => jobs::emit_error(&app, &job, None, &e.to_string()),
        }
        jobs::emit_progress(&app, &job, true);
        jobs::emit_done(&app, &job);
        jobs::finish(&job.id.0);
    });

    Ok(job_id)
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct ChecksumFileReport {
    pub kind: ChecksumKind,
    pub checksum_path: String,
    pub root: String,
    pub entries: Vec<ChecksumEntryResult>,
    pub passed: u32,
    pub failed: u32,
    pub missing: u32,
    pub errors: u32,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct ChecksumEntryResult {
    pub path: String,
    pub algo: Algo,
    pub tried: Vec<Algo>,
    pub expected: String,
    pub outcome: VerifyOutcome,
    pub computed: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct VerifyStart {
    pub job_id: Option<String>,
    pub outside: Vec<String>,
    pub entries: u32,
}

#[tauri::command]
pub async fn verify_checksum_file(
    app: AppHandle,
    checksum_path: String,
    root_dir: Option<String>,
    allow_outside: Option<bool>,
) -> CmdResult<VerifyStart> {
    let cs_path = PathBuf::from(&checksum_path);
    let bytes = std::fs::read(&cs_path)
        .map_err(|e| user_error(format!("Can't read {checksum_path} ({e})")))?;
    let content = String::from_utf8_lossy(&bytes);
    let hint = cs_path
        .file_name()
        .and_then(|n| n.to_str())
        .and_then(hint_from_file_name);
    let (kind, entries) = parse_checksum_file(&content, hint)?;
    let root = match root_dir.filter(|r| !r.trim().is_empty()) {
        Some(r) => PathBuf::from(r),
        None => cs_path.parent().map(Path::to_path_buf).unwrap_or_default(),
    };

    let resolved: Vec<_> = entries
        .into_iter()
        .map(|e| {
            let (full, inside) = resolve_entry(&root, &e.path);
            (e, full, inside)
        })
        .collect();
    let outside: Vec<String> = resolved
        .iter()
        .filter(|(_, _, inside)| !inside)
        .map(|(e, _, _)| e.path.clone())
        .collect();
    let count = resolved.len() as u32;
    if !outside.is_empty() && !allow_outside.unwrap_or(false) {
        return Ok(VerifyStart {
            job_id: None,
            outside,
            entries: count,
        });
    }

    let job = jobs::create();
    let job_id = job.id.0.clone();
    job.files_total.store(count as u64, Ordering::Relaxed);
    job.bytes_total.store(
        resolved
            .iter()
            .filter_map(|(_, full, _)| std::fs::metadata(full).ok().map(|m| m.len()))
            .sum(),
        Ordering::Relaxed,
    );
    job.set_stage("verifying");
    jobs::spawn_ticker(app.clone(), job.clone());

    tauri::async_runtime::spawn_blocking(move || {
        let results: Vec<ChecksumEntryResult> = resolved
            .into_par_iter()
            .map(|(entry, full, _)| {
                let tried = entry.candidates();
                let algo = entry
                    .algo
                    .or_else(|| tried.first().copied())
                    .unwrap_or(Algo::Sha256);
                let mut result = ChecksumEntryResult {
                    path: entry.path.clone(),
                    algo,
                    tried: tried.clone(),
                    expected: entry.hex.clone(),
                    outcome: VerifyOutcome::Missing,
                    computed: None,
                    error: None,
                };
                if jobs::is_cancelled(&job) {
                    return result;
                }
                match std::fs::metadata(&full) {
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => {
                        result.outcome = VerifyOutcome::Error;
                        result.error = Some(e.to_string());
                    }
                    Ok(m) if !m.is_file() => {
                        result.outcome = VerifyOutcome::Error;
                        result.error = Some("This is a folder, not a file".into());
                    }
                    Ok(_) => match verify_file_with(
                        &full,
                        &entry.hex,
                        entry.algo,
                        job.cancel.clone(),
                        Some(jobs::byte_progress(&job)),
                    ) {
                        Ok(v) => {
                            result.algo = v.algo;
                            result.outcome = v.outcome;
                            result.computed = Some(v.computed);
                        }
                        Err(CoreError::Io(e)) => {
                            result.outcome = VerifyOutcome::Error;
                            result.error = Some(e.to_string());
                        }
                        Err(e) => {
                            result.outcome = VerifyOutcome::Error;
                            result.error = Some(e.to_string());
                        }
                    },
                }
                job.files_done.fetch_add(1, Ordering::Relaxed);
                result
            })
            .collect();

        if !jobs::is_cancelled(&job) {
            let count = |o: VerifyOutcome| results.iter().filter(|r| r.outcome == o).count() as u32;
            let report = ChecksumFileReport {
                kind,
                checksum_path,
                root: root.display().to_string(),
                passed: count(VerifyOutcome::Pass),
                failed: count(VerifyOutcome::Fail),
                missing: count(VerifyOutcome::Missing),
                errors: count(VerifyOutcome::Error),
                entries: results,
            };
            jobs::emit_report(&app, "verify:report", &job, report);
        }
        jobs::emit_progress(&app, &job, true);
        jobs::emit_done(&app, &job);
        jobs::finish(&job.id.0);
    });

    Ok(VerifyStart {
        job_id: Some(job_id),
        outside: Vec::new(),
        entries: count,
    })
}
