// Tauri invoke function - will be set when API is ready
let invoke;
let listen;

// Color palette for tasks
const COLORS = [
    '#3b82f6', // Blue
    '#22c55e', // Green
    '#f59e0b', // Amber
    '#ef4444', // Red
    '#8b5cf6', // Purple
    '#ec4899', // Pink
    '#14b8a6', // Teal
    '#f97316', // Orange
];

// App state
let tasks = [];
let activeTimer = null;
let timerInterval = null;
let currentPeriod = 'day';
let editingTask = null;
let entryEditorOffset = 0;
let isCollapsed = false;
const ENTRIES_PER_PAGE = 20;

// DOM Elements
const elements = {
    activeTimerEl: document.getElementById('active-timer'),
    noTimerEl: document.getElementById('no-timer'),
    timerTaskName: document.getElementById('timer-task-name'),
    timerDisplay: document.getElementById('timer-display'),
    btnCollapse: document.getElementById('btn-collapse'),
    btnNotes: document.getElementById('btn-notes'),
    btnStop: document.getElementById('btn-stop'),
    taskList: document.getElementById('task-list'),
    btnAddTask: document.getElementById('btn-add-task'),
    tasksView: document.getElementById('tasks-view'),
    summaryView: document.getElementById('summary-view'),
    summaryContent: document.getElementById('summary-content'),
    tabs: document.querySelectorAll('.tab'),
    periodTabs: document.querySelectorAll('.period-tab'),
    taskModal: document.getElementById('task-modal'),
    taskModalTitle: document.getElementById('task-modal-title'),
    taskNameInput: document.getElementById('task-name-input'),
    colorOptions: document.getElementById('color-options'),
    btnCancelTask: document.getElementById('btn-cancel-task'),
    btnDeleteTask: document.getElementById('btn-delete-task'),
    btnSaveTask: document.getElementById('btn-save-task'),
    notesModal: document.getElementById('notes-modal'),
    notesInput: document.getElementById('notes-input'),
    btnCancelNotes: document.getElementById('btn-cancel-notes'),
    btnSaveNotes: document.getElementById('btn-save-notes'),
    entryEditorModal: document.getElementById('entry-editor-modal'),
    entryList: document.getElementById('entry-list'),
    btnCloseEntryEditor: document.getElementById('btn-close-entry-editor'),
    btnLoadMore: document.getElementById('btn-load-more'),
};

// Format seconds to HH:MM:SS
function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map(v => v.toString().padStart(2, '0')).join(':');
}

// Calculate elapsed seconds from start time
function getElapsedSeconds(startTime) {
    const start = new Date(startTime);
    const now = new Date();
    return Math.floor((now - start) / 1000);
}

// Update timer display
function updateTimerDisplay() {
    if (!activeTimer) return;
    const elapsed = getElapsedSeconds(activeTimer.entry.start_time);
    elements.timerDisplay.textContent = formatTime(elapsed);
}

// Load tasks from backend
async function loadTasks() {
    try {
        tasks = await invoke('list_tasks');
        renderTaskList();
        await notifyTray();
    } catch (err) {
        console.error('Failed to load tasks:', err);
    }
}

// Load active timer from backend
async function loadActiveTimer() {
    try {
        activeTimer = await invoke('get_active_timer');
        renderActiveTimer();
    } catch (err) {
        console.error('Failed to load active timer:', err);
    }
}

// Create SVG element for edit button
function createEditIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    const circles = [
        { cx: 12, cy: 12 },
        { cx: 19, cy: 12 },
        { cx: 5, cy: 12 }
    ];

    circles.forEach(({ cx, cy }) => {
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', '1');
        svg.appendChild(circle);
    });

    return svg;
}

// Render the task list
function renderTaskList() {
    elements.taskList.replaceChildren();

    for (const task of tasks) {
        const isActive = activeTimer?.task.id === task.id;
        const div = document.createElement('div');
        div.className = `task-item${isActive ? ' active' : ''}`;
        div.style.borderLeftColor = task.color;

        const colorDot = document.createElement('div');
        colorDot.className = 'task-color';
        colorDot.style.background = task.color;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'task-name';
        nameSpan.textContent = task.name;

        const editBtn = document.createElement('button');
        editBtn.className = 'task-edit-btn';
        editBtn.title = 'Edit task';
        editBtn.appendChild(createEditIcon());

        div.appendChild(colorDot);
        div.appendChild(nameSpan);
        div.appendChild(editBtn);

        // Click to start timer
        div.addEventListener('click', (e) => {
            if (e.target.closest('.task-edit-btn')) return;
            startTimer(task.id);
        });

        // Edit button
        editBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openEditTaskModal(task);
        });

        elements.taskList.appendChild(div);
    }
}

// Render active timer section
function renderActiveTimer() {
    if (activeTimer) {
        elements.activeTimerEl.classList.remove('hidden');
        elements.noTimerEl.classList.add('hidden');
        elements.timerTaskName.textContent = activeTimer.task.name;
        elements.timerTaskName.style.color = activeTimer.task.color;
        updateTimerDisplay();

        // Update collapsed mode background color
        if (isCollapsed) {
            document.getElementById('timer-header').style.background = activeTimer.task.color;
        }

        // Start interval if not running
        if (!timerInterval) {
            timerInterval = setInterval(updateTimerDisplay, 1000);
        }
    } else {
        elements.activeTimerEl.classList.add('hidden');
        elements.noTimerEl.classList.remove('hidden');

        // Reset background in collapsed mode
        if (isCollapsed) {
            document.getElementById('timer-header').style.background = '';
        }

        // Stop interval
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }

        // Expand if collapsed and no timer
        if (isCollapsed) {
            toggleCollapse();
        }
    }

    // Update task list to show active state
    renderTaskList();
}

// Notify tray that state changed
async function notifyTray() {
    try {
        await invoke('notify_tray_update');
    } catch (err) {
        console.error('Failed to notify tray:', err);
    }
}

// Toggle collapsed mode
async function toggleCollapse() {
    if (!activeTimer && !isCollapsed) {
        // Can't collapse without an active timer
        return;
    }

    isCollapsed = !isCollapsed;

    if (isCollapsed) {
        document.body.classList.add('collapsed');
        // Set background to task color
        if (activeTimer) {
            document.getElementById('timer-header').style.background = activeTimer.task.color;
        }
        try {
            await invoke('collapse_window');
        } catch (err) {
            console.error('Failed to collapse window:', err);
        }
    } else {
        document.body.classList.remove('collapsed');
        // Reset background
        document.getElementById('timer-header').style.background = '';
        try {
            await invoke('expand_window');
        } catch (err) {
            console.error('Failed to expand window:', err);
        }
    }
}

// Handle dragging in collapsed mode
async function startDrag(e) {
    if (!isCollapsed) return;
    // Don't drag if clicking on buttons
    if (e.target.closest('button')) return;

    try {
        await window.__TAURI__.webviewWindow.getCurrentWebviewWindow().startDragging();
    } catch (err) {
        console.error('Failed to start drag:', err);
    }
}

// Start timer for a task
async function startTimer(taskId) {
    try {
        await invoke('start_timer', { taskId });
        await loadActiveTimer();
        await notifyTray();
    } catch (err) {
        console.error('Failed to start timer:', err);
    }
}

// Stop the active timer
async function stopTimer() {
    try {
        await invoke('stop_timer');
        activeTimer = null;
        renderActiveTimer();
        await notifyTray();
    } catch (err) {
        console.error('Failed to stop timer:', err);
    }
}

// Open notes modal
async function openNotesModal() {
    if (!activeTimer) return;
    // Expand if collapsed
    if (isCollapsed) {
        await toggleCollapse();
    }
    elements.notesInput.value = activeTimer.entry.notes || '';
    elements.notesModal.classList.remove('hidden');
    elements.notesInput.focus();
}

// Close notes modal
function closeNotesModal() {
    elements.notesModal.classList.add('hidden');
}

// Save notes
async function saveNotes() {
    if (!activeTimer) return;
    try {
        const notes = elements.notesInput.value.trim() || null;
        await invoke('update_entry_notes', {
            entryId: activeTimer.entry.id,
            notes
        });
        activeTimer.entry.notes = notes;
        closeNotesModal();
    } catch (err) {
        console.error('Failed to save notes:', err);
    }
}

// Render color options
function renderColorOptions(selectedColor = COLORS[0]) {
    elements.colorOptions.replaceChildren();
    for (const color of COLORS) {
        const div = document.createElement('div');
        div.className = `color-option${color === selectedColor ? ' selected' : ''}`;
        div.style.background = color;
        div.addEventListener('click', () => {
            document.querySelectorAll('.color-option').forEach(el => el.classList.remove('selected'));
            div.classList.add('selected');
        });
        elements.colorOptions.appendChild(div);
    }
}

// Get selected color
function getSelectedColor() {
    const selected = document.querySelector('.color-option.selected');
    return selected ? selected.style.background : COLORS[0];
}

// Open add task modal
function openAddTaskModal() {
    editingTask = null;
    elements.taskModalTitle.textContent = 'Add Task';
    elements.taskNameInput.value = '';
    renderColorOptions();
    elements.btnDeleteTask.classList.add('hidden');
    elements.taskModal.classList.remove('hidden');
    elements.taskNameInput.focus();
}

// Open edit task modal
function openEditTaskModal(task) {
    editingTask = task;
    elements.taskModalTitle.textContent = 'Edit Task';
    elements.taskNameInput.value = task.name;
    renderColorOptions(task.color);
    elements.btnDeleteTask.classList.remove('hidden');
    elements.taskModal.classList.remove('hidden');
    elements.taskNameInput.focus();
}

// Close task modal
function closeTaskModal() {
    elements.taskModal.classList.add('hidden');
    editingTask = null;
}

// Save task
async function saveTask() {
    const name = elements.taskNameInput.value.trim();
    if (!name) return;

    const color = getSelectedColor();

    try {
        if (editingTask) {
            // Delete and recreate (simple approach - could add update command)
            await invoke('delete_task', { id: editingTask.id });
            await invoke('create_task', { name, color });
        } else {
            await invoke('create_task', { name, color });
        }
        await loadTasks();
        closeTaskModal();
    } catch (err) {
        console.error('Failed to save task:', err);
    }
}

// Delete task
async function deleteTask() {
    if (!editingTask) return;

    try {
        await invoke('delete_task', { id: editingTask.id });
        await loadTasks();
        await loadActiveTimer(); // In case we deleted the active task
        closeTaskModal();
    } catch (err) {
        console.error('Failed to delete task:', err);
    }
}

// Load summary
async function loadSummary() {
    try {
        console.log('Loading summary for period:', currentPeriod);
        const summary = await invoke('get_summary', { period: currentPeriod });
        console.log('Summary result:', summary);
        renderSummary(summary);
    } catch (err) {
        console.error('Failed to load summary:', err);
    }
}

// Create a summary item element
function createSummaryItem(item, maxSeconds) {
    const percentage = maxSeconds > 0 ? (item.total_seconds / maxSeconds) * 100 : 0;

    const container = document.createElement('div');
    container.className = 'summary-item';
    container.style.borderLeftColor = item.task.color;

    const taskName = document.createElement('div');
    taskName.className = 'summary-task-name';
    taskName.textContent = item.task.name;

    const time = document.createElement('div');
    time.className = 'summary-time';
    time.textContent = formatTime(item.total_seconds);

    const barContainer = document.createElement('div');
    barContainer.className = 'summary-bar-container';

    const bar = document.createElement('div');
    bar.className = 'summary-bar';
    bar.style.width = `${percentage}%`;
    bar.style.background = item.task.color;
    barContainer.appendChild(bar);

    const entries = document.createElement('div');
    entries.className = 'summary-entries';
    entries.textContent = `${item.entry_count} ${item.entry_count === 1 ? 'entry' : 'entries'}`;

    container.appendChild(taskName);
    container.appendChild(time);
    container.appendChild(barContainer);
    container.appendChild(entries);

    return container;
}

// Render summary
function renderSummary(summary) {
    elements.summaryContent.replaceChildren();

    if (summary.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'summary-empty';
        const p = document.createElement('p');
        p.textContent = 'No time tracked for this period';
        empty.appendChild(p);
        elements.summaryContent.appendChild(empty);
        return;
    }

    const maxSeconds = Math.max(...summary.map(s => s.total_seconds));
    const totalSeconds = summary.reduce((acc, s) => acc + s.total_seconds, 0);

    for (const item of summary) {
        elements.summaryContent.appendChild(createSummaryItem(item, maxSeconds));
    }

    // Add total
    const totalContainer = document.createElement('div');
    totalContainer.className = 'summary-total';

    const totalLabel = document.createElement('div');
    totalLabel.className = 'summary-total-label';
    totalLabel.textContent = 'Total';

    const totalTime = document.createElement('div');
    totalTime.className = 'summary-total-time';
    totalTime.textContent = formatTime(totalSeconds);

    totalContainer.appendChild(totalLabel);
    totalContainer.appendChild(totalTime);
    elements.summaryContent.appendChild(totalContainer);
}

// Switch view
function switchView(view) {
    elements.tabs.forEach(tab => {
        tab.classList.toggle('active', tab.dataset.tab === view);
    });

    elements.tasksView.classList.toggle('hidden', view !== 'tasks');
    elements.summaryView.classList.toggle('hidden', view !== 'summary');

    if (view === 'summary') {
        loadSummary();
    }
}

// Switch period
function switchPeriod(period) {
    currentPeriod = period;
    elements.periodTabs.forEach(tab => {
        tab.classList.toggle('active', tab.dataset.period === period);
    });
    loadSummary();
}

// ==================== Entry Editor ====================

// Open entry editor modal
async function openEntryEditor() {
    // Expand if collapsed
    if (isCollapsed) {
        await toggleCollapse();
    }
    entryEditorOffset = 0;
    elements.entryList.replaceChildren();
    elements.entryEditorModal.classList.remove('hidden');
    await loadMoreEntries();
}

// Close entry editor modal
function closeEntryEditor() {
    elements.entryEditorModal.classList.add('hidden');
}

// Load entries with pagination
async function loadMoreEntries() {
    try {
        const entries = await invoke('list_entries', {
            limit: ENTRIES_PER_PAGE,
            offset: entryEditorOffset
        });

        if (entries.length === 0 && entryEditorOffset === 0) {
            const empty = document.createElement('div');
            empty.className = 'entry-empty';
            empty.textContent = 'No time entries yet';
            elements.entryList.appendChild(empty);
            elements.btnLoadMore.classList.add('hidden');
            return;
        }

        for (const entryData of entries) {
            elements.entryList.appendChild(createEntryItem(entryData));
        }

        entryEditorOffset += entries.length;

        // Hide load more button if we got fewer entries than requested
        if (entries.length < ENTRIES_PER_PAGE) {
            elements.btnLoadMore.classList.add('hidden');
        } else {
            elements.btnLoadMore.classList.remove('hidden');
        }
    } catch (err) {
        console.error('Failed to load entries:', err);
    }
}

// Format datetime for input[type="datetime-local"]
function formatDateTimeLocal(isoString) {
    const date = new Date(isoString);
    // Format as YYYY-MM-DDTHH:MM in local time
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
}

// Parse datetime-local input to ISO string (UTC)
function parseDateTimeLocal(value) {
    if (!value) return null;
    const date = new Date(value);
    return date.toISOString();
}

// Calculate duration string
function calculateDuration(startTime, endTime) {
    const start = new Date(startTime);
    const end = endTime ? new Date(endTime) : new Date();
    const seconds = Math.floor((end - start) / 1000);
    return formatTime(seconds);
}

// Create an entry item element
function createEntryItem(entryData) {
    const { entry, task_name, task_color } = entryData;
    const isRunning = entry.end_time === null;

    const container = document.createElement('div');
    container.className = `entry-item${isRunning ? ' entry-running' : ''}`;
    container.style.borderLeftColor = task_color;
    container.dataset.entryId = entry.id;
    container.dataset.taskId = entry.task_id;

    // Task selector row
    const taskRow = document.createElement('div');
    taskRow.className = 'entry-time-row';
    const taskLabel = document.createElement('label');
    taskLabel.textContent = 'Task:';
    const taskSelect = document.createElement('select');
    taskSelect.className = 'entry-select';
    taskSelect.dataset.field = 'task';

    // Populate with current tasks
    for (const task of tasks) {
        const option = document.createElement('option');
        option.value = task.id;
        option.textContent = task.name;
        option.selected = task.id === entry.task_id;
        taskSelect.appendChild(option);
    }

    // Update border color when task changes
    taskSelect.addEventListener('change', () => {
        const selectedTask = tasks.find(t => t.id === parseInt(taskSelect.value));
        if (selectedTask) {
            container.style.borderLeftColor = selectedTask.color;
        }
    });

    taskRow.appendChild(taskLabel);
    taskRow.appendChild(taskSelect);

    if (isRunning) {
        const badge = document.createElement('span');
        badge.className = 'entry-running-badge';
        badge.textContent = 'Running';
        taskRow.appendChild(badge);
    }

    // Time inputs
    const timesDiv = document.createElement('div');
    timesDiv.className = 'entry-times';

    // Start time row
    const startRow = document.createElement('div');
    startRow.className = 'entry-time-row';
    const startLabel = document.createElement('label');
    startLabel.textContent = 'Start:';
    const startInput = document.createElement('input');
    startInput.type = 'datetime-local';
    startInput.value = formatDateTimeLocal(entry.start_time);
    startInput.dataset.field = 'start';
    startRow.appendChild(startLabel);
    startRow.appendChild(startInput);

    // End time row
    const endRow = document.createElement('div');
    endRow.className = 'entry-time-row';
    const endLabel = document.createElement('label');
    endLabel.textContent = 'End:';
    const endInput = document.createElement('input');
    endInput.type = 'datetime-local';
    endInput.value = entry.end_time ? formatDateTimeLocal(entry.end_time) : '';
    endInput.dataset.field = 'end';
    endInput.placeholder = isRunning ? 'Still running...' : '';
    endRow.appendChild(endLabel);
    endRow.appendChild(endInput);

    timesDiv.appendChild(taskRow);
    timesDiv.appendChild(startRow);
    timesDiv.appendChild(endRow);

    // Duration display
    const durationDiv = document.createElement('div');
    durationDiv.className = 'entry-duration';
    durationDiv.textContent = `Duration: ${calculateDuration(entry.start_time, entry.end_time)}`;

    // Notes textarea
    const notesRow = document.createElement('div');
    notesRow.className = 'entry-notes-row';
    const notesInput = document.createElement('textarea');
    notesInput.className = 'entry-notes-input';
    notesInput.placeholder = 'Notes...';
    notesInput.value = entry.notes || '';
    notesInput.dataset.field = 'notes';
    notesRow.appendChild(notesInput);

    // Actions
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'entry-actions';

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn btn-primary btn-small';
    saveBtn.textContent = 'Save';
    saveBtn.addEventListener('click', () => saveEntry(container, entry.id));

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'btn btn-danger btn-small';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => deleteEntry(container, entry.id));

    actionsDiv.appendChild(saveBtn);
    actionsDiv.appendChild(deleteBtn);

    // Update duration when times change
    const updateDuration = () => {
        const startVal = startInput.value;
        const endVal = endInput.value;
        if (startVal) {
            const startIso = parseDateTimeLocal(startVal);
            const endIso = endVal ? parseDateTimeLocal(endVal) : null;
            durationDiv.textContent = `Duration: ${calculateDuration(startIso, endIso)}`;
        }
    };
    startInput.addEventListener('change', updateDuration);
    endInput.addEventListener('change', updateDuration);

    container.appendChild(timesDiv);
    container.appendChild(durationDiv);
    container.appendChild(notesRow);
    container.appendChild(actionsDiv);

    return container;
}

// Save an entry's updated fields
async function saveEntry(container, entryId) {
    const taskSelect = container.querySelector('select[data-field="task"]');
    const startInput = container.querySelector('input[data-field="start"]');
    const endInput = container.querySelector('input[data-field="end"]');
    const notesInput = container.querySelector('textarea[data-field="notes"]');

    const taskId = parseInt(taskSelect.value);
    const startTime = parseDateTimeLocal(startInput.value);
    const endTimeValue = endInput.value ? parseDateTimeLocal(endInput.value) : null;
    const notesValue = notesInput.value.trim() || null;

    try {
        await invoke('update_entry', {
            entryId,
            taskId,
            startTime,
            endTime: endTimeValue,
            notes: notesValue
        });

        // Flash the container to indicate success
        container.style.transition = 'background 0.2s';
        container.style.background = 'rgba(34, 197, 94, 0.2)';
        setTimeout(() => {
            container.style.background = '';
        }, 500);

        // Refresh active timer and task list in case it affected current timer
        await loadActiveTimer();
        await notifyTray();
    } catch (err) {
        console.error('Failed to save entry:', err);
        alert('Failed to save entry: ' + err);
    }
}

// Delete an entry
async function deleteEntry(container, entryId) {
    if (!confirm('Delete this time entry?')) return;

    try {
        await invoke('delete_entry', { entryId });
        container.remove();

        // Check if list is now empty
        if (elements.entryList.children.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'entry-empty';
            empty.textContent = 'No time entries yet';
            elements.entryList.appendChild(empty);
        }

        // Refresh active timer in case we deleted the running entry
        await loadActiveTimer();
        await notifyTray();
    } catch (err) {
        console.error('Failed to delete entry:', err);
        alert('Failed to delete entry: ' + err);
    }
}

// ==================== End Entry Editor ====================

// Event listeners
elements.btnStop.addEventListener('click', stopTimer);
elements.btnCollapse.addEventListener('click', toggleCollapse);
elements.btnNotes.addEventListener('click', openNotesModal);
document.getElementById('timer-header').addEventListener('mousedown', startDrag);
elements.btnCancelNotes.addEventListener('click', closeNotesModal);
elements.btnSaveNotes.addEventListener('click', saveNotes);
elements.btnAddTask.addEventListener('click', openAddTaskModal);
elements.btnCancelTask.addEventListener('click', closeTaskModal);
elements.btnSaveTask.addEventListener('click', saveTask);
elements.btnDeleteTask.addEventListener('click', deleteTask);
elements.btnCloseEntryEditor.addEventListener('click', closeEntryEditor);
elements.btnLoadMore.addEventListener('click', loadMoreEntries);

elements.tabs.forEach(tab => {
    tab.addEventListener('click', () => switchView(tab.dataset.tab));
});

elements.periodTabs.forEach(tab => {
    tab.addEventListener('click', () => switchPeriod(tab.dataset.period));
});

// Close modals on backdrop click
elements.taskModal.addEventListener('click', (e) => {
    if (e.target === elements.taskModal) closeTaskModal();
});

elements.notesModal.addEventListener('click', (e) => {
    if (e.target === elements.notesModal) closeNotesModal();
});

elements.entryEditorModal.addEventListener('click', (e) => {
    if (e.target === elements.entryEditorModal) closeEntryEditor();
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeTaskModal();
        closeNotesModal();
        closeEntryEditor();
    }
    if (e.key === 'Enter' && !elements.taskModal.classList.contains('hidden')) {
        saveTask();
    }
});

// Wait for Tauri API to be available
function waitForTauri() {
    return new Promise((resolve) => {
        if (window.__TAURI__) {
            resolve({
                invoke: window.__TAURI__.core.invoke,
                listen: window.__TAURI__.event.listen
            });
            return;
        }

        // Poll for Tauri API
        const checkInterval = setInterval(() => {
            if (window.__TAURI__) {
                clearInterval(checkInterval);
                resolve({
                    invoke: window.__TAURI__.core.invoke,
                    listen: window.__TAURI__.event.listen
                });
            }
        }, 50);

        // Timeout after 5 seconds
        setTimeout(() => {
            clearInterval(checkInterval);
            console.error('Tauri API not available');
            resolve(null);
        }, 5000);
    });
}

// Initialize app
async function init() {
    const tauri = await waitForTauri();
    if (!tauri) {
        console.error('Failed to initialize Tauri API');
        return;
    }

    invoke = tauri.invoke;
    listen = tauri.listen;

    // Listen for tray timer changes
    await listen('tray-timer-changed', async () => {
        console.log('Tray timer changed, refreshing...');
        await loadActiveTimer();
        renderTaskList();
    });

    // Listen for tray request to open entry editor
    await listen('open-entry-editor', async () => {
        console.log('Opening entry editor from tray...');
        await openEntryEditor();
    });

    await loadTasks();
    await loadActiveTimer();
}

// Start when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
