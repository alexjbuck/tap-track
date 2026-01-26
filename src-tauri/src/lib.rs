pub mod commands;
pub mod db;
pub mod models;
pub mod tray;

use db::Database;
use std::path::PathBuf;
use tauri::Manager;

/// Get the database path for the application
fn get_db_path(app: &tauri::App) -> PathBuf {
    let app_dir = app
        .path()
        .app_data_dir()
        .expect("Failed to get app data directory");
    std::fs::create_dir_all(&app_dir).expect("Failed to create app data directory");
    app_dir.join("tap-track.db")
}

/// Command to notify tray that timer state changed (called from frontend)
#[tauri::command]
fn notify_tray_update(app: tauri::AppHandle) {
    tray::update_tray(&app);
}

/// Collapse the window to mini timer mode
#[tauri::command]
fn collapse_window(window: tauri::WebviewWindow) -> Result<(), String> {
    use tauri::LogicalSize;
    // Hide title bar
    window
        .set_decorations(false)
        .map_err(|e| e.to_string())?;
    window
        .set_min_size(Some(LogicalSize::new(220.0, 50.0)))
        .map_err(|e| e.to_string())?;
    window
        .set_size(LogicalSize::new(240.0, 50.0))
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Expand the window back to normal mode
#[tauri::command]
fn expand_window(window: tauri::WebviewWindow) -> Result<(), String> {
    use tauri::LogicalSize;
    // Show title bar
    window
        .set_decorations(true)
        .map_err(|e| e.to_string())?;
    window
        .set_min_size(Some(LogicalSize::new(250.0, 400.0)))
        .map_err(|e| e.to_string())?;
    window
        .set_size(LogicalSize::new(280.0, 500.0))
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let db_path = get_db_path(app);
            let db = Database::new(db_path).expect("Failed to initialize database");
            app.manage(db);

            // Set up the system tray
            tray::setup_tray(app).expect("Failed to set up system tray");

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // Hide window instead of closing
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::create_task,
            commands::list_tasks,
            commands::delete_task,
            commands::archive_task,
            commands::start_timer,
            commands::stop_timer,
            commands::get_active_timer,
            commands::update_entry_notes,
            commands::get_summary,
            commands::get_summary_range,
            commands::list_entries,
            commands::count_entries,
            commands::update_entry,
            commands::delete_entry,
            notify_tray_update,
            collapse_window,
            expand_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
