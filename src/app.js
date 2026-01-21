// Tauri invoke function - will be set when API is ready
let invoke;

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

// DOM Elements
const elements = {
    activeTimerEl: document.getElementById('active-timer'),
    noTimerEl: document.getElementById('no-timer'),
    timerTaskName: document.getElementById('timer-task-name'),
    timerDisplay: document.getElementById('timer-display'),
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

        // Start interval if not running
        if (!timerInterval) {
            timerInterval = setInterval(updateTimerDisplay, 1000);
        }
    } else {
        elements.activeTimerEl.classList.add('hidden');
        elements.noTimerEl.classList.remove('hidden');

        // Stop interval
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }

    // Update task list to show active state
    renderTaskList();
}

// Start timer for a task
async function startTimer(taskId) {
    try {
        await invoke('start_timer', { taskId });
        await loadActiveTimer();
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
    } catch (err) {
        console.error('Failed to stop timer:', err);
    }
}

// Open notes modal
function openNotesModal() {
    if (!activeTimer) return;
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

// Event listeners
elements.btnStop.addEventListener('click', stopTimer);
elements.btnNotes.addEventListener('click', openNotesModal);
elements.btnCancelNotes.addEventListener('click', closeNotesModal);
elements.btnSaveNotes.addEventListener('click', saveNotes);
elements.btnAddTask.addEventListener('click', openAddTaskModal);
elements.btnCancelTask.addEventListener('click', closeTaskModal);
elements.btnSaveTask.addEventListener('click', saveTask);
elements.btnDeleteTask.addEventListener('click', deleteTask);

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

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeTaskModal();
        closeNotesModal();
    }
    if (e.key === 'Enter' && !elements.taskModal.classList.contains('hidden')) {
        saveTask();
    }
});

// Wait for Tauri API to be available
function waitForTauri() {
    return new Promise((resolve) => {
        if (window.__TAURI__) {
            resolve(window.__TAURI__.core.invoke);
            return;
        }

        // Poll for Tauri API
        const checkInterval = setInterval(() => {
            if (window.__TAURI__) {
                clearInterval(checkInterval);
                resolve(window.__TAURI__.core.invoke);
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
    invoke = await waitForTauri();
    if (!invoke) {
        console.error('Failed to initialize Tauri API');
        return;
    }

    await loadTasks();
    await loadActiveTimer();
}

// Start when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
