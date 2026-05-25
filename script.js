const TASKS_STORAGE_KEY = "todo-week-tasks";
const SYSTEM_BLOCKS_STORAGE_KEY = "todo-week-system-blocks";
const TASK_DRAG_DATA_KEY = "application/x-task-id";
const SYSTEM_BLOCK_DRAG_DATA_KEY = "application/x-system-block";
const STATUS_NEW = "Новая";
const STATUS_PLANNED = "Запланирована";
const STATUS_DONE = "Выполнена";
const STATUS_OVERDUE = "Просрочена";
const CALENDAR_START_MINUTES = 8 * 60;
const CALENDAR_END_MINUTES = 20 * 60;
const CALENDAR_STEP_MINUTES = 15;
const CALENDAR_SLOT_HEIGHT = 20;
const WORKDAY_MINUTES = CALENDAR_END_MINUTES - CALENDAR_START_MINUTES;
const LONG_WORK_THRESHOLD_MINUTES = 90;
const RECOVERY_MINUTES = 15;
const SYSTEM_BLOCKS = [
  {
    id: "lunch",
    title: "Обед",
    startTime: "13:00",
    duration: 30
  }
];
const DAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const PRIORITY_GROUPS = [
  {
    category: "important-urgent",
    title: "Важно и срочно"
  },
  {
    category: "important-not-urgent",
    title: "Важно, не срочно"
  },
  {
    category: "not-important-urgent",
    title: "Не важно, срочно"
  },
  {
    category: "not-important-not-urgent",
    title: "Не важно, не срочно"
  }
];
const baseTasks = [];

const mockTask = {
  id: "task_mock_001",
  title: "Подготовить список задач на неделю с очень длинным названием для проверки обрезки",
  description: "Тестовая задача для проверки рендера матрицы.",
  category: "important-urgent",
  duration: 45,
  date: "",
  startTime: "",
  status: STATUS_NEW,
  canDelegate: false,
  isDelegated: false,
  delegateTo: "",
  controlDate: "",
  comment: "",
  movedCount: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  completedAt: null
};

/*
  Структура объекта задачи:
  {
    id: string,              // уникальный идентификатор
    title: string,           // название задачи
    description: string,     // описание задачи
    category: string,        // квадрант: important-urgent, important-not-urgent, not-important-urgent, not-important-not-urgent
    duration: number,        // длительность в минутах, минимум 15
    date: string,            // дата выполнения в формате YYYY-MM-DD
    startTime: string,       // время начала в формате HH:mm
    status: string,          // статус: Новая, Запланирована, Выполнена, Просрочена
    canDelegate: boolean,    // можно делегировать
    isDelegated: boolean,    // делегирована ли задача
    delegateTo: string,      // кому делегирована
    controlDate: string,     // дата контроля в формате YYYY-MM-DD
    comment: string,         // комментарий
    movedCount: number,      // сколько раз переносили
    createdAt: string,       // дата создания ISO
    updatedAt: string,       // дата обновления ISO
    completedAt: string|null // дата завершения ISO или null
  }
*/

const state = {
  editingTaskId: null,
  selectedDate: "",
  weekStartDate: ""
};

let modal;
let taskForm;
let modalTitle;
let deleteTaskButton;
let copyTaskButton;
let taskMoveWarning;
let weekCalendar;
let analyticsDateInput;
let analyticsLoad;
let analyticsLoadBar;
let analyticsLevel;
let analyticsProgress;
let analyticsProgressBar;
let analyticsFreeWindows;
let analyticsFreeCount;
let analyticsPriorityProgress;
let analyticsPriorityTotal;
let analyticsRecommendations;
let analyticsLoadNote;
let prevWeekButton;
let nextWeekButton;
let weekRange;

function createInitialTasks() {
  return [...baseTasks, mockTask];
}

function saveTasks(tasks) {
  try {
    const safeTasks = Array.isArray(tasks) ? tasks : [];
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(safeTasks));
  } catch (error) {
    console.error("Не удалось сохранить задачи в LocalStorage", error);
  }
}

function getTasks() {
  try {
    const storedTasks = localStorage.getItem(TASKS_STORAGE_KEY);

    if (storedTasks === null) {
      const initialTasks = createInitialTasks();
      saveTasks(initialTasks);
      return initialTasks;
    }

    const parsedTasks = JSON.parse(storedTasks);

    if (!Array.isArray(parsedTasks)) {
      saveTasks([]);
      return [];
    }

    return parsedTasks;
  } catch (error) {
    console.error("Не удалось прочитать задачи из LocalStorage", error);
    saveTasks([]);
    return [];
  }
}

function getSystemBlockOverrides() {
  try {
    const storedOverrides = localStorage.getItem(SYSTEM_BLOCKS_STORAGE_KEY);

    if (storedOverrides === null) {
      localStorage.setItem(SYSTEM_BLOCKS_STORAGE_KEY, JSON.stringify({}));
      return {};
    }

    const parsedOverrides = JSON.parse(storedOverrides);

    if (!parsedOverrides || typeof parsedOverrides !== "object" || Array.isArray(parsedOverrides)) {
      localStorage.setItem(SYSTEM_BLOCKS_STORAGE_KEY, JSON.stringify({}));
      return {};
    }

    return parsedOverrides;
  } catch (error) {
    console.error("Не удалось прочитать системные блоки из LocalStorage", error);
    localStorage.setItem(SYSTEM_BLOCKS_STORAGE_KEY, JSON.stringify({}));
    return {};
  }
}

function saveSystemBlockOverrides(overrides) {
  try {
    localStorage.setItem(SYSTEM_BLOCKS_STORAGE_KEY, JSON.stringify(overrides));
  } catch (error) {
    console.error("Не удалось сохранить системные блоки в LocalStorage", error);
  }
}

function getSystemBlocksForDate(date) {
  const overrides = getSystemBlockOverrides();

  return SYSTEM_BLOCKS.map((block) => {
    const dateOverrides = overrides[date] || {};
    const blockOverride = dateOverrides[block.id] || {};

    return {
      ...block,
      date,
      startTime: blockOverride.startTime || block.startTime
    };
  });
}

function initTasksStorage() {
  getTasks();
  getSystemBlockOverrides();
}

function generateTaskId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  return `task_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function getTaskStatus(date, startTime) {
  return date || startTime ? STATUS_PLANNED : STATUS_NEW;
}

function isScheduledTask(task) {
  return Boolean(task.date && task.startTime);
}

function isTaskCompleted(task) {
  return task.status === STATUS_DONE || task.status === "Завершена" || task.status === "completed";
}

function applyTaskStatusClasses(element, task) {
  element.classList.toggle("is-completed", isTaskCompleted(task));
  element.classList.toggle("is-overdue", task.status === STATUS_OVERDUE);
}

function getTaskPriorityClass(task) {
  const priorityClasses = {
    "important-urgent": "priority-critical",
    "important-not-urgent": "priority-important",
    "not-important-urgent": "priority-urgent",
    "not-important-not-urgent": "priority-calm"
  };

  return priorityClasses[task.category] || "priority-calm";
}

function createCompletionCheckbox(task) {
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = isTaskCompleted(task);
  checkbox.setAttribute("aria-label", `Отметить задачу: ${task.title || "Без названия"}`);
  checkbox.addEventListener("click", (event) => {
    event.stopPropagation();
  });
  checkbox.addEventListener("change", (event) => {
    event.stopPropagation();
    toggleTaskCompletion(task.id, checkbox.checked);
  });

  return checkbox;
}

function createTaskDeleteButton(task) {
  const button = document.createElement("button");
  button.className = "task-inline-delete";
  button.type = "button";
  button.setAttribute("aria-label", `Удалить задачу: ${task.title || "Без названия"}`);
  button.textContent = "×";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    deleteTaskById(task.id);
  });

  return button;
}

function createTaskCard(task) {
  const card = document.createElement("article");
  card.className = "task-card";
  card.dataset.id = task.id;
  card.draggable = true;
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `Редактировать задачу: ${task.title || "Без названия"}`);
  card.classList.add(getTaskPriorityClass(task));
  applyTaskStatusClasses(card, task);

  const checkbox = createCompletionCheckbox(task);
  const deleteButton = createTaskDeleteButton(task);

  const title = document.createElement("div");
  title.className = "task-title";
  title.textContent = task.title || "Без названия";
  title.title = task.title || "Без названия";

  const duration = document.createElement("div");
  duration.className = "task-duration";
  duration.textContent = formatDuration(task.duration);

  card.append(deleteButton, checkbox, title, duration);

  card.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData(TASK_DRAG_DATA_KEY, task.id);
    event.dataTransfer.setData("text/plain", task.id);
    event.dataTransfer.effectAllowed = "move";
    card.classList.add("is-dragging");
  });

  card.addEventListener("dragend", () => {
    card.classList.remove("is-dragging");
  });

  card.addEventListener("click", () => {
    openEditTaskModal(task.id);
  });

  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openEditTaskModal(task.id);
    }
  });

  return card;
}

function formatDuration(duration) {
  const minutes = Number(duration);

  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "0 мин";
  }

  return `${minutes} мин`;
}

function renderMatrix() {
  const taskLists = document.querySelectorAll("[data-task-list]");

  taskLists.forEach((container) => {
    container.innerHTML = "";
  });

  const tasks = getTasks();

  tasks.filter((task) => task.date === state.selectedDate && isScheduledTask(task)).forEach((task) => {
    const container = document.querySelector(`[data-task-list="${task.category}"]`);

    if (!container) {
      return;
    }

    container.append(createTaskCard(task));
  });
}

function renderCalendar() {
  weekCalendar.innerHTML = "";

  const weekDays = getCurrentWeekDays();
  const slots = createTimeSlots();
  const header = createCalendarHeader(weekDays);
  const body = createCalendarBody(weekDays, slots);

  weekCalendar.append(header, body);
  renderWeekRange(weekDays);
}

function renderApp() {
  updateOverdueStatuses();
  renderMatrix();
  renderCalendar();
  renderAnalytics();
}

function createCalendarHeader(weekDays) {
  const header = document.createElement("div");
  header.className = "calendar-grid calendar-header-grid";

  const corner = document.createElement("div");
  corner.className = "calendar-time-corner";
  header.append(corner);

  weekDays.forEach((day, index) => {
    const dateKey = formatDateKey(day);
    const dayHeader = document.createElement("div");
    dayHeader.className = "calendar-day-header";
    dayHeader.dataset.date = dateKey;
    dayHeader.tabIndex = 0;
    dayHeader.setAttribute("role", "button");
    dayHeader.setAttribute("aria-label", `Показать аналитику за ${formatDayLabel(day)}`);
    dayHeader.classList.toggle("is-selected", state.selectedDate === dateKey);

    const dayName = document.createElement("div");
    dayName.className = "calendar-day-name";
    dayName.textContent = DAY_NAMES[index];

    const dayDate = document.createElement("div");
    dayDate.className = "calendar-day-date";
    dayDate.textContent = formatDayLabel(day);

    dayHeader.append(dayName, dayDate);
    dayHeader.addEventListener("click", () => {
      selectAnalyticsDate(dateKey);
    });
    dayHeader.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectAnalyticsDate(dateKey);
      }
    });
    header.append(dayHeader);
  });

  return header;
}

function createCalendarBody(weekDays, slots) {
  const body = document.createElement("div");
  body.className = "calendar-grid calendar-body-grid";

  body.append(createTimeColumn(slots));

  const tasks = getTasks().filter(isScheduledTask);

  weekDays.forEach((day) => {
    const dayColumn = document.createElement("div");
    const dateKey = formatDateKey(day);

    dayColumn.className = "calendar-day-column";
    dayColumn.dataset.date = dateKey;

    slots.forEach((slot) => {
      dayColumn.append(createCalendarSlot(dateKey, slot));
    });

    getSystemBlocksForDate(dateKey).forEach((block) => {
      dayColumn.append(createSystemBlock(block, dateKey));
    });

    tasks.filter((task) => task.date === dateKey).forEach((task) => {
      const taskBlock = createCalendarTaskBlock(task);

      if (taskBlock) {
        dayColumn.append(taskBlock);
      }
    });

    body.append(dayColumn);
  });

  return body;
}

function createTimeColumn(slots) {
  const timeColumn = document.createElement("div");
  timeColumn.className = "calendar-time-column";

  slots.forEach((slot) => {
    const label = document.createElement("div");
    label.className = "calendar-time-label";

    if (slot.minutes % 60 === 0) {
      label.textContent = slot.label;
    } else {
      label.classList.add("is-minor");
      label.textContent = slot.label;
    }

    timeColumn.append(label);
  });

  return timeColumn;
}

function createCalendarSlot(date, slot) {
  const slotButton = document.createElement("button");
  slotButton.className = "calendar-slot";
  slotButton.type = "button";
  slotButton.dataset.date = date;
  slotButton.dataset.startTime = slot.label;
  slotButton.setAttribute("aria-label", `Создать задачу ${date} ${slot.label}`);

  slotButton.addEventListener("click", () => {
    if (isSystemBlockTime(date, slot.minutes)) {
      return;
    }

    openNewTaskModal({
      date,
      startTime: slot.label
    });
  });

  slotButton.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  });

  slotButton.addEventListener("dragenter", () => {
    slotButton.classList.add("is-drop-target");
  });

  slotButton.addEventListener("dragleave", () => {
    slotButton.classList.remove("is-drop-target");
  });

  slotButton.addEventListener("drop", (event) => {
    slotButton.classList.remove("is-drop-target");
    handleCalendarSlotDrop(event, date, slot.label);
  });

  return slotButton;
}

function createSystemBlock(block, date) {
  const startMinutes = timeToMinutes(block.startTime);
  const blockElement = document.createElement("div");

  if (!Number.isFinite(startMinutes)) {
    return blockElement;
  }

  blockElement.className = "calendar-system-block";
  blockElement.dataset.date = date;
  blockElement.dataset.blockId = block.id;
  blockElement.draggable = true;
  blockElement.textContent = block.title;
  setCalendarBlockPosition(blockElement, startMinutes, block.duration);
  bindBusyDropTarget(blockElement);
  blockElement.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData(SYSTEM_BLOCK_DRAG_DATA_KEY, JSON.stringify({
      id: block.id,
      date
    }));
    event.dataTransfer.effectAllowed = "move";
    blockElement.classList.add("is-dragging");
  });
  blockElement.addEventListener("dragend", () => {
    blockElement.classList.remove("is-dragging");
  });

  return blockElement;
}

function createCalendarTaskBlock(task) {
  const startMinutes = timeToMinutes(task.startTime);

  if (!Number.isFinite(startMinutes) || startMinutes < CALENDAR_START_MINUTES || startMinutes >= CALENDAR_END_MINUTES) {
    return null;
  }

  const block = document.createElement("article");
  block.className = "calendar-task-block";
  block.dataset.id = task.id;
  block.draggable = true;
  block.tabIndex = 0;
  block.setAttribute("role", "button");
  block.setAttribute("aria-label", `Редактировать задачу: ${task.title || "Без названия"}`);
  block.classList.add(getTaskPriorityClass(task));
  applyTaskStatusClasses(block, task);
  setCalendarBlockPosition(block, startMinutes, task.duration);

  const checkbox = createCompletionCheckbox(task);
  const deleteButton = createTaskDeleteButton(task);
  const content = document.createElement("div");
  content.className = "calendar-task-content";

  const title = document.createElement("div");
  title.className = "calendar-task-title";
  title.textContent = task.title || "Без названия";
  title.title = task.title || "Без названия";

  const duration = document.createElement("div");
  duration.className = "calendar-task-duration";
  duration.textContent = formatDuration(task.duration);

  content.append(title, duration);
  block.append(deleteButton, checkbox, content);

  block.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData(TASK_DRAG_DATA_KEY, task.id);
    event.dataTransfer.setData("text/plain", task.id);
    event.dataTransfer.effectAllowed = "move";
    block.classList.add("is-dragging");
  });

  block.addEventListener("dragend", () => {
    block.classList.remove("is-dragging");
  });

  block.addEventListener("click", () => {
    openEditTaskModal(task.id);
  });

  bindBusyDropTarget(block);

  block.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openEditTaskModal(task.id);
    }
  });

  return block;
}

function bindBusyDropTarget(element) {
  element.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  });

  element.addEventListener("drop", (event) => {
    event.preventDefault();

    const systemBlockData = event.dataTransfer.getData(SYSTEM_BLOCK_DRAG_DATA_KEY);
    const taskId = event.dataTransfer.getData(TASK_DRAG_DATA_KEY) || event.dataTransfer.getData("text/plain");

    if (taskId || systemBlockData) {
      alert("Слот занят");
    }
  });
}

function handleCalendarSlotDrop(event, date, startTime) {
  const systemBlockData = event.dataTransfer.getData(SYSTEM_BLOCK_DRAG_DATA_KEY);

  if (systemBlockData) {
    moveSystemBlock(systemBlockData, date, startTime);
    event.preventDefault();
    return;
  }

  handleCalendarDrop(event, date, startTime);
}

function handleCalendarDrop(event, date, startTime) {
  event.preventDefault();

  const taskId = event.dataTransfer.getData(TASK_DRAG_DATA_KEY) || event.dataTransfer.getData("text/plain");

  if (!taskId) {
    return;
  }

  scheduleTaskInCalendar(taskId, date, startTime);
}

function moveSystemBlock(systemBlockData, date, startTime) {
  let parsedBlock;

  try {
    parsedBlock = JSON.parse(systemBlockData);
  } catch (error) {
    return;
  }

  const block = SYSTEM_BLOCKS.find((item) => item.id === parsedBlock.id);

  if (!block || !canPlaceSystemBlock(block, date, startTime)) {
    alert("Слот занят");
    return;
  }

  const overrides = getSystemBlockOverrides();
  const dateOverrides = overrides[date] || {};

  dateOverrides[block.id] = {
    startTime
  };
  overrides[date] = dateOverrides;
  saveSystemBlockOverrides(overrides);
  renderApp();
}

function canPlaceSystemBlock(block, date, startTime) {
  const duration = Number(block.duration);
  const start = timeToMinutes(startTime);
  const end = start + duration;

  if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) {
    return false;
  }

  if (start < CALENDAR_START_MINUTES || end > CALENDAR_END_MINUTES) {
    return false;
  }

  const systemInterval = {
    start,
    end
  };

  return !getTasks().some((task) => {
    if (task.date !== date || !isScheduledTask(task)) {
      return false;
    }

    const taskStart = timeToMinutes(task.startTime);
    const taskDuration = Number(task.duration);

    if (!Number.isFinite(taskStart) || !Number.isFinite(taskDuration) || taskDuration <= 0) {
      return false;
    }

    return intervalsOverlap(systemInterval, {
      start: taskStart,
      end: taskStart + taskDuration
    });
  });
}

function scheduleTaskInCalendar(taskId, date, startTime) {
  const tasks = getTasks();
  const taskIndex = tasks.findIndex((task) => task.id === taskId);

  if (taskIndex === -1) {
    return;
  }

  const task = tasks[taskIndex];

  if (!canPlaceTask(tasks, task, date, startTime)) {
    alert("Слот занят");
    return;
  }

  tasks[taskIndex] = {
    ...task,
    date,
    startTime,
    status: isTaskCompleted(task) ? STATUS_DONE : STATUS_PLANNED,
    movedCount: Number(task.movedCount || 0) + (task.date === date && task.startTime === startTime ? 0 : 1),
    updatedAt: new Date().toISOString()
  };

  saveTasks(tasks);
  renderApp();
}

function canPlaceTask(tasks, targetTask, date, startTime) {
  const duration = Number(targetTask.duration);
  const start = timeToMinutes(startTime);
  const end = start + duration;

  if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) {
    return false;
  }

  if (start < CALENDAR_START_MINUTES || end > CALENDAR_END_MINUTES) {
    return false;
  }

  const targetInterval = {
    start,
    end
  };

  const hasSystemBlockIntersection = getSystemBlocksForDate(date).some((block) => {
    const blockStart = timeToMinutes(block.startTime);
    const blockEnd = blockStart + block.duration;

    return intervalsOverlap(targetInterval, {
      start: blockStart,
      end: blockEnd
    });
  });

  if (hasSystemBlockIntersection) {
    return false;
  }

  return !tasks.some((task) => {
    if (task.id === targetTask.id || task.date !== date || !isScheduledTask(task)) {
      return false;
    }

    const taskStart = timeToMinutes(task.startTime);
    const taskDuration = Number(task.duration);
    const taskEnd = taskStart + taskDuration;

    if (!Number.isFinite(taskStart) || !Number.isFinite(taskDuration) || taskDuration <= 0) {
      return false;
    }

    return intervalsOverlap(targetInterval, {
      start: taskStart,
      end: taskEnd
    });
  });
}

function intervalsOverlap(first, second) {
  return first.start < second.end && second.start < first.end;
}

function renderAnalytics() {
  const tasks = getTasks();
  const analysis = calculateDayAnalytics(tasks, state.selectedDate);
  const level = getWorkloadLevel(analysis.loadPercent);

  analyticsDateInput.value = state.selectedDate;
  analyticsLoad.textContent = `${analysis.loadPercent}%`;
  setProgressBar(analyticsLoadBar, analysis.loadPercent);
  analyticsLevel.textContent = level.label;
  analyticsProgress.textContent = `${analysis.completedTasks} / ${analysis.totalTasks}`;
  setProgressBar(analyticsProgressBar, analysis.progressPercent);
  analyticsLevel.className = level.className;
  analyticsPriorityTotal.textContent = formatTasksCount(analysis.totalTasks);
  analyticsFreeCount.textContent = formatFreeWindowsCount(analysis.freeWindows.length);
  analyticsLoadNote.textContent = `загрузка ${analysis.loadPercent}%`;

  renderPriorityProgress(analysis.priorityStats);
  renderFreeWindows(analysis.freeWindows);
  renderRecommendationCards(analysis.recommendations);
}

function calculateDayAnalytics(tasks, date) {
  const taskIntervals = getDayTaskIntervals(tasks, date);
  const systemIntervals = getSystemIntervals(date);
  const busyIntervals = mergeIntervals([...taskIntervals, ...systemIntervals]);
  const freeWindows = findFreeWindows(busyIntervals);
  const recommendations = getRecoveryRecommendations(taskIntervals, systemIntervals);
  const totalTaskMinutes = taskIntervals.reduce((sum, interval) => sum + interval.duration, 0);
  const systemMinutes = systemIntervals.reduce((sum, interval) => sum + interval.duration, 0);
  const totalLoadMinutes = totalTaskMinutes + systemMinutes;
  const dayTasks = tasks.filter((task) => task.date === date);
  const completedTasks = dayTasks.filter(isTaskCompleted).length;

  return {
    loadPercent: Math.round(totalLoadMinutes / WORKDAY_MINUTES * 100),
    totalTasks: dayTasks.length,
    completedTasks,
    progressPercent: getPercent(completedTasks, dayTasks.length),
    priorityStats: getPriorityStats(dayTasks),
    freeWindows: freeWindows.map((interval) => `${minutesToTime(interval.start)}-${minutesToTime(interval.end)}`),
    recommendations
  };
}

function getPriorityStats(dayTasks) {
  return PRIORITY_GROUPS.map((group) => {
    const tasks = dayTasks.filter((task) => task.category === group.category);
    const completedTasks = tasks.filter(isTaskCompleted).length;
    const delegatedTasks = tasks.filter((task) => task.isDelegated).length;
    const canDelegateTasks = tasks.filter((task) => task.canDelegate || task.isDelegated).length;
    const cannotDelegateTasks = Math.max(tasks.length - canDelegateTasks, 0);

    return {
      ...group,
      className: getTaskPriorityClass(group),
      totalTasks: tasks.length,
      completedTasks,
      delegatedTasks,
      cannotDelegateTasks,
      progressPercent: getPercent(completedTasks, tasks.length)
    };
  });
}

function getDayTaskIntervals(tasks, date) {
  return tasks
    .filter((task) => task.date === date && isScheduledTask(task))
    .map((task) => {
      const start = timeToMinutes(task.startTime);
      const duration = Number(task.duration);

      if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) {
        return null;
      }

      return {
        start: Math.max(start, CALENDAR_START_MINUTES),
        end: Math.min(start + duration, CALENDAR_END_MINUTES),
        duration
      };
    })
    .filter((interval) => interval && interval.start < interval.end)
    .sort((first, second) => first.start - second.start);
}

function getSystemIntervals(date) {
  return getSystemBlocksForDate(date)
    .map((block) => {
      const start = timeToMinutes(block.startTime);
      const duration = Number(block.duration);

      if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) {
        return null;
      }

      return {
        start,
        end: start + duration,
        duration
      };
    })
    .filter(Boolean)
    .sort((first, second) => first.start - second.start);
}

function mergeIntervals(intervals) {
  const sortedIntervals = intervals
    .filter((interval) => interval.start < interval.end)
    .sort((first, second) => first.start - second.start);
  const mergedIntervals = [];

  sortedIntervals.forEach((interval) => {
    const lastInterval = mergedIntervals[mergedIntervals.length - 1];

    if (!lastInterval || interval.start > lastInterval.end) {
      mergedIntervals.push({
        start: interval.start,
        end: interval.end
      });
      return;
    }

    lastInterval.end = Math.max(lastInterval.end, interval.end);
  });

  return mergedIntervals;
}

function findFreeWindows(busyIntervals) {
  const freeWindows = [];
  let cursor = CALENDAR_START_MINUTES;

  busyIntervals.forEach((interval) => {
    const start = Math.max(interval.start, CALENDAR_START_MINUTES);
    const end = Math.min(interval.end, CALENDAR_END_MINUTES);

    if (start > cursor) {
      freeWindows.push({
        start: cursor,
        end: start
      });
    }

    cursor = Math.max(cursor, end);
  });

  if (cursor < CALENDAR_END_MINUTES) {
    freeWindows.push({
      start: cursor,
      end: CALENDAR_END_MINUTES
    });
  }

  return freeWindows;
}

function getRecoveryRecommendations(taskIntervals, systemIntervals) {
  const recommendations = getBaseRecommendations(systemIntervals);
  const workBlocks = mergeIntervals(taskIntervals);

  workBlocks.forEach((block) => {
    if (block.end - block.start > LONG_WORK_THRESHOLD_MINUTES) {
      recommendations.push({
        title: `Перерыв: ${minutesToTime(block.end)}-${minutesToTime(block.end + RECOVERY_MINUTES)}`,
        text: `С ${minutesToTime(block.start)} до ${minutesToTime(block.end)} нет перерыва. Добавьте ${RECOVERY_MINUTES} минут восстановления`,
        type: "break"
      });
    }
  });

  return recommendations;
}

function getBaseRecommendations(systemIntervals) {
  const lunchInterval = systemIntervals.find((interval) => interval.start === timeToMinutes("13:00"));

  return [
    {
      title: lunchInterval ? `Еда: ${minutesToTime(lunchInterval.start)}-${minutesToTime(lunchInterval.end)}` : "Еда: 13:00-13:30",
      text: "Поставьте паузу на нормальный прием пищи без параллельных задач.",
      type: "food"
    },
    {
      title: "Вода: каждый час",
      text: "Держите воду рядом и делайте несколько глотков между задачами.",
      type: "water"
    },
    {
      title: "Гимнастика: 11:30-11:35",
      text: "Разомните шею, плечи и спину после длительной работы за экраном.",
      type: "exercise"
    },
    {
      title: "Перерыв: 15:00-15:15",
      text: "15 минут без входящих сообщений: дыхание, прогулка или тишина.",
      type: "break"
    }
  ];
}

function getWorkloadLevel(loadPercent) {
  if (loadPercent <= 60) {
    return {
      label: "Комфортно",
      className: "analytics-level-comfort"
    };
  }

  if (loadPercent <= 80) {
    return {
      label: "Нормально",
      className: "analytics-level-normal"
    };
  }

  if (loadPercent <= 95) {
    return {
      label: "Риск",
      className: "analytics-level-risk"
    };
  }

  return {
    label: "Перегружено",
    className: "analytics-level-overloaded"
  };
}

function renderFreeWindows(items) {
  analyticsFreeWindows.innerHTML = "";

  if (!items.length) {
    const listItem = document.createElement("li");
    listItem.className = "free-window-chip";
    listItem.textContent = "Свободных окон нет";
    analyticsFreeWindows.append(listItem);
    return;
  }

  items.forEach((item) => {
    const listItem = document.createElement("li");
    listItem.className = "free-window-chip";
    listItem.textContent = item;
    analyticsFreeWindows.append(listItem);
  });
}

function renderPriorityProgress(priorityStats) {
  analyticsPriorityProgress.innerHTML = "";

  priorityStats.forEach((stat) => {
    const card = document.createElement("article");
    card.className = `priority-progress-card ${stat.className}`;

    const title = document.createElement("h5");
    title.textContent = stat.title;

    const percent = document.createElement("div");
    percent.className = "priority-progress-percent";
    percent.textContent = `${stat.progressPercent}%`;

    const track = document.createElement("div");
    track.className = "progress-track";

    const fill = document.createElement("div");
    fill.className = "progress-fill";
    setProgressBar(fill, stat.progressPercent);
    track.append(fill);

    const meta = document.createElement("div");
    meta.className = "priority-progress-meta";
    meta.textContent = `${stat.completedTasks} из ${stat.totalTasks} выполнено`;

    const delegation = document.createElement("div");
    delegation.className = "priority-progress-meta";
    delegation.textContent = `Делегировано: ${stat.delegatedTasks}; нельзя: ${stat.cannotDelegateTasks}`;

    card.append(title, percent, track, meta, delegation);
    analyticsPriorityProgress.append(card);
  });
}

function renderRecommendationCards(recommendations) {
  analyticsRecommendations.innerHTML = "";

  recommendations.forEach((recommendation) => {
    const card = document.createElement("article");
    card.className = `recommendation-card recommendation-card-${recommendation.type}`;

    const title = document.createElement("h5");
    title.textContent = recommendation.title;

    const text = document.createElement("p");
    text.textContent = recommendation.text;

    card.append(title, text);
    analyticsRecommendations.append(card);
  });
}

function formatFreeWindowsCount(count) {
  if (count === 1) {
    return "1 свободное окно";
  }

  if (count > 1 && count < 5) {
    return `${count} свободных окна`;
  }

  return `${count} свободных окон`;
}

function formatTasksCount(count) {
  if (count === 1) {
    return "1 задача за день";
  }

  if (count > 1 && count < 5) {
    return `${count} задачи за день`;
  }

  return `${count} задач за день`;
}

function getPercent(part, total) {
  if (!total) {
    return 0;
  }

  return Math.round(part / total * 100);
}

function setProgressBar(element, percent) {
  const safePercent = Math.min(Math.max(Number(percent) || 0, 0), 100);
  element.style.setProperty("--progress-value", `${safePercent}%`);
}

function selectAnalyticsDate(date) {
  state.selectedDate = date;
  if (!isDateInCurrentWeek(date)) {
    state.weekStartDate = formatDateKey(getWeekStartDate(parseDateKey(date) || new Date()));
  }
  analyticsDateInput.value = date;
  renderApp();
}

function toggleTaskCompletion(taskId, isCompleted) {
  const tasks = getTasks();
  const now = new Date();
  const updatedTasks = tasks.map((task) => {
    if (task.id !== taskId) {
      return task;
    }

    return {
      ...task,
      status: isCompleted ? STATUS_DONE : getOpenTaskStatus(task, now),
      completedAt: isCompleted ? now.toISOString() : null,
      updatedAt: now.toISOString()
    };
  });

  saveTasks(updatedTasks);
  renderApp();
}

function updateOverdueStatuses() {
  const tasks = getTasks();
  const now = new Date();
  let hasChanges = false;

  const updatedTasks = tasks.map((task) => {
    if (isTaskCompleted(task) || !isScheduledTask(task)) {
      return task;
    }

    const nextStatus = getOpenTaskStatus(task, now);

    if (task.status === nextStatus) {
      return task;
    }

    hasChanges = true;

    return {
      ...task,
      status: nextStatus,
      updatedAt: now.toISOString()
    };
  });

  if (hasChanges) {
    saveTasks(updatedTasks);
  }
}

function carryForwardUnfinishedTasks() {
  const tasks = getTasks();
  const todayKey = formatDateKey(new Date());
  const now = new Date().toISOString();
  let hasChanges = false;

  const updatedTasks = tasks.map((task) => {
    if (isTaskCompleted(task) || !isScheduledTask(task) || task.date >= todayKey) {
      return task;
    }

    let taskDate = parseDateKey(task.date);

    if (!taskDate) {
      return task;
    }

    let movedDays = 0;

    while (formatDateKey(taskDate) < todayKey) {
      taskDate = addDays(taskDate, 1);
      movedDays += 1;
    }

    hasChanges = true;

    return {
      ...task,
      date: formatDateKey(taskDate),
      status: STATUS_PLANNED,
      movedCount: Number(task.movedCount || 0) + movedDays,
      updatedAt: now
    };
  });

  if (hasChanges) {
    saveTasks(updatedTasks);
  }
}

function getOpenTaskStatus(task, now = new Date()) {
  if (!isScheduledTask(task)) {
    return STATUS_NEW;
  }

  return isTaskOverdue(task, now) ? STATUS_OVERDUE : STATUS_PLANNED;
}

function isTaskOverdue(task, now = new Date()) {
  const endDate = getTaskEndDate(task);

  if (!endDate) {
    return false;
  }

  return now.getTime() > endDate.getTime();
}

function getTaskEndDate(task) {
  const dateParts = String(task.date || "").split("-").map(Number);
  const startMinutes = timeToMinutes(task.startTime);
  const duration = Number(task.duration);

  if (dateParts.length !== 3 || dateParts.some((part) => !Number.isFinite(part))) {
    return null;
  }

  if (!Number.isFinite(startMinutes) || !Number.isFinite(duration) || duration <= 0) {
    return null;
  }

  const [year, month, day] = dateParts;
  const endDate = new Date(year, month - 1, day, 0, 0, 0, 0);
  endDate.setMinutes(startMinutes + duration);

  return endDate;
}

function setCalendarBlockPosition(element, startMinutes, duration) {
  const safeDuration = Number(duration);
  const durationMinutes = Number.isFinite(safeDuration) && safeDuration > 0 ? safeDuration : CALENDAR_STEP_MINUTES;
  const startOffset = startMinutes - CALENDAR_START_MINUTES;
  const top = startOffset / CALENDAR_STEP_MINUTES * CALENDAR_SLOT_HEIGHT;
  const height = Math.max(durationMinutes / CALENDAR_STEP_MINUTES * CALENDAR_SLOT_HEIGHT, CALENDAR_SLOT_HEIGHT);

  element.style.setProperty("--calendar-block-top", `${top}px`);
  element.style.setProperty("--calendar-block-height", `${height}px`);
  element.style.top = "var(--calendar-block-top)";
  element.style.height = "var(--calendar-block-height)";
}

function createTimeSlots() {
  const slots = [];

  for (let minutes = CALENDAR_START_MINUTES; minutes < CALENDAR_END_MINUTES; minutes += CALENDAR_STEP_MINUTES) {
    slots.push({
      minutes,
      label: minutesToTime(minutes)
    });
  }

  return slots;
}

function getCurrentWeekDays() {
  const monday = parseDateKey(state.weekStartDate) || getWeekStartDate(new Date());

  return Array.from({ length: 7 }, (_, index) => {
    return new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
  });
}

function getWeekStartDate(date) {
  const dayOfWeek = date.getDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + mondayOffset);
}

function shiftWeek(direction) {
  const weekStart = parseDateKey(state.weekStartDate) || getWeekStartDate(new Date());
  const selectedDate = parseDateKey(state.selectedDate) || new Date();
  const nextWeekStart = addDays(weekStart, direction * 7);
  const nextSelectedDate = addDays(selectedDate, direction * 7);

  state.weekStartDate = formatDateKey(nextWeekStart);
  state.selectedDate = formatDateKey(nextSelectedDate);
  renderApp();
}

function renderWeekRange(weekDays) {
  const firstDay = weekDays[0];
  const lastDay = weekDays[weekDays.length - 1];

  weekRange.textContent = `${formatDayLabel(firstDay)}-${formatDayLabel(lastDay)}`;
}

function isDateInCurrentWeek(date) {
  const targetDate = parseDateKey(date);
  const weekStart = parseDateKey(state.weekStartDate);

  if (!targetDate || !weekStart) {
    return false;
  }

  const weekEnd = addDays(weekStart, 6);

  return targetDate >= weekStart && targetDate <= weekEnd;
}

function parseDateKey(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);

  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }

  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDayLabel(date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");

  return `${day}.${month}`;
}

function minutesToTime(minutes) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  const restMinutes = String(minutes % 60).padStart(2, "0");

  return `${hours}:${restMinutes}`;
}

function timeToMinutes(time) {
  if (!time || !time.includes(":")) {
    return Number.NaN;
  }

  const [hours, minutes] = time.split(":").map(Number);

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return Number.NaN;
  }

  return hours * 60 + minutes;
}

function isSystemBlockTime(date, minutes) {
  return getSystemBlocksForDate(date).some((block) => {
    const start = timeToMinutes(block.startTime);
    const end = start + block.duration;

    return minutes >= start && minutes < end;
  });
}

function cacheDomElements() {
  modal = document.getElementById("task-modal");
  taskForm = document.getElementById("task-form");
  modalTitle = document.getElementById("task-modal-title");
  deleteTaskButton = document.getElementById("delete-task-button");
  copyTaskButton = document.getElementById("copy-task-button");
  taskMoveWarning = document.getElementById("task-move-warning");
  weekCalendar = document.getElementById("week-calendar");
  analyticsDateInput = document.getElementById("analytics-date");
  analyticsLoad = document.getElementById("analytics-load");
  analyticsLoadBar = document.getElementById("analytics-load-bar");
  analyticsLevel = document.getElementById("analytics-level");
  analyticsProgress = document.getElementById("analytics-progress");
  analyticsProgressBar = document.getElementById("analytics-progress-bar");
  analyticsFreeWindows = document.getElementById("analytics-free-windows");
  analyticsFreeCount = document.getElementById("analytics-free-count");
  analyticsPriorityProgress = document.getElementById("analytics-priority-progress");
  analyticsPriorityTotal = document.getElementById("analytics-priority-total");
  analyticsRecommendations = document.getElementById("analytics-recommendations");
  analyticsLoadNote = document.getElementById("analytics-load-note");
  prevWeekButton = document.getElementById("prev-week-button");
  nextWeekButton = document.getElementById("next-week-button");
  weekRange = document.getElementById("week-range");
}

function initAnalyticsDate() {
  const today = new Date();

  state.selectedDate = formatDateKey(today);
  state.weekStartDate = formatDateKey(getWeekStartDate(today));
  analyticsDateInput.value = state.selectedDate;
}

function resetTaskForm() {
  taskForm.reset();
  taskForm.elements.id.value = "";
  taskForm.elements.category.value = "important-urgent";
  taskForm.elements.duration.value = 15;
  taskForm.elements.repeatRule.value = "none";
  taskForm.elements.repeatUntil.value = "";
  taskForm.elements.isDelegated.value = "false";
  taskMoveWarning.hidden = true;
}

function openModal() {
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  taskForm.elements.title.focus();
}

function closeModal() {
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  state.editingTaskId = null;
  resetTaskForm();
}

function openNewTaskModal(defaults = {}) {
  state.editingTaskId = null;
  modalTitle.textContent = "Новая задача";
  deleteTaskButton.classList.remove("is-visible");
  copyTaskButton.classList.remove("is-visible");
  resetTaskForm();
  taskForm.elements.date.value = defaults.date || "";
  taskForm.elements.startTime.value = defaults.startTime || "";
  openModal();
}

function openEditTaskModal(taskId) {
  const task = getTasks().find((item) => item.id === taskId);

  if (!task) {
    return;
  }

  state.editingTaskId = task.id;
  modalTitle.textContent = "Редактирование задачи";
  deleteTaskButton.classList.add("is-visible");
  copyTaskButton.classList.add("is-visible");
  fillTaskForm(task);
  openModal();
}

function openCopyTaskModal(task) {
  state.editingTaskId = null;
  modalTitle.textContent = "Копия задачи";
  deleteTaskButton.classList.remove("is-visible");
  copyTaskButton.classList.remove("is-visible");
  fillTaskForm({
    ...task,
    id: "",
    title: `Копия: ${task.title || "Без названия"}`,
    status: getTaskStatus(task.date, task.startTime),
    repeatRule: "none",
    repeatUntil: "",
    movedCount: 0
  });
  taskForm.elements.id.value = "";
  taskMoveWarning.hidden = true;
  openModal();
}

function copyTaskById(taskId) {
  const task = getTasks().find((item) => item.id === taskId);

  if (!task) {
    return;
  }

  openCopyTaskModal(task);
}

function fillTaskForm(task) {
  taskForm.elements.id.value = task.id;
  taskForm.elements.title.value = task.title || "";
  taskForm.elements.description.value = task.description || "";
  taskForm.elements.category.value = task.category || "important-urgent";
  taskForm.elements.duration.value = task.duration || 15;
  taskForm.elements.date.value = task.date || "";
  taskForm.elements.startTime.value = task.startTime || "";
  taskForm.elements.repeatRule.value = task.repeatRule || "none";
  taskForm.elements.repeatUntil.value = task.repeatUntil || "";
  taskForm.elements.isDelegated.value = task.isDelegated ? "true" : "false";
  taskForm.elements.delegateTo.value = task.delegateTo || "";
  taskForm.elements.comment.value = task.comment || "";
  taskMoveWarning.hidden = Number(task.movedCount || 0) < 3;
}

function readTaskForm() {
  const isDelegated = taskForm.elements.isDelegated.value === "true";
  const date = taskForm.elements.date.value;
  const startTime = taskForm.elements.startTime.value;

  return {
    title: taskForm.elements.title.value.trim(),
    description: taskForm.elements.description.value.trim(),
    category: taskForm.elements.category.value,
    duration: Number(taskForm.elements.duration.value),
    date,
    startTime,
    status: getTaskStatus(date, startTime),
    repeatRule: taskForm.elements.repeatRule.value,
    repeatUntil: taskForm.elements.repeatUntil.value,
    canDelegate: isDelegated,
    isDelegated,
    delegateTo: isDelegated ? taskForm.elements.delegateTo.value.trim() : "",
    controlDate: "",
    comment: taskForm.elements.comment.value.trim()
  };
}

function createRecurringTasks(baseTask, existingTasks) {
  if (baseTask.repeatRule === "none" || !baseTask.date || !baseTask.startTime || !baseTask.repeatUntil) {
    return {
      tasks: [],
      skippedCount: 0
    };
  }

  const repeatUntil = parseDateKey(baseTask.repeatUntil);
  let nextDate = getNextRepeatDate(parseDateKey(baseTask.date), baseTask.repeatRule);
  const generatedTasks = [];
  let skippedCount = 0;

  if (!repeatUntil || !nextDate) {
    return {
      tasks: [],
      skippedCount: 0
    };
  }

  while (nextDate <= repeatUntil) {
    const date = formatDateKey(nextDate);
    const candidate = {
      ...baseTask,
      id: generateTaskId(),
      date,
      status: STATUS_PLANNED,
      movedCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null
    };

    if (canPlaceTask([...existingTasks, baseTask, ...generatedTasks], candidate, date, candidate.startTime)) {
      generatedTasks.push(candidate);
    } else {
      skippedCount += 1;
    }

    nextDate = getNextRepeatDate(nextDate, baseTask.repeatRule);
  }

  return {
    tasks: generatedTasks,
    skippedCount
  };
}

function getNextRepeatDate(date, repeatRule) {
  if (!date) {
    return null;
  }

  if (repeatRule === "daily") {
    return addDays(date, 1);
  }

  if (repeatRule === "weekdays") {
    let nextDate = addDays(date, 1);

    while (nextDate.getDay() === 0 || nextDate.getDay() === 6) {
      nextDate = addDays(nextDate, 1);
    }

    return nextDate;
  }

  if (repeatRule === "weekly") {
    return addDays(date, 7);
  }

  if (repeatRule === "monthly") {
    return new Date(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  return null;
}

function isTaskFormValid() {
  const duration = Number(taskForm.elements.duration.value);
  const repeatRule = taskForm.elements.repeatRule.value;

  if (!taskForm.elements.title.value.trim()) {
    taskForm.elements.title.setCustomValidity("Введите название задачи");
  } else {
    taskForm.elements.title.setCustomValidity("");
  }

  if (!Number.isFinite(duration) || duration < 15) {
    taskForm.elements.duration.setCustomValidity("Минимальная длительность - 15 минут");
  } else {
    taskForm.elements.duration.setCustomValidity("");
  }

  if (repeatRule !== "none" && (!taskForm.elements.date.value || !taskForm.elements.startTime.value || !taskForm.elements.repeatUntil.value)) {
    taskForm.elements.repeatUntil.setCustomValidity("Для повтора нужны дата, время и дата окончания");
  } else {
    taskForm.elements.repeatUntil.setCustomValidity("");
  }

  return taskForm.checkValidity();
}

function handleTaskSubmit(event) {
  event.preventDefault();

  if (!isTaskFormValid()) {
    taskForm.reportValidity();
    return;
  }

  const tasks = getTasks();
  const formTask = readTaskForm();
  const now = new Date().toISOString();

  if (state.editingTaskId) {
    const taskIndex = tasks.findIndex((task) => task.id === state.editingTaskId);

    if (taskIndex === -1) {
      return;
    }

    tasks[taskIndex] = {
      ...tasks[taskIndex],
      ...formTask,
      status: isTaskCompleted(tasks[taskIndex]) ? STATUS_DONE : formTask.status,
      updatedAt: now
    };
  } else {
    const taskId = generateTaskId();
    const seriesId = formTask.repeatRule !== "none" ? generateTaskId() : "";
    const newTask = {
      id: taskId,
      ...formTask,
      seriesId,
      movedCount: 0,
      createdAt: now,
      updatedAt: now,
      completedAt: null
    };
    const recurringResult = createRecurringTasks(newTask, tasks);

    tasks.push(newTask, ...recurringResult.tasks);

    if (recurringResult.skippedCount > 0) {
      alert(`Часть повторов не создана: ${recurringResult.skippedCount} слотов занято`);
    }
  }

  saveTasks(tasks);
  renderApp();
  closeModal();
}

function deleteCurrentTask() {
  if (!state.editingTaskId) {
    return;
  }

  deleteTaskById(state.editingTaskId);
  closeModal();
}

function deleteTaskById(taskId) {
  const tasks = getTasks().filter((task) => task.id !== taskId);
  saveTasks(tasks);
  renderApp();
}

function bindEvents() {
  document.querySelector(".new-task-button").addEventListener("click", openNewTaskModal);
  taskForm.addEventListener("submit", handleTaskSubmit);
  deleteTaskButton.addEventListener("click", deleteCurrentTask);
  copyTaskButton.addEventListener("click", () => {
    if (state.editingTaskId) {
      copyTaskById(state.editingTaskId);
    }
  });
  prevWeekButton.addEventListener("click", () => {
    shiftWeek(-1);
  });
  nextWeekButton.addEventListener("click", () => {
    shiftWeek(1);
  });
  analyticsDateInput.addEventListener("change", () => {
    selectAnalyticsDate(analyticsDateInput.value || formatDateKey(new Date()));
  });

  modal.querySelectorAll("[data-modal-close]").forEach((element) => {
    element.addEventListener("click", closeModal);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal.classList.contains("is-open")) {
      closeModal();
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  cacheDomElements();
  initAnalyticsDate();
  initTasksStorage();
  carryForwardUnfinishedTasks();
  bindEvents();
  renderApp();
});
