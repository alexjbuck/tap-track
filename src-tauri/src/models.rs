use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// A task/bucket that the user can track time against
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: i64,
    pub name: String,
    pub color: String,
    pub created_at: DateTime<Utc>,
    pub archived: bool,
}

/// An individual time entry for a task
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimeEntry {
    pub id: i64,
    pub task_id: i64,
    pub start_time: DateTime<Utc>,
    pub end_time: Option<DateTime<Utc>>,
    pub notes: Option<String>,
}

/// Summary of time spent on a task for a given period
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskSummary {
    pub task: Task,
    pub total_seconds: i64,
    pub entry_count: i64,
}

/// Active timer information combining task and entry
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveTimer {
    pub task: Task,
    pub entry: TimeEntry,
}

/// Time entry with associated task information (for entry listing/editing)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimeEntryWithTask {
    pub entry: TimeEntry,
    pub task_name: String,
    pub task_color: String,
}

/// Period for summary queries
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SummaryPeriod {
    Day,
    Week,
    Month,
}
