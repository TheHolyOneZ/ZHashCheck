use std::path::PathBuf;
use std::sync::atomic::Ordering;

use crate::error::{AppError, CmdResult};
use crate::hashing::{hash_path, Algo, HashOptions};
use crate::jobs;
use crate::persist;
use crate::scan::{walk, ScanOpts};
use rayon::prelude::*;
use serde::Deserialize;
use tauri::AppHandle;
use ts_rs::TS;

#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct ScanPrefs {
    pub follow_symlinks: bool,
    pub include_hidden: bool,
}

impl From<ScanPrefs> for ScanOpts {
    fn from(p: ScanPrefs) -> Self {
        ScanOpts {
            follow_symlinks: p.follow_symlinks,
            include_hidden: p.include_hidden,
            ..Default::default()
        }
    }
}

#[tauri::command]
pub async fn hash_files(
    app: AppHandle,
    paths: Vec<String>,
    algos: Vec<Algo>,
    scan: Option<ScanPrefs>,
) -> CmdResult<String> {
    let job = jobs::create();
    let job_id = job.id.0.clone();
    let scan_opts: ScanOpts = scan.unwrap_or_default().into();
    let algos = if algos.is_empty() {
        vec![Algo::Sha256, Algo::Blake3]
    } else {
        algos
    };
    jobs::spawn_ticker(app.clone(), job.clone());

    tauri::async_runtime::spawn_blocking(move || {
        job.set_stage("scanning");
        let mut expanded: Vec<(PathBuf, u64)> = Vec::new();
        for raw in paths {
            if jobs::is_cancelled(&job) {
                break;
            }
            let p = PathBuf::from(raw);
            match std::fs::metadata(&p) {
                Ok(meta) if meta.is_dir() => {
                    expanded.extend(walk(&p, &scan_opts).into_iter().map(|f| (f.path, f.size)));
                }
                Ok(meta) => expanded.push((p, meta.len())),
                Err(_) => expanded.push((p, 0)),
            }
        }
        job.bytes_total
            .store(expanded.iter().map(|(_, s)| *s).sum(), Ordering::Relaxed);
        job.files_total
            .store(expanded.len() as u64, Ordering::Relaxed);
        job.set_stage("hashing");

        expanded.par_iter().for_each(|(path, _)| {
            if jobs::is_cancelled(&job) {
                return;
            }
            let opts = HashOptions {
                algos: algos.clone(),
                cancel: job.cancel.clone(),
                allow_mmap: true,
            };
            match hash_path(path, &opts, Some(jobs::byte_progress(&job))) {
                Ok(out) => {
                    job.files_done.fetch_add(1, Ordering::Relaxed);
                    let path_str = path.display().to_string();
                    jobs::emit_file_done(&app, &job, &path_str, &out);
                    jobs::emit_progress(&app, &job, false);

                    let app_for_hist = app.clone();
                    let hashes_for_hist = out.hashes.clone();
                    let bytes_for_hist = out.bytes;
                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = persist::record_hash(
                            &app_for_hist,
                            &path_str,
                            bytes_for_hist,
                            &hashes_for_hist,
                        )
                        .await
                        {
                            tracing::warn!("history record failed: {e}");
                        }
                    });
                }
                Err(crate::error::CoreError::Cancelled) => {}
                Err(e) => {
                    job.files_done.fetch_add(1, Ordering::Relaxed);
                    jobs::emit_error(
                        &app,
                        &job,
                        Some(&path.display().to_string()),
                        &e.to_string(),
                    );
                }
            }
        });

        jobs::emit_progress(&app, &job, true);
        jobs::emit_done(&app, &job);
        jobs::finish(&job.id.0);
    });

    Ok(job_id)
}

#[tauri::command]
pub async fn hash_text(
    text: String,
    algos: Vec<Algo>,
) -> CmdResult<std::collections::BTreeMap<Algo, String>> {
    use crate::hashing::MultiDigest;
    let algos = if algos.is_empty() {
        vec![Algo::Sha256, Algo::Blake3]
    } else {
        algos
    };
    let mut md = MultiDigest::new(&algos);
    md.update(text.as_bytes());
    Ok(md.finalize())
}

#[tauri::command]
pub async fn cancel_job(id: String) -> CmdResult<()> {
    jobs::cancel(&id).map_err(AppError::from)
}
