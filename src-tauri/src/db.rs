use chrono::{DateTime, Datelike, Local, TimeDelta, TimeZone, Utc};
use rusqlite::{Connection, params};
use std::path::PathBuf;
use std::sync::Mutex;

use crate::models::{ActiveTimer, SummaryPeriod, Task, TaskSummary, TimeEntry, TimeEntryWithTask};

/// Database connection wrapper
pub struct Database {
    conn: Mutex<Connection>,
}

impl std::fmt::Debug for Database {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Database").finish_non_exhaustive()
    }
}

impl Database {
    /// Create a new database connection at the given path
    pub fn new(path: PathBuf) -> Result<Self, rusqlite::Error> {
        let conn = Connection::open(path)?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.run_migrations()?;
        Ok(db)
    }

    /// Run database migrations
    fn run_migrations(&self) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT '#3b82f6',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                archived INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS time_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id INTEGER NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT,
                notes TEXT,
                FOREIGN KEY (task_id) REFERENCES tasks(id)
            );

            CREATE INDEX IF NOT EXISTS idx_time_entries_task_id ON time_entries(task_id);
            CREATE INDEX IF NOT EXISTS idx_time_entries_start_time ON time_entries(start_time);
            "#,
        )?;
        Ok(())
    }

    /// Create a new task
    pub fn create_task(&self, name: &str, color: &str) -> Result<Task, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO tasks (name, color) VALUES (?1, ?2)",
            params![name, color],
        )?;
        let id = conn.last_insert_rowid();

        let task = conn.query_row(
            "SELECT id, name, color, created_at, archived FROM tasks WHERE id = ?1",
            params![id],
            Self::row_to_task,
        )?;
        Ok(task)
    }

    /// List all non-archived tasks
    pub fn list_tasks(&self) -> Result<Vec<Task>, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, color, created_at, archived FROM tasks WHERE archived = 0 ORDER BY name",
        )?;
        let tasks = stmt
            .query_map([], Self::row_to_task)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(tasks)
    }

    /// Delete a task and its time entries
    pub fn delete_task(&self, id: i64) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM time_entries WHERE task_id = ?1", params![id])?;
        conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
        Ok(())
    }

    /// Archive a task (soft delete)
    pub fn archive_task(&self, id: i64) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE tasks SET archived = 1 WHERE id = ?1",
            params![id],
        )?;
        Ok(())
    }

    /// Start a timer for a task (stops any running timer first)
    pub fn start_timer(&self, task_id: i64) -> Result<TimeEntry, rusqlite::Error> {
        // Stop any running timer first
        self.stop_timer()?;

        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO time_entries (task_id, start_time) VALUES (?1, ?2)",
            params![task_id, now],
        )?;
        let id = conn.last_insert_rowid();

        let entry = conn.query_row(
            "SELECT id, task_id, start_time, end_time, notes FROM time_entries WHERE id = ?1",
            params![id],
            Self::row_to_time_entry,
        )?;
        Ok(entry)
    }

    /// Stop the currently running timer
    pub fn stop_timer(&self) -> Result<Option<TimeEntry>, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();

        // Find running entry
        let running = conn
            .query_row(
                "SELECT id, task_id, start_time, end_time, notes FROM time_entries WHERE end_time IS NULL",
                [],
                Self::row_to_time_entry,
            )
            .ok();

        if let Some(entry) = &running {
            conn.execute(
                "UPDATE time_entries SET end_time = ?1 WHERE id = ?2",
                params![now, entry.id],
            )?;

            // Return updated entry
            let updated = conn.query_row(
                "SELECT id, task_id, start_time, end_time, notes FROM time_entries WHERE id = ?1",
                params![entry.id],
                Self::row_to_time_entry,
            )?;
            return Ok(Some(updated));
        }

        Ok(None)
    }

    /// Get the currently active timer
    pub fn get_active_timer(&self) -> Result<Option<ActiveTimer>, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();

        let result = conn.query_row(
            r#"
            SELECT
                t.id, t.name, t.color, t.created_at, t.archived,
                e.id, e.task_id, e.start_time, e.end_time, e.notes
            FROM time_entries e
            JOIN tasks t ON e.task_id = t.id
            WHERE e.end_time IS NULL
            "#,
            [],
            |row| {
                let task = Task {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    created_at: Self::parse_datetime(row.get::<_, String>(3)?),
                    archived: row.get::<_, i32>(4)? != 0,
                };
                let entry = TimeEntry {
                    id: row.get(5)?,
                    task_id: row.get(6)?,
                    start_time: Self::parse_datetime(row.get::<_, String>(7)?),
                    end_time: row.get::<_, Option<String>>(8)?.map(Self::parse_datetime),
                    notes: row.get(9)?,
                };
                Ok(ActiveTimer { task, entry })
            },
        );

        match result {
            Ok(active) => Ok(Some(active)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// Update notes for a time entry
    pub fn update_entry_notes(
        &self,
        entry_id: i64,
        notes: Option<&str>,
    ) -> Result<TimeEntry, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE time_entries SET notes = ?1 WHERE id = ?2",
            params![notes, entry_id],
        )?;

        conn.query_row(
            "SELECT id, task_id, start_time, end_time, notes FROM time_entries WHERE id = ?1",
            params![entry_id],
            Self::row_to_time_entry,
        )
    }

    /// List all time entries with task information, ordered by start time descending
    pub fn list_all_entries(
        &self,
        limit: Option<i64>,
        offset: Option<i64>,
    ) -> Result<Vec<TimeEntryWithTask>, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        let limit = limit.unwrap_or(100);
        let offset = offset.unwrap_or(0);

        let mut stmt = conn.prepare(
            r#"
            SELECT
                e.id, e.task_id, e.start_time, e.end_time, e.notes,
                t.name, t.color
            FROM time_entries e
            JOIN tasks t ON e.task_id = t.id
            ORDER BY e.start_time DESC
            LIMIT ?1 OFFSET ?2
            "#,
        )?;

        let entries = stmt
            .query_map(params![limit, offset], |row| {
                let entry = TimeEntry {
                    id: row.get(0)?,
                    task_id: row.get(1)?,
                    start_time: Self::parse_datetime(row.get::<_, String>(2)?),
                    end_time: row.get::<_, Option<String>>(3)?.map(Self::parse_datetime),
                    notes: row.get(4)?,
                };
                Ok(TimeEntryWithTask {
                    entry,
                    task_name: row.get(5)?,
                    task_color: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(entries)
    }

    /// Update a time entry's fields
    pub fn update_time_entry(
        &self,
        entry_id: i64,
        task_id: Option<i64>,
        start_time: Option<DateTime<Utc>>,
        end_time: Option<Option<DateTime<Utc>>>,
        notes: Option<Option<String>>,
    ) -> Result<TimeEntry, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();

        // Update each field if provided
        if let Some(tid) = task_id {
            conn.execute(
                "UPDATE time_entries SET task_id = ?1 WHERE id = ?2",
                params![tid, entry_id],
            )?;
        }

        if let Some(start) = start_time {
            conn.execute(
                "UPDATE time_entries SET start_time = ?1 WHERE id = ?2",
                params![start.to_rfc3339(), entry_id],
            )?;
        }

        if let Some(end) = end_time {
            let end_str = end.map(|e| e.to_rfc3339());
            conn.execute(
                "UPDATE time_entries SET end_time = ?1 WHERE id = ?2",
                params![end_str, entry_id],
            )?;
        }

        if let Some(n) = notes {
            conn.execute(
                "UPDATE time_entries SET notes = ?1 WHERE id = ?2",
                params![n, entry_id],
            )?;
        }

        conn.query_row(
            "SELECT id, task_id, start_time, end_time, notes FROM time_entries WHERE id = ?1",
            params![entry_id],
            Self::row_to_time_entry,
        )
    }

    /// Delete a time entry
    pub fn delete_time_entry(&self, entry_id: i64) -> Result<(), rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM time_entries WHERE id = ?1", params![entry_id])?;
        Ok(())
    }

    /// Get total count of time entries (for pagination)
    pub fn count_time_entries(&self) -> Result<i64, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        conn.query_row("SELECT COUNT(*) FROM time_entries", [], |row| row.get(0))
    }

    /// Get summary for a predefined period
    pub fn get_summary(&self, period: SummaryPeriod) -> Result<Vec<TaskSummary>, rusqlite::Error> {
        let local_now = Local::now();
        let (start, end) = match period {
            SummaryPeriod::Day => {
                let start = local_now
                    .date_naive()
                    .and_hms_opt(0, 0, 0)
                    .unwrap();
                let end = local_now
                    .date_naive()
                    .and_hms_opt(23, 59, 59)
                    .unwrap();
                (
                    Local.from_local_datetime(&start).unwrap().with_timezone(&Utc),
                    Local.from_local_datetime(&end).unwrap().with_timezone(&Utc),
                )
            }
            SummaryPeriod::Week => {
                let days_since_monday = local_now.weekday().num_days_from_monday();
                let monday = local_now - TimeDelta::days(days_since_monday as i64);
                let start = monday
                    .date_naive()
                    .and_hms_opt(0, 0, 0)
                    .unwrap();
                let sunday = monday + TimeDelta::days(6);
                let end = sunday
                    .date_naive()
                    .and_hms_opt(23, 59, 59)
                    .unwrap();
                (
                    Local.from_local_datetime(&start).unwrap().with_timezone(&Utc),
                    Local.from_local_datetime(&end).unwrap().with_timezone(&Utc),
                )
            }
            SummaryPeriod::Month => {
                let start = local_now
                    .date_naive()
                    .with_day(1)
                    .unwrap()
                    .and_hms_opt(0, 0, 0)
                    .unwrap();
                let next_month = if local_now.month() == 12 {
                    Local
                        .with_ymd_and_hms(local_now.year() + 1, 1, 1, 0, 0, 0)
                        .unwrap()
                } else {
                    Local
                        .with_ymd_and_hms(local_now.year(), local_now.month() + 1, 1, 0, 0, 0)
                        .unwrap()
                };
                let end = (next_month - TimeDelta::seconds(1)).naive_local();
                (
                    Local.from_local_datetime(&start).unwrap().with_timezone(&Utc),
                    Local.from_local_datetime(&end).unwrap().with_timezone(&Utc),
                )
            }
        };

        self.get_summary_range(start, end)
    }

    /// Get summary for a custom date range
    pub fn get_summary_range(
        &self,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
    ) -> Result<Vec<TaskSummary>, rusqlite::Error> {
        let conn = self.conn.lock().unwrap();
        let start_str = start.to_rfc3339();
        let end_str = end.to_rfc3339();

        let mut stmt = conn.prepare(
            r#"
            SELECT
                t.id, t.name, t.color, t.created_at, t.archived,
                COALESCE(SUM(
                    CAST((julianday(COALESCE(e.end_time, datetime('now'))) - julianday(e.start_time)) * 86400 AS INTEGER)
                ), 0) as total_seconds,
                COUNT(e.id) as entry_count
            FROM tasks t
            LEFT JOIN time_entries e ON t.id = e.task_id
                AND e.start_time >= ?1
                AND e.start_time <= ?2
            WHERE t.archived = 0
            GROUP BY t.id
            HAVING total_seconds > 0
            ORDER BY total_seconds DESC
            "#,
        )?;

        let summaries = stmt
            .query_map(params![start_str, end_str], |row| {
                let task = Task {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    color: row.get(2)?,
                    created_at: Self::parse_datetime(row.get::<_, String>(3)?),
                    archived: row.get::<_, i32>(4)? != 0,
                };
                Ok(TaskSummary {
                    task,
                    total_seconds: row.get(5)?,
                    entry_count: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(summaries)
    }

    /// Parse a datetime string from the database
    fn parse_datetime(s: String) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(&s)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| {
                // Try parsing as SQLite datetime format
                chrono::NaiveDateTime::parse_from_str(&s, "%Y-%m-%d %H:%M:%S")
                    .map(|ndt| Utc.from_utc_datetime(&ndt))
                    .unwrap_or_else(|_| Utc::now())
            })
    }

    /// Convert a database row to a Task
    fn row_to_task(row: &rusqlite::Row) -> Result<Task, rusqlite::Error> {
        Ok(Task {
            id: row.get(0)?,
            name: row.get(1)?,
            color: row.get(2)?,
            created_at: Self::parse_datetime(row.get::<_, String>(3)?),
            archived: row.get::<_, i32>(4)? != 0,
        })
    }

    /// Convert a database row to a TimeEntry
    fn row_to_time_entry(row: &rusqlite::Row) -> Result<TimeEntry, rusqlite::Error> {
        Ok(TimeEntry {
            id: row.get(0)?,
            task_id: row.get(1)?,
            start_time: Self::parse_datetime(row.get::<_, String>(2)?),
            end_time: row.get::<_, Option<String>>(3)?.map(Self::parse_datetime),
            notes: row.get(4)?,
        })
    }
}
