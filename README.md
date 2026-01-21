# Tap Track

A lightweight desktop time tracker built with Tauri. Click task buckets to track time, with automatic stop/start when switching tasks.

## Features

- **Task Management** - Create, edit, and delete tasks with custom colors
- **One-Click Tracking** - Click a task to start tracking, click another to switch
- **Notes** - Add notes to time entries
- **Summaries** - View daily, weekly, and monthly time breakdowns
- **Always on Top** - Stays visible while you work
- **Offline** - All data stored locally in SQLite

## Requirements

- Rust (via rustup)
- Node.js (via fnm)
- Tauri CLI: `cargo install tauri-cli`

## Usage

```bash
# Development mode with hot reload
make dev

# Build the app
make build

# Build and install to /Applications
make install

# Clean build artifacts
make clean
```

## Project Structure

```
tap-track/
├── src-tauri/          # Rust backend
│   ├── src/
│   │   ├── main.rs     # Entry point
│   │   ├── lib.rs      # Tauri setup
│   │   ├── db.rs       # SQLite database
│   │   ├── models.rs   # Data structures
│   │   └── commands.rs # Tauri commands
│   └── tauri.conf.json # Tauri config
├── src/                # Frontend
│   ├── index.html
│   ├── style.css
│   └── app.js
└── Makefile
```

## Data Storage

Database location: `~/Library/Application Support/com.taptrack.app/tap-track.db`
