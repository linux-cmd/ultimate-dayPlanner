// Utility function to format a Date object as YYYY-MM-DD
function formatDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Global Variables and Data
const today = new Date();
let currentMonth = today.getMonth();
let currentYear = today.getFullYear();

// Preserve the existing data keys. A bad or blocked store never overwrites its old value.
const blockedKeys = new Set();
const storageWarning = document.getElementById('storage-warning');

function warnUnsaved() {
  storageWarning.textContent = 'Browser storage is unavailable or unreadable. Changes may be lost when this page closes.';
  storageWarning.hidden = false;
}

function loadStored(key, validEntry) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return Object.create(null);
    const value = JSON.parse(raw);
    if (!value || Array.isArray(value) || typeof value !== 'object' ||
        !Object.entries(value).every(([id, entry]) => validEntry(entry, id))) throw new Error('Invalid storage');
    return Object.assign(Object.create(null), value);
  } catch {
    blockedKeys.add(key);
    warnUnsaved();
    return Object.create(null);
  }
}

function saveStored(key, data) {
  if (blockedKeys.has(key)) return;
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    warnUnsaved();
  }
}

// Events stored by date (e.g., "2025-03-12")
const events = loadStored('events', (items, date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Array.isArray(items) &&
  items.every(item => item && typeof item.start === 'string' && typeof item.end === 'string' && typeof item.desc === 'string'));
// Task lists stored as an object keyed by list id.
// Each list: { id, name, starred, items: [ {desc, date, done, starred} ] }
const taskLists = loadStored('taskLists', (list, id) => list && list.id === id && typeof list.name === 'string' &&
  Array.isArray(list.items) && list.items.every(item => item && typeof item.desc === 'string' && typeof item.date === 'string'));

// View state
let currentView = 'calendar'; // 'calendar' or 'tasks'
let showStarredOnly = false;   // Toggle for filtering starred items

// DOM Elements
const navCalendarBtn = document.getElementById('nav-calendar');
const navTasksBtn = document.getElementById('nav-tasks');
const toggleStarredBtn = document.getElementById('toggle-starred');

const calendarViewEl = document.getElementById('calendar-view');
const tasksViewEl = document.getElementById('tasks-view');

const monthYearEl = document.getElementById('month-year');
const calendarGridEl = document.getElementById('calendar-grid');
const addEventBtn = document.getElementById('add-event-btn');

const listsContainerEl = document.getElementById('lists-container');
const addTaskBtn = document.getElementById('add-task-btn');
const addListBtn = document.getElementById('add-list-btn');

// MODALS
const eventModal = document.getElementById('event-modal');
const eventForm = document.getElementById('event-form');
const eventDateInput = document.getElementById('event-date');
const eventStartInput = document.getElementById('event-start');
const eventEndInput = document.getElementById('event-end');
const eventDescInput = document.getElementById('event-desc');
const eventStarredInput = document.getElementById('event-starred');
const eventError = document.getElementById('event-error');

const taskModal = document.getElementById('task-modal');
const taskForm = document.getElementById('task-form');
const taskListSelect = document.getElementById('task-list');
const taskDateInput = document.getElementById('task-date');
const taskDescInput = document.getElementById('task-desc');
const taskStarredInput = document.getElementById('task-starred');

const newListModal = document.getElementById('new-list-modal');
const newListForm = document.getElementById('new-list-form');
const listNameInput = document.getElementById('list-name');
const listStarredInput = document.getElementById('list-starred');

document.querySelectorAll('.close-btn').forEach(btn => {
  btn.addEventListener('click', () => document.getElementById(btn.dataset.close).close());
});

function deleteTask(list, task) {
  const index = list.items.indexOf(task);
  if (index === -1) return;
  list.items.splice(index, 1);
  saveStored('taskLists', taskLists);
  renderTaskLists();
}

// CALENDAR VIEW FUNCTIONS
function renderCalendarView() {
  calendarGridEl.innerHTML = '';
  monthYearEl.textContent = `${new Date(currentYear, currentMonth).toLocaleString('default', { month: 'long' })} ${currentYear}`;
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  for (const name of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
    const heading = document.createElement('div');
    heading.className = 'weekday';
    heading.textContent = name;
    calendarGridEl.appendChild(heading);
  }
  // Blank cells for first week
  for (let i = 0; i < firstDayIndex; i++) {
    const blankCell = document.createElement('div');
    blankCell.className = 'day-cell';
    calendarGridEl.appendChild(blankCell);
  }
  // Day cells
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(currentYear, currentMonth, day);
    const dateStr = formatDate(date);
    const cell = document.createElement('div');
    cell.className = 'day-cell';
    cell.dataset.date = dateStr;
    if (dateStr === formatDate(today)) cell.classList.add('today');
    // Day header
    const header = document.createElement('div');
    header.className = 'day-header';
    header.textContent = day;
    cell.appendChild(header);
    // Content: events and tasks (filtered if starred only)
    const content = document.createElement('div');
    content.className = 'cell-content';
    // Events
    if (events[dateStr]) {
      events[dateStr].slice()
        .sort((a, b) => a.start.localeCompare(b.start))
        .forEach(ev => {
          if (!showStarredOnly || (showStarredOnly && ev.starred)) {
            const evDiv = document.createElement('div');
            evDiv.className = 'event-item';
            evDiv.textContent = `${ev.start}-${ev.end}: ${ev.desc}`;
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'delete-btn event-delete';
            remove.textContent = 'Delete';
            remove.setAttribute('aria-label', `Delete event: ${ev.desc}`);
            remove.addEventListener('click', () => {
              if (!confirm(`Delete event "${ev.desc}"?`)) return;
              events[dateStr] = events[dateStr].filter(item => item !== ev);
              if (!events[dateStr].length) delete events[dateStr];
              saveStored('events', events);
              renderCalendarView();
            });
            evDiv.appendChild(remove);
            content.appendChild(evDiv);
          }
        });
    }
    // Aggregate tasks from all lists with due date equal to dateStr
    Object.values(taskLists).forEach(list => {
      list.items
        .filter(task => task.date === dateStr && !task.done)
        .forEach(task => {
          if (!showStarredOnly || (showStarredOnly && task.starred)) {
            const taskDiv = document.createElement('div');
            taskDiv.className = 'task-item';
            taskDiv.textContent = `${task.desc} [${list.name}]`;
            content.appendChild(taskDiv);
          }
        });
    });
    cell.appendChild(content);
    calendarGridEl.appendChild(cell);
  }
}

// TASKS VIEW FUNCTIONS
function renderTaskLists() {
  // Populate task list select options in task modal
  taskListSelect.innerHTML = '';
  Object.values(taskLists).forEach(list => {
    const opt = document.createElement('option');
    opt.value = list.id;
    opt.textContent = list.name;
    taskListSelect.appendChild(opt);
  });
  // Render each list as a card (filter starred if toggle is active)
  listsContainerEl.innerHTML = '';
  Object.values(taskLists)
    .filter(list => !showStarredOnly || list.starred || list.items.some(task => task.starred))
    .forEach(list => {
      const card = document.createElement('div');
      card.className = 'list-card';
      const header = document.createElement('h3');
      header.textContent = list.name;
      if (list.starred) {
        const star = document.createElement('span');
        star.className = 'star';
        star.textContent = '★';
        star.setAttribute('aria-label', 'Starred list');
        header.appendChild(star);
      }
      // Add delete button for list
      const delListBtn = document.createElement('button');
      delListBtn.className = 'list-delete-btn';
      delListBtn.textContent = 'Delete List';
      delListBtn.addEventListener('click', () => {
        if (confirm(`Delete list "${list.name}"? This cannot be undone.`)) {
          delete taskLists[list.id];
          saveStored('taskLists', taskLists);
          renderTaskLists();
        }
      });
      header.appendChild(delListBtn);
      card.appendChild(header);
      // Active tasks group
      const activeGroup = document.createElement('div');
      activeGroup.className = 'task-group';
      const activeHeader = document.createElement('h4');
      activeHeader.textContent = 'Active Tasks';
      activeGroup.appendChild(activeHeader);
      const activeUl = document.createElement('ul');
      activeUl.className = 'task-list';
      list.items.filter(task => !task.done && (!showStarredOnly || list.starred || task.starred)).forEach(task => {
        const li = document.createElement('li');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-label', `Complete task: ${task.desc}`);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            task.done = true;
            saveStored('taskLists', taskLists);
            renderTaskLists();
          }
        });
        li.appendChild(checkbox);
        const span = document.createElement('span');
        span.textContent = task.desc;
        li.appendChild(span);
        // Star toggle for task
        const starBtn = document.createElement('button');
        starBtn.className = 'star-btn';
        starBtn.textContent = task.starred ? '★' : '☆';
        starBtn.setAttribute('aria-label', `Star task: ${task.desc}`);
        starBtn.setAttribute('aria-pressed', String(task.starred));
        starBtn.addEventListener('click', () => {
          task.starred = !task.starred;
          saveStored('taskLists', taskLists);
          renderTaskLists();
        });
        li.appendChild(starBtn);
        // Delete button for task
        const delBtn = document.createElement('button');
        delBtn.className = 'delete-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => {
          deleteTask(list, task);
        });
        li.appendChild(delBtn);
        activeUl.appendChild(li);
      });
      activeGroup.appendChild(activeUl);
      card.appendChild(activeGroup);
      // Completed tasks group
      const completedGroup = document.createElement('div');
      completedGroup.className = 'task-group';
      const completedHeader = document.createElement('h4');
      completedHeader.textContent = 'Completed Tasks';
      completedGroup.appendChild(completedHeader);
      const completedUl = document.createElement('ul');
      completedUl.className = 'task-list';
      list.items.filter(task => task.done && (!showStarredOnly || list.starred || task.starred)).forEach(task => {
        const li = document.createElement('li');
        li.className = 'task-item completed';
        const span = document.createElement('span');
        span.textContent = task.desc;
        li.appendChild(span);
        const delBtn = document.createElement('button');
        delBtn.className = 'delete-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => {
          deleteTask(list, task);
        });
        li.appendChild(delBtn);
        completedUl.appendChild(li);
      });
      completedGroup.appendChild(completedUl);
      card.appendChild(completedGroup);
      listsContainerEl.appendChild(card);
    });
}

// Modal Form Handling - 
// Event Form Submission
eventForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const date = eventDateInput.value;
  const start = eventStartInput.value;
  const end = eventEndInput.value;
  const desc = eventDescInput.value.trim();
  if (!date || !start || !end || !desc) {
    alert('Please fill in all fields.');
    return;
  }
  if (end <= start) {
    eventError.textContent = 'End time must be after start time.';
    eventError.hidden = false;
    eventEndInput.focus();
    return;
  }
  eventError.hidden = true;
  if (!events[date]) events[date] = [];
  events[date].push({ start, end, desc, starred: eventStarredInput.checked });
  saveStored('events', events);
  eventForm.reset();
  eventModal.close();
  const [year, month] = date.split('-').map(Number);
  currentYear = year;
  currentMonth = month - 1;
  renderCalendarView();
});

// Task Form Submission
taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const listId = taskListSelect.value;
  const dueDate = taskDateInput.value;
  const desc = taskDescInput.value.trim();
  const starred = taskStarredInput.checked;
  if (!listId || !dueDate || !desc) {
    alert('Please fill in all fields.');
    return;
  }
  taskLists[listId].items.push({ desc, date: dueDate, done: false, starred });
  saveStored('taskLists', taskLists);
  taskForm.reset();
  taskModal.close();
  renderTaskLists();
});

// New List Form Submission
newListForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = listNameInput.value.trim();
  const starred = listStarredInput.checked;
  if (!name) {
    alert('Please provide a list name.');
    return;
  }
  const id = 'list-' + Date.now();
  taskLists[id] = { id, name, starred, items: [] };
  saveStored('taskLists', taskLists);
  newListForm.reset();
  newListModal.close();
  renderTaskLists();
});

// Navigation and Button Event Listeners
navCalendarBtn.addEventListener('click', () => {
  currentView = 'calendar';
  calendarViewEl.style.display = 'block';
  tasksViewEl.style.display = 'none';
  renderCalendarView();
});
navTasksBtn.addEventListener('click', () => {
  currentView = 'tasks';
  calendarViewEl.style.display = 'none';
  tasksViewEl.style.display = 'block';
  renderTaskLists();
});
document.getElementById('prev-month').addEventListener('click', () => {
  currentMonth--;
  if (currentMonth < 0) {
    currentMonth = 11;
    currentYear--;
  }
  renderCalendarView();
});
document.getElementById('next-month').addEventListener('click', () => {
  currentMonth++;
  if (currentMonth > 11) {
    currentMonth = 0;
    currentYear++;
  }
  renderCalendarView();
});
addEventBtn.addEventListener('click', () => {
  eventError.hidden = true;
  if (!eventDateInput.value) {
    eventDateInput.value = currentYear === today.getFullYear() && currentMonth === today.getMonth()
      ? formatDate(today) : formatDate(new Date(currentYear, currentMonth, 1));
  }
  eventModal.showModal();
});
addTaskBtn.addEventListener('click', () => {
  if (Object.keys(taskLists).length === 0) {
    alert('Please add a task list first.');
    return;
  }
  taskModal.showModal();
});
addListBtn.addEventListener('click', () => {
  newListModal.showModal();
});
// Toggle starred filter (for both events and lists/tasks)
toggleStarredBtn.addEventListener('click', () => {
  showStarredOnly = !showStarredOnly;
  toggleStarredBtn.textContent = showStarredOnly ? 'Show All' : 'Show Starred';
  toggleStarredBtn.setAttribute('aria-pressed', String(showStarredOnly));
  if (currentView === 'calendar') {
    renderCalendarView();
  } else {
    renderTaskLists();
  }
});

// Inital Render
if (currentView === 'calendar') {
  renderCalendarView();
} else {
  renderTaskLists();
}
