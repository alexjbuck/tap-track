use chrono::{DateTime, Utc};
use tauri::State;

use crate::db::Database;
use crate::models::{ActiveTimer, SummaryPeriod, Task, TaskSummary, TimeEntry, TimeEntryWithTask};

/// Error type for command results
#[derive(Debug, thiserror::Error)]
pub enum CommandError {
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Invalid input: {0}")]
    InvalidInput(String),
}

impl serde::Serialize for CommandError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

type Result<T> = std::result::Result<T, CommandError>;

/// Create a new task
#[tauri::command]
pub fn create_task(db: State<Database>, name: String, color: String) -> Result<Task> {
    if name.trim().is_empty() {
        return Err(CommandError::InvalidInput("Task name cannot be empty".into()));
    }
    Ok(db.create_task(&name, &color)?)
}

/// List all non-archived tasks
#[tauri::command]
pub fn list_tasks(db: State<Database>) -> Result<Vec<Task>> {
    Ok(db.list_tasks()?)
}

/// Delete a task and its time entries
#[tauri::command]
pub fn delete_task(db: State<Database>, id: i64) -> Result<()> {
    Ok(db.delete_task(id)?)
}

/// Archive a task (soft delete)
#[tauri::command]
pub fn archive_task(db: State<Database>, id: i64) -> Result<()> {
    Ok(db.archive_task(id)?)
}

/// Start a timer for a task (stops any running timer first)
#[tauri::command]
pub fn start_timer(db: State<Database>, task_id: i64) -> Result<TimeEntry> {
    Ok(db.start_timer(task_id)?)
}

/// Stop the currently running timer
#[tauri::command]
pub fn stop_timer(db: State<Database>) -> Result<Option<TimeEntry>> {
    Ok(db.stop_timer()?)
}

/// Get the currently active timer
#[tauri::command]
pub fn get_active_timer(db: State<Database>) -> Result<Option<ActiveTimer>> {
    Ok(db.get_active_timer()?)
}

/// Update notes for a time entry
#[tauri::command]
pub fn update_entry_notes(
    db: State<Database>,
    entry_id: i64,
    notes: Option<String>,
) -> Result<TimeEntry> {
    Ok(db.update_entry_notes(entry_id, notes.as_deref())?)
}

/// Get summary for a predefined period (day, week, month)
#[tauri::command]
pub fn get_summary(db: State<Database>, period: SummaryPeriod) -> Result<Vec<TaskSummary>> {
    Ok(db.get_summary(period)?)
}

/// Get summary for a custom date range
#[tauri::command]
pub fn get_summary_range(
    db: State<Database>,
    start: DateTime<Utc>,
    end: DateTime<Utc>,
) -> Result<Vec<TaskSummary>> {
    Ok(db.get_summary_range(start, end)?)
}

/// List all time entries with task info (paginated)
#[tauri::command]
pub fn list_entries(
    db: State<Database>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<TimeEntryWithTask>> {
    Ok(db.list_all_entries(limit, offset)?)
}

/// Get total count of time entries
#[tauri::command]
pub fn count_entries(db: State<Database>) -> Result<i64> {
    Ok(db.count_time_entries()?)
}

/// Update a time entry's fields (task, times, notes)
#[tauri::command]
pub fn update_entry(
    db: State<Database>,
    entry_id: i64,
    task_id: Option<i64>,
    start_time: Option<DateTime<Utc>>,
    end_time: Option<Option<DateTime<Utc>>>,
    notes: Option<Option<String>>,
) -> Result<TimeEntry> {
    Ok(db.update_time_entry(entry_id, task_id, start_time, end_time, notes)?)
}

/// Delete a time entry
#[tauri::command]
pub fn delete_entry(db: State<Database>, entry_id: i64) -> Result<()> {
    Ok(db.delete_time_entry(entry_id)?)
}
