//! System tray functionality for Tap Track

use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconEvent},
    AppHandle, Emitter, Manager, Wry,
};

use crate::db::Database;

/// Menu item IDs
const MENU_SHOW_WINDOW: &str = "show_window";
const MENU_EDIT_ENTRIES: &str = "edit_entries";
const MENU_STOP_TIMER: &str = "stop_timer";
const MENU_ALWAYS_ON_TOP: &str = "always_on_top";
const MENU_QUIT: &str = "quit";
const MENU_TASK_PREFIX: &str = "task_";

/// Build and set up the system tray
pub fn setup_tray(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let tray = app.tray_by_id("main-tray").expect("tray not found");

    // Build initial menu
    let menu = build_tray_menu(app.handle())?;
    tray.set_menu(Some(menu))?;
    tray.set_tooltip(Some("Tap Track - No active timer"))?;

    // Handle menu events
    tray.on_menu_event(handle_menu_event);

    // Handle tray icon click (show window on left click)
    tray.on_tray_icon_event(|tray, event| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = event
        {
            show_main_window(tray.app_handle());
        }
    });

    Ok(())
}

/// Build the tray menu with current tasks and timer state
fn build_tray_menu(
    app: &AppHandle,
) -> Result<tauri::menu::Menu<Wry>, Box<dyn std::error::Error>> {
    let db = app.state::<Database>();

    // Get current tasks and active timer
    let tasks = db.list_tasks().unwrap_or_default();
    let active_timer = db.get_active_timer().ok().flatten();

    // Status item showing current timer
    let status_text = match &active_timer {
        Some(timer) => format!("⏱ {}", timer.task.name),
        None => "No active timer".to_string(),
    };
    let status_item = MenuItemBuilder::with_id("status", &status_text)
        .enabled(false)
        .build(app)?;

    // Build tasks submenu
    let mut tasks_submenu = SubmenuBuilder::new(app, "Start Task");
    for task in &tasks {
        let menu_id = format!("{}{}", MENU_TASK_PREFIX, task.id);
        let is_active = active_timer
            .as_ref()
            .map(|t| t.task.id == task.id)
            .unwrap_or(false);
        let label = if is_active {
            format!("● {}", task.name)
        } else {
            task.name.clone()
        };
        let task_item = MenuItemBuilder::with_id(&menu_id, &label).build(app)?;
        tasks_submenu = tasks_submenu.item(&task_item);
    }
    let tasks_submenu = tasks_submenu.build()?;

    // Stop timer item (only enabled if timer is running)
    let stop_item = MenuItemBuilder::with_id(MENU_STOP_TIMER, "Stop Timer")
        .enabled(active_timer.is_some())
        .build(app)?;

    // Show window item
    let show_item = MenuItemBuilder::with_id(MENU_SHOW_WINDOW, "Show Window").build(app)?;

    // Edit entries item
    let edit_entries_item =
        MenuItemBuilder::with_id(MENU_EDIT_ENTRIES, "Edit Entries...").build(app)?;

    // Always on top toggle
    let is_always_on_top = app
        .get_webview_window("main")
        .map(|w| w.is_always_on_top().unwrap_or(true))
        .unwrap_or(true);
    let always_on_top_item = CheckMenuItemBuilder::with_id(MENU_ALWAYS_ON_TOP, "Always On Top")
        .checked(is_always_on_top)
        .build(app)?;

    // Quit item
    let quit_item = MenuItemBuilder::with_id(MENU_QUIT, "Quit Tap Track").build(app)?;

    // Build the full menu
    let menu = MenuBuilder::new(app)
        .item(&status_item)
        .separator()
        .item(&tasks_submenu)
        .item(&stop_item)
        .separator()
        .item(&show_item)
        .item(&edit_entries_item)
        .item(&always_on_top_item)
        .separator()
        .item(&quit_item)
        .build()?;

    Ok(menu)
}

/// Handle menu item clicks
fn handle_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    let menu_id = event.id().as_ref();

    match menu_id {
        MENU_SHOW_WINDOW => {
            show_main_window(app);
        }
        MENU_EDIT_ENTRIES => {
            open_entry_editor(app);
        }
        MENU_STOP_TIMER => {
            stop_timer_from_tray(app);
        }
        MENU_ALWAYS_ON_TOP => {
            toggle_always_on_top(app);
        }
        MENU_QUIT => {
            app.exit(0);
        }
        id if id.starts_with(MENU_TASK_PREFIX) => {
            if let Some(task_id_str) = id.strip_prefix(MENU_TASK_PREFIX) {
                if let Ok(task_id) = task_id_str.parse::<i64>() {
                    start_timer_from_tray(app, task_id);
                }
            }
        }
        _ => {}
    }
}

/// Show and focus the main window
fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Open the entry editor (show window and emit event)
fn open_entry_editor(app: &AppHandle) {
    show_main_window(app);
    let _ = app.emit("open-entry-editor", ());
}

/// Start a timer from the tray menu
fn start_timer_from_tray(app: &AppHandle, task_id: i64) {
    let db = app.state::<Database>();
    if db.start_timer(task_id).is_ok() {
        // Update tray menu and tooltip
        update_tray(app);
        // Notify frontend to refresh
        let _ = app.emit("tray-timer-changed", ());
    }
}

/// Stop the current timer from the tray menu
fn stop_timer_from_tray(app: &AppHandle) {
    let db = app.state::<Database>();
    if db.stop_timer().is_ok() {
        // Update tray menu and tooltip
        update_tray(app);
        // Notify frontend to refresh
        let _ = app.emit("tray-timer-changed", ());
    }
}

/// Toggle the always-on-top state
fn toggle_always_on_top(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        match window.is_always_on_top() {
            Ok(current) => {
                let new_state = !current;
                if let Err(e) = window.set_always_on_top(new_state) {
                    eprintln!("Failed to set always on top to {}: {}", new_state, e);
                }
                // Update the menu to reflect new state
                update_tray(app);
            }
            Err(e) => {
                eprintln!("Failed to get always on top state: {}", e);
            }
        }
    } else {
        eprintln!("Could not find main window");
    }
}

/// Update the tray menu and tooltip
pub fn update_tray(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        // Rebuild menu
        if let Ok(menu) = build_tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }

        // Update tooltip
        let db = app.state::<Database>();
        let tooltip = match db.get_active_timer().ok().flatten() {
            Some(timer) => format!("Tap Track - {}", timer.task.name),
            None => "Tap Track - No active timer".to_string(),
        };
        let _ = tray.set_tooltip(Some(&tooltip));
    }
}

