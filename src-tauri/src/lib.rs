pub mod commands;
pub mod compare;
pub mod dedup;
pub mod error;
pub mod hashing;
pub mod jobs;
pub mod persist;
pub mod scan;
pub mod trash_log;
pub mod verify;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("zhashcheck=info,warn")),
        )
        .try_init();

    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            if let Ok(path) = persist::db_path_sync(app.handle()) {
                let threads = persist::read_settings_blocking(&path).and_then(|s| s.thread_count);
                if let Some(n) = threads.filter(|n| *n > 0) {
                    if let Err(e) = rayon::ThreadPoolBuilder::new()
                        .num_threads(n as usize)
                        .build_global()
                    {
                        tracing::warn!("thread pool setup failed: {e}");
                    }
                }
            }

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = persist::init(&handle).await {
                    tracing::warn!("persistence init failed: {e}");
                }
            });

            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
                use tauri::Emitter;
                let h = app.handle();
                let about =
                    MenuItem::with_id(h, "help.about", "About ZHashCheck", true, None::<&str>)?;
                let app_menu = Submenu::with_items(
                    h,
                    "ZHashCheck",
                    true,
                    &[
                        &about,
                        &PredefinedMenuItem::separator(h)?,
                        &PredefinedMenuItem::services(h, None)?,
                        &PredefinedMenuItem::separator(h)?,
                        &PredefinedMenuItem::hide(h, None)?,
                        &PredefinedMenuItem::hide_others(h, None)?,
                        &PredefinedMenuItem::show_all(h, None)?,
                        &PredefinedMenuItem::separator(h)?,
                        &PredefinedMenuItem::quit(h, Some("Quit ZHashCheck"))?,
                    ],
                )?;
                let edit_menu = Submenu::with_items(
                    h,
                    "Edit",
                    true,
                    &[
                        &PredefinedMenuItem::undo(h, None)?,
                        &PredefinedMenuItem::redo(h, None)?,
                        &PredefinedMenuItem::separator(h)?,
                        &PredefinedMenuItem::cut(h, None)?,
                        &PredefinedMenuItem::copy(h, None)?,
                        &PredefinedMenuItem::paste(h, None)?,
                        &PredefinedMenuItem::select_all(h, None)?,
                    ],
                )?;
                app.set_menu(Menu::with_items(h, &[&app_menu, &edit_menu])?)?;
                app.on_menu_event(move |app, ev| {
                    if ev.id().0.as_str() == "help.about" {
                        let _ = app.emit("menu:action", "about");
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::hash::hash_files,
            commands::hash::hash_text,
            commands::hash::cancel_job,
            commands::verify::verify_paste,
            commands::verify::verify_checksum_file,
            commands::compare::compare_folders,
            commands::dedup::find_duplicates,
            commands::trash::move_to_trash,
            commands::export::export_results,
            commands::settings::get_settings,
            commands::settings::set_settings,
            commands::settings::get_history,
            commands::settings::clear_history,
            commands::qa::qa_setup,
            commands::qa::qa_cleanup,
            commands::external::open_external,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ZHashCheck");
}
