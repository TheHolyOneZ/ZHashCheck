// SPDX-License-Identifier: GPL-3.0-or-later
use parking_lot::Mutex;

// The service may launch the application before the webview has attached its listener.
static PENDING: Mutex<Vec<Vec<String>>> = Mutex::new(Vec::new());

#[tauri::command]
pub fn take_compare_requests() -> Vec<Vec<String>> {
    std::mem::take(&mut *PENDING.lock())
}

#[cfg(target_os = "macos")]
pub mod macos {
    use super::PENDING;
    use std::ffi::{c_char, CStr};
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter, Manager};

    static APP: OnceLock<AppHandle> = OnceLock::new();

    extern "C" {
        fn install_compare_service(handler: extern "C" fn(*const c_char, *const c_char));
    }

    pub fn install(app: &AppHandle) {
        let _ = APP.set(app.clone());
        // The event loop has created NSApp, but has not started receiving events yet.
        unsafe { install_compare_service(receive) };
    }

    extern "C" fn receive(first: *const c_char, second: *const c_char) {
        let Some(app) = APP.get() else { return };
        let paths = [first, second]
            .into_iter()
            .filter(|path| !path.is_null())
            // NSString's UTF8String is valid only during the service callback.
            .map(|path| {
                unsafe { CStr::from_ptr(path) }
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        PENDING.lock().push(paths);
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            let _ = window.emit("finder:compare", ());
        }
    }
}
