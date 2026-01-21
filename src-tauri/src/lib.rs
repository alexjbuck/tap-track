pub mod commands;
pub mod db;
pub mod models;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let db_path = get_db_path(app);
            let db = Database::new(db_path).expect("Failed to initialize database");
            app.manage(db);
            Ok(())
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
