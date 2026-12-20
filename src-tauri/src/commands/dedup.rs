use crate::dedup::{find_duplicates_blocking, DedupOpts};
use crate::error::{CmdResult, CoreError};
use crate::jobs;
use std::path::PathBuf;
use tauri::AppHandle;

#[tauri::command]
pub async fn find_duplicates(
    app: AppHandle,
    roots: Vec<String>,
    opts: Option<DedupOpts>,
) -> CmdResult<String> {
    let job = jobs::create();
    let job_id = job.id.0.clone();
    let opts = opts.unwrap_or_default();
    jobs::spawn_ticker(app.clone(), job.clone());

    tauri::async_runtime::spawn_blocking(move || {
        let paths: Vec<PathBuf> = roots.into_iter().map(PathBuf::from).collect();
        match find_duplicates_blocking(&paths, &opts, &job) {
            Ok(report) if !jobs::is_cancelled(&job) => {
                jobs::emit_report(&app, "dedup:report", &job, report);
            }
            Ok(_) | Err(CoreError::Cancelled) => {}
            Err(e) => jobs::emit_error(&app, &job, None, &e.to_string()),
        }
        jobs::emit_progress(&app, &job, true);
        jobs::emit_done(&app, &job);
        jobs::finish(&job.id.0);
    });

    Ok(job_id)
}
