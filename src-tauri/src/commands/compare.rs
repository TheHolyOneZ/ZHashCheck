use crate::compare::{compare_paths_blocking, CompareOpts};
use crate::error::{CmdResult, CoreError};
use crate::jobs;
use std::path::PathBuf;
use tauri::AppHandle;

#[tauri::command]
pub async fn compare_folders(
    app: AppHandle,
    a: String,
    b: String,
    opts: Option<CompareOpts>,
) -> CmdResult<String> {
    let job = jobs::create();
    let job_id = job.id.0.clone();
    let opts = opts.unwrap_or_default();
    jobs::spawn_ticker(app.clone(), job.clone());

    tauri::async_runtime::spawn_blocking(move || {
        match compare_paths_blocking(&PathBuf::from(a), &PathBuf::from(b), &opts, &job) {
            Ok(report) if !jobs::is_cancelled(&job) => {
                jobs::emit_report(&app, "compare:report", &job, report);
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
