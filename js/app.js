/*
  app.js — the only file that touches Storage and decides when to re-render.
  Keeps state in memory (subjects, tasks) and treats localStorage as the
  save target, not the live source of truth during a session.

  Also manages settings (theme, accent, font size, preferences) and
  applies them to <html> data attributes on load.
*/

// ---------- Default settings ----------
const DEFAULT_SETTINGS = {
  theme: 'auto',       // 'light' | 'dark' | 'auto'
  accent: 'pink',      // 'pink' | 'blue' | 'green' | 'purple' | 'orange' | 'teal'
  fontSize: 'medium',  // 'small' | 'medium' | 'large'
  defaultPriority: 'med',
  showCompleted: true,
  sortBy: 'deadline',  // 'deadline' | 'priority' | 'created' | 'title'
  backupReminder: 'off'  // 'off' | '7' | '30'
};

function getSettings() {
  const meta = Storage.getMeta();
  return { ...DEFAULT_SETTINGS, ...(meta.settings || {}) };
}

function saveSettings(settings) {
  const meta = Storage.getMeta();
  meta.settings = settings;
  Storage.saveMeta(meta);
}

function applySettings(settings) {
  const html = document.documentElement;

  // Accent
  html.dataset.accent = settings.accent;

  // Dark mode
  if (settings.theme === 'auto') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    html.dataset.theme = prefersDark ? 'dark' : 'light';
  } else {
    html.dataset.theme = settings.theme;
  }

  // Font size
  html.dataset.font = settings.fontSize;

  // Update theme-color meta
  const colors = {
    pink: '#F2799E', blue: '#5FA8D3', green: '#6FAE81',
    purple: '#B18AE0', orange: '#E3A23F', teal: '#4DB6A9'
  };
  document.querySelector('meta[name="theme-color"]').content = colors[settings.accent] || '#F2799E';
}

// ---------- App state ----------
let state = {
  subjects: [],
  tasks: [],
  currentView: "dashboard",
  activeSubjectId: null,
  activeTaskId: null,
  pendingParsedLines: [],
  focusMode: false,
  calendarYear: new Date().getFullYear(),
  calendarMonth: new Date().getMonth(),
  calendarSelectedDate: new Date(),
  calendarView: "month", // "month" | "week"
  batchMode: false,
  batchSelected: new Set(),
  recentSearches: JSON.parse(localStorage.getItem("pstracker_recentSearches") || "[]"),
  draggedTaskId: null
};

function loadState() {
  state.subjects = Storage.getSubjects();
  state.tasks = Storage.getTasks();
}

function rerender() {
  updateGreeting();
  renderDashboard(state.tasks, state.subjects);
  if (state.focusMode) renderFocusList(state.tasks, state.subjects);
  if (state.currentView === "subject" && state.activeSubjectId) {
    const subject = subjectById(state.subjects, state.activeSubjectId);
    if (subject) renderSubjectDetail(subject, state.tasks);
  }
  if (state.currentView === "search") {
    renderSearchResults(document.getElementById("searchInput").value, state.tasks, state.subjects);
  }
  if (state.currentView === "calendar") {
    renderCalendar(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
    renderCalendarDay(state.calendarSelectedDate, state.tasks, state.subjects);
  }
}

// ---------- View switching ----------
function showView(view) {
  state.currentView = view;
  document.getElementById("view-dashboard").hidden = view !== "dashboard";
  document.getElementById("view-subject").hidden = view !== "subject";
  document.getElementById("view-taskDetail").hidden = view !== "taskDetail";
  document.getElementById("view-search").hidden = view !== "search";
  document.getElementById("view-calendar").hidden = view !== "calendar";
  document.getElementById("view-settings").hidden = view !== "settings";
  document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view || (view === "subject" && btn.dataset.view === "dashboard") || (view === "taskDetail" && btn.dataset.view === "dashboard"));
  });
  if (view === "calendar") {
    if (state.calendarView === "week") {
      renderCalendarWeek(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
    } else {
      renderCalendar(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
    }
    renderCalendarDay(state.calendarSelectedDate, state.tasks, state.subjects);
  }
  if (view === "search") {
    document.getElementById("searchInput").focus();
    renderSearchResults(document.getElementById("searchInput").value, state.tasks, state.subjects);
    renderRecentSearches(state.recentSearches);
  }
}

function openSubjectDetail(subjectId) {
  state.activeSubjectId = subjectId;
  const subject = subjectById(state.subjects, subjectId);
  if (!subject) return;
  renderSubjectDetail(subject, state.tasks);
  showView("subject");
}

// ---------- Task detail view ----------
function openTaskDetail(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  state.activeTaskId = taskId;
  renderTaskDetail(task, state.subjects);
  showView("taskDetail");
}

function renderTaskDetail(task, subjects) {
  document.getElementById("taskDetailTitle").textContent = task.title;
  document.getElementById("taskDetailTitle").className = "task-detail-title" + (task.status === "done" ? " done" : "");

  const subject = subjectById(subjects, task.subjectId);
  const metaHtml = [];
  if (subject) {
    metaHtml.push(`<span class="task-detail-meta-item"><span class="subject-tag" style="background:${subject.colorAccent}">${escapeHTML(subject.name)}</span></span>`);
  }
  metaHtml.push(`<span class="task-detail-meta-item"><span class="priority-dot ${task.priority}"></span> ${task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}</span>`);
  if (task.deadline) {
    metaHtml.push(`<span class="task-detail-meta-item">${Icons.get('calendar', { size: 14 })} ${formatDate(task.deadline)}</span>`);
  }
  if (task.estimateMinutes) {
    metaHtml.push(`<span class="task-detail-meta-item">${Icons.get('focus', { size: 14 })} ${formatEstimate(task.estimateMinutes)}</span>`);
  }
  if (task.recurrence) {
    metaHtml.push(`<span class="task-detail-meta-item">${Icons.get('repeat', { size: 14 })} ${task.recurrence.freq}</span>`);
  }
  document.getElementById("taskDetailMeta").innerHTML = metaHtml.join("");

  const notesEl = document.getElementById("taskDetailNotes");
  if (task.notes) {
    notesEl.textContent = task.notes;
    notesEl.hidden = false;
  } else {
    notesEl.hidden = true;
  }

  document.getElementById("taskDetailToggleText").textContent = task.status === "done" ? "Mark pending" : "Mark done";

  renderSubtasks(task);
}

function renderSubtasks(task) {
  const list = document.getElementById("subtaskList");
  const progress = document.getElementById("subtaskProgress");
  const subtasks = task.subtasks || [];

  list.innerHTML = "";
  if (subtasks.length === 0) {
    progress.textContent = "";
    return;
  }

  const doneCount = subtasks.filter(s => s.done).length;
  progress.textContent = `${doneCount}/${subtasks.length}`;

  subtasks.forEach((st, idx) => {
    const li = document.createElement("li");
    li.className = "subtask-item";
    li.innerHTML = `
      <button class="subtask-check ${st.done ? 'done' : ''}" data-idx="${idx}">
        ${Icons.get('check', { size: 10, color: '#fff' })}
      </button>
      <span class="subtask-text ${st.done ? 'done' : ''}">${escapeHTML(st.text)}</span>
      <button class="subtask-delete" data-idx="${idx}">
        ${Icons.get('close', { size: 14 })}
      </button>
    `;
    list.appendChild(li);
  });
}

function toggleSubtask(idx) {
  const task = state.tasks.find((t) => t.id === state.activeTaskId);
  if (!task || !task.subtasks || !task.subtasks[idx]) return;
  task.subtasks[idx].done = !task.subtasks[idx].done;
  Storage.updateTask(task.id, { subtasks: task.subtasks });
  loadState();
  renderSubtasks(task);
}

function deleteSubtask(idx) {
  const task = state.tasks.find((t) => t.id === state.activeTaskId);
  if (!task || !task.subtasks) return;
  task.subtasks.splice(idx, 1);
  Storage.updateTask(task.id, { subtasks: task.subtasks });
  loadState();
  renderSubtasks(task);
}

function addSubtask() {
  const input = document.getElementById("subtaskInput");
  const text = input.value.trim();
  if (!text) {
    input.classList.add("invalid");
    input.focus();
    setTimeout(() => input.classList.remove("invalid"), 1500);
    return;
  }
  const task = state.tasks.find((t) => t.id === state.activeTaskId);
  if (!task) return;
  if (!task.subtasks) task.subtasks = [];
  task.subtasks.push({ text, done: false });
  Storage.updateTask(task.id, { subtasks: task.subtasks });
  loadState();
  input.value = "";
  renderSubtasks(task);
}

// ---------- Reschedule task (drag to calendar) ----------
window.rescheduleTask = function(taskId, newDateISO) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  Storage.updateTask(taskId, { deadline: new Date(newDateISO).toISOString() });
  loadState();
  rerender();
  showToast("Task rescheduled", () => {
    Storage.updateTask(taskId, { deadline: task.deadline });
    loadState();
    rerender();
  });
};

// ---------- Modal helpers ----------
function openModal(id) {
  document.getElementById("modalOverlay").hidden = false;
  document.querySelectorAll(".modal").forEach((m) => (m.hidden = m.id !== id));
}
function closeModal() {
  document.getElementById("modalOverlay").hidden = true;
}

// ---------- Toast / undo ----------
let toastTimer = null;
function showToast(message, undoFn) {
  clearTimeout(toastTimer);
  const toast = document.getElementById("toast");
  document.getElementById("toastMessage").textContent = message;
  const undoBtn = document.getElementById("toastUndo");
  undoBtn.hidden = !undoFn;
  undoBtn.onclick = () => {
    if (undoFn) undoFn();
    toast.hidden = true;
    rerender();
  };
  toast.hidden = false;
  toastTimer = setTimeout(() => (toast.hidden = true), 6000);
}

// ---------- Recurrence ----------
function computeNextDate(deadlineISO, freq) {
  const d = new Date(deadlineISO);
  if (freq === "daily") d.setDate(d.getDate() + 1);
  else if (freq === "weekly") d.setDate(d.getDate() + 7);
  else if (freq === "monthly") d.setMonth(d.getMonth() + 1);
  return d;
}

function maybeGenerateNextOccurrence(task) {
  if (!task.recurrence || !task.deadline) return;
  const next = computeNextDate(task.deadline, task.recurrence.freq);
  if (task.recurrenceUntil && next > new Date(task.recurrenceUntil)) return;
  Storage.addTask({
    id: uid(),
    subjectId: task.subjectId,
    title: task.title,
    notes: task.notes || "",
    deadline: next.toISOString(),
    priority: task.priority,
    estimateMinutes: task.estimateMinutes || null,
    recurrence: task.recurrence,
    recurrenceUntil: task.recurrenceUntil || null,
    status: "pending",
    createdAt: new Date().toISOString(),
    completedAt: null
  });
}

// ---------- Task actions ----------
function toggleTaskDone(taskId) {
  if (state.batchMode) {
    toggleBatchSelect(taskId);
    return;
  }
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const prevStatus = task.status;
  const newStatus = prevStatus === "done" ? "pending" : "done";
  Storage.updateTask(taskId, { status: newStatus, completedAt: newStatus === "done" ? new Date().toISOString() : null });
  if (newStatus === "done" && prevStatus !== "done") maybeGenerateNextOccurrence(task);
  loadState();
  rerender();
  if (newStatus === "done") {
    showToast(
      task.recurrence ? "Task completed — next one scheduled" : "Task completed",
      () => { Storage.updateTask(taskId, { status: prevStatus, completedAt: null }); loadState(); }
    );
  }
}

function deleteTaskWithUndo(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  Storage.deleteTask(taskId);
  loadState();
  rerender();
  showToast("Task deleted", () => {
    Storage.addTask(task);
    loadState();
  });
}

// ---------- Batch mode ----------
function enterBatchMode() {
  state.batchMode = true;
  state.batchSelected = new Set();
  document.getElementById("batchBar").hidden = false;
  document.querySelectorAll(".task-row").forEach((row) => row.classList.add("batch-mode"));
  updateBatchUI();
}

function exitBatchMode() {
  state.batchMode = false;
  state.batchSelected = new Set();
  document.getElementById("batchBar").hidden = true;
  document.querySelectorAll(".task-row").forEach((row) => {
    row.classList.remove("batch-mode", "batch-selected");
  });
  updateBatchUI();
}

function toggleBatchSelect(taskId) {
  if (state.batchSelected.has(taskId)) {
    state.batchSelected.delete(taskId);
  } else {
    state.batchSelected.add(taskId);
  }
  const row = document.querySelector(`.task-row[data-task-id="${taskId}"]`);
  if (row) row.classList.toggle("batch-selected", state.batchSelected.has(taskId));
  updateBatchUI();
}

function updateBatchUI() {
  const count = state.batchSelected.size;
  document.getElementById("batchCount").textContent = count === 0 ? "0 selected" : `${count} selected`;
}

function batchComplete() {
  state.batchSelected.forEach((taskId) => {
    const task = state.tasks.find((t) => t.id === taskId);
    if (task && task.status !== "done") {
      Storage.updateTask(taskId, { status: "done", completedAt: new Date().toISOString() });
      if (task.recurrence) maybeGenerateNextOccurrence(task);
    }
  });
  const count = state.batchSelected.size;
  exitBatchMode();
  loadState();
  rerender();
  showToast(`${count} task${count !== 1 ? 's' : ''} completed`, null);
}

function batchDelete() {
  const ids = [...state.batchSelected];
  const taskCopies = ids.map((id) => state.tasks.find((t) => t.id === id)).filter(Boolean);
  ids.forEach((id) => Storage.deleteTask(id));
  exitBatchMode();
  loadState();
  rerender();
  showToast(`${ids.length} task${ids.length !== 1 ? 's' : ''} deleted`, () => {
    taskCopies.forEach((t) => Storage.addTask(t));
    loadState();
  });
}

// ---------- Swipe gestures ----------
let swipeStartX = 0;
let swipeStartY = 0;
let swipeCurrentRow = null;
let swipeDelta = 0;

function initSwipeGestures(container) {
  if (!container) return;
  container.addEventListener("touchstart", (e) => {
    if (state.batchMode) return;
    if (e.target.closest(".drag-handle")) return;
    const row = e.target.closest(".task-row");
    if (!row) return;
    const touch = e.touches[0];
    swipeStartX = touch.clientX;
    swipeStartY = touch.clientY;
    swipeCurrentRow = row;
    swipeDelta = 0;
    row.classList.add("swiping");
  }, { passive: true });

  container.addEventListener("touchmove", (e) => {
    if (!swipeCurrentRow) return;
    const touch = e.touches[0];
    const dx = touch.clientX - swipeStartX;
    const dy = touch.clientY - swipeStartY;
    // If vertical scroll is dominant, cancel swipe
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dx) < 15) {
      swipeCurrentRow.classList.remove("swiping");
      swipeCurrentRow = null;
      return;
    }
    e.preventDefault();
    swipeDelta = dx;
    const clamped = Math.max(-100, Math.min(100, dx));
    swipeCurrentRow.style.transform = `translateX(${clamped}px)`;
    // Show/hide swipe action indicators
    let actionLeft = swipeCurrentRow.querySelector(".swipe-action.swipe-right");
    let actionRight = swipeCurrentRow.querySelector(".swipe-action.swipe-left");
    if (!actionLeft) {
      actionLeft = document.createElement("div");
      actionLeft.className = "swipe-action swipe-right";
      actionLeft.innerHTML = Icons.get('check', { size: 18, color: '#fff' });
      swipeCurrentRow.appendChild(actionLeft);
    }
    if (!actionRight) {
      actionRight = document.createElement("div");
      actionRight.className = "swipe-action swipe-left";
      actionRight.innerHTML = Icons.get('trash', { size: 18, color: '#fff' });
      swipeCurrentRow.appendChild(actionRight);
    }
    actionLeft.style.opacity = dx > 30 ? Math.min(1, (dx - 30) / 50) : 0;
    actionRight.style.opacity = dx < -30 ? Math.min(1, (-dx - 30) / 50) : 0;
  }, { passive: false });

  container.addEventListener("touchend", () => {
    if (!swipeCurrentRow) return;
    const row = swipeCurrentRow;
    const taskId = row.dataset.taskId;
    row.classList.remove("swiping");
    if (swipeDelta > 80) {
      // Swipe right → complete
      row.style.transform = "translateX(0)";
      toggleTaskDone(taskId);
    } else if (swipeDelta < -80) {
      // Swipe left → delete
      row.style.transform = "translateX(0)";
      deleteTaskWithUndo(taskId);
    } else {
      row.style.transform = "translateX(0)";
    }
    // Clean up action indicators
    row.querySelectorAll(".swipe-action").forEach((el) => el.remove());
    swipeCurrentRow = null;
    swipeDelta = 0;
  }, { passive: true });
}

// ---------- Local notifications ----------
async function requestNotificationPermission() {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const result = await Notification.requestPermission();
  return result === "granted";
}

function scheduleTaskNotifications() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const pending = state.tasks.filter((t) => t.status !== "done" && t.deadline);
  pending.forEach((task) => {
    const deadline = new Date(task.deadline);
    const notifyTime = new Date(deadline);
    notifyTime.setHours(9, 0, 0, 0); // Remind at 9am on due day
    const now = new Date();
    if (notifyTime > now && notifyTime.getTime() - now.getTime() < 24 * 60 * 60 * 1000) {
      const delay = notifyTime.getTime() - now.getTime();
      setTimeout(() => {
        if (Notification.permission === "granted") {
          new Notification("PS Tracker", {
            body: `${task.title} is due today`,
            icon: "icons/icon-192.png",
            tag: `task-${task.id}`
          });
        }
      }, Math.min(delay, 2147483647)); // Max setTimeout value
    }
  });
}

function createTaskFromParsed(parsed) {
  const settings = getSettings();
  return {
    id: uid(),
    subjectId: parsed.subjectId,
    title: parsed.title,
    notes: parsed.notes || "",
    deadline: parsed.deadline ? parsed.deadline.toISOString() : null,
    priority: parsed.priority || settings.defaultPriority,
    estimateMinutes: null,
    recurrence: null,
    recurrenceUntil: null,
    subtasks: [],
    status: "pending",
    createdAt: new Date().toISOString(),
    completedAt: null
  };
}

// ---------- Quick add ----------
let pendingQuickAddLine = null;

function handleQuickAdd(rawText) {
  if (!rawText.trim()) return;

  // Auto-create a "Personal" subject when none exist yet, so tasks
  // always land inside a subject rather than floating with no归属.
  if (state.subjects.length === 0) {
    const personal = {
      id: uid(),
      name: "Personal",
      colorAccent: SUBJECT_COLORS[0],
      archived: false,
      createdAt: new Date().toISOString()
    };
    Storage.addSubject(personal);
    loadState();
  }

  const parsed = parseLine(rawText, state.subjects);
  if (!parsed) return;

  if (parsed.unknownSubject) {
    pendingQuickAddLine = parsed;
    document.getElementById("unknownSubjectText").textContent =
      `"${parsed.subjectName}" isn't a subject yet. Create it?`;
    openModal("modal-unknownSubject");
    return;
  }
  finalizeQuickAdd(parsed);
}

function finalizeQuickAdd(parsed) {
  if (parsed.error) {
    showToast(parsed.error, null);
    return;
  }
  Storage.addTask(createTaskFromParsed(parsed));
  loadState();
  rerender();
  document.getElementById("quickAddInput").value = "";
}

// ---------- Bulk add ----------
function refreshBulkPreview() {
  const text = document.getElementById("bulkAddText").value;
  state.pendingParsedLines = parseBulkText(text, state.subjects);
  renderBulkPreview(state.pendingParsedLines);
}

function confirmBulkAdd() {
  let colorIndex = state.subjects.length;
  state.pendingParsedLines.forEach((p) => {
    if (p.error) return;
    if (p.unknownSubject && !state.subjects.some((s) => normalizeName(s.name) === normalizeName(p.subjectName))) {
      const newSubject = { id: uid(), name: p.subjectName, colorAccent: SUBJECT_COLORS[colorIndex % SUBJECT_COLORS.length], archived: false, createdAt: new Date().toISOString() };
      Storage.addSubject(newSubject);
      colorIndex++;
      loadState();
      p.subjectId = newSubject.id;
    } else if (p.unknownSubject) {
      const match = state.subjects.find((s) => normalizeName(s.name) === normalizeName(p.subjectName));
      p.subjectId = match.id;
    }
    Storage.addTask(createTaskFromParsed(p));
  });
  loadState();
  rerender();
  closeModal();
  document.getElementById("bulkAddText").value = "";
  document.getElementById("bulkPreview").innerHTML = "";
  showToast("Tasks added", null);
}

// ---------- CSV import ----------
function handleCSVFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = parseCSV(reader.result, state.subjects);
      state.pendingParsedLines = parsed;
      renderBulkPreview(parsed);
      openModal("modal-bulkAdd");
    } catch (e) {
      showToast(e.message, null);
    }
  };
  reader.readAsText(file);
}

// ---------- Subjects (CRUD) ----------
let selectedNewSubjectColor = SUBJECT_COLORS[0];
let selectedNewSubjectEmoji = "";
let subjectModalMode = "add";
let subjectModalEditingId = null;

const SUBJECT_EMOJIS = ["📚", "🧮", "🔬", "📐", "💻", "🎨", "📝", "🌍", "🎵", "⚗️", "📊", "🏛️", "🔤", "🧪", "📖", "🎯", "🔧", "💡", "🧠", "📐"];

function openSubjectModal(mode, subject) {
  subjectModalMode = mode;
  subjectModalEditingId = subject ? subject.id : null;
  document.getElementById("subjectModalTitle").textContent = mode === "edit" ? "Edit subject" : "New subject";
  document.getElementById("newSubjectName").value = subject ? subject.name : "";
  selectedNewSubjectColor = subject ? subject.colorAccent : SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length];
  selectedNewSubjectEmoji = subject ? (subject.emoji || "") : "";
  renderColorSwatches(selectedNewSubjectColor);
  renderEmojiPicker(selectedNewSubjectEmoji);
  document.getElementById("subjectDestructiveRow").hidden = mode !== "edit";
  document.getElementById("archiveSubjectBtn").textContent = subject && subject.archived ? "Unarchive" : "Archive";
  openModal("modal-addSubject");
}

function renderEmojiPicker(selected) {
  const wrap = document.getElementById("emojiPicker");
  wrap.innerHTML = "";
  SUBJECT_EMOJIS.forEach((e) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "emoji-choice" + (e === selected ? " selected" : "");
    btn.textContent = e;
    btn.dataset.emoji = e;
    wrap.appendChild(btn);
  });
  // Custom emoji button
  const customBtn = document.createElement("button");
  customBtn.type = "button";
  customBtn.className = "emoji-choice emoji-choice-custom" + (selected && !SUBJECT_EMOJIS.includes(selected) ? " selected" : "");
  customBtn.textContent = selected && !SUBJECT_EMOJIS.includes(selected) ? selected : "+";
  customBtn.title = "Custom emoji";
  customBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const custom = prompt("Enter a single emoji or icon:", selected && !SUBJECT_EMOJIS.includes(selected) ? selected : "");
    if (custom !== null && custom.trim()) {
      selectedNewSubjectEmoji = custom.trim().slice(0, 4);
      renderEmojiPicker(selectedNewSubjectEmoji);
    }
  });
  wrap.appendChild(customBtn);
}

function saveSubject() {
  const nameInput = document.getElementById("newSubjectName");
  const name = nameInput.value.trim();
  const errorEl = document.getElementById("subjectNameError");

  // Clear previous validation
  nameInput.classList.remove("invalid");
  errorEl.classList.remove("visible");

  if (!name) {
    nameInput.classList.add("invalid");
    errorEl.classList.add("visible");
    nameInput.focus();
    return;
  }
  if (subjectModalMode === "edit" && subjectModalEditingId) {
    Storage.updateSubject(subjectModalEditingId, { name, colorAccent: selectedNewSubjectColor, emoji: selectedNewSubjectEmoji });
  } else {
    Storage.addSubject({ id: uid(), name, colorAccent: selectedNewSubjectColor, emoji: selectedNewSubjectEmoji, archived: false, createdAt: new Date().toISOString() });
  }
  loadState();
  rerender();
  closeModal();
}

function toggleArchiveSubject() {
  if (!subjectModalEditingId) return;
  const subject = state.subjects.find((s) => s.id === subjectModalEditingId);
  if (!subject) return;
  Storage.updateSubject(subjectModalEditingId, { archived: !subject.archived });
  loadState();
  rerender();
  closeModal();
  if (state.currentView === "subject" && state.activeSubjectId === subjectModalEditingId) showView("dashboard");
}

function deleteSubjectWithUndo() {
  if (!subjectModalEditingId) return;
  const id = subjectModalEditingId;
  const subjectCopy = { ...state.subjects.find((s) => s.id === id) };
  const affectedTaskIds = state.tasks.filter((t) => t.subjectId === id).map((t) => t.id);
  Storage.deleteSubject(id);
  loadState();
  rerender();
  closeModal();
  if (state.currentView === "subject" && state.activeSubjectId === id) showView("dashboard");
  showToast(`Subject deleted (${affectedTaskIds.length} tasks orphaned)`, () => {
    Storage.addSubject(subjectCopy);
    affectedTaskIds.forEach((tid) => Storage.updateTask(tid, { subjectId: id }));
    loadState();
  });
}

// ---------- Task form (add / edit / duplicate) ----------
let taskFormMode = "add";
let taskFormEditingId = null;

function populateTaskFormSubjects(selectedId) {
  const select = document.getElementById("taskFormSubject");
  select.innerHTML = '<option value="">No subject</option>';
  state.subjects.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.name + (s.archived ? " (archived)" : "");
    if (s.id === selectedId) opt.selected = true;
    select.appendChild(opt);
  });
}

function setPriorityChoice(priority) {
  document.querySelectorAll(".priority-choice").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.priority === priority);
  });
}
function getPriorityChoice() {
  const active = document.querySelector(".priority-choice.active");
  return active ? active.dataset.priority : getSettings().defaultPriority;
}

function openTaskForm(mode, task) {
  // Auto-create "Personal" when no subjects exist, so the dropdown isn't empty.
  if (state.subjects.length === 0 && mode === "add") {
    const personal = {
      id: uid(),
      name: "Personal",
      colorAccent: SUBJECT_COLORS[0],
      archived: false,
      createdAt: new Date().toISOString()
    };
    Storage.addSubject(personal);
    loadState();
  }
  taskFormMode = mode;
  taskFormEditingId = task ? task.id : null;
  document.getElementById("taskFormTitle").textContent = mode === "edit" ? "Edit task" : "Add task";
  populateTaskFormSubjects(task ? task.subjectId : (state.currentView === "subject" ? state.activeSubjectId : (state.subjects.length === 1 ? state.subjects[0].id : null)));
  document.getElementById("taskFormTitleInput").value = task ? task.title : "";
  document.getElementById("taskFormDate").value = task && task.deadline ? task.deadline.slice(0, 10) : "";
  setPriorityChoice(task ? task.priority : getSettings().defaultPriority);
  document.getElementById("taskFormEstimate").value = task && task.estimateMinutes ? (task.estimateMinutes / 60) : "";
  document.getElementById("taskFormRecurrence").value = task && task.recurrence ? task.recurrence.freq : "";
  document.getElementById("taskFormUntilWrap").hidden = !(task && task.recurrence);
  document.getElementById("taskFormUntil").value = task && task.recurrenceUntil ? task.recurrenceUntil.slice(0, 10) : "";
  document.getElementById("taskFormNotes").value = task ? (task.notes || "") : "";
  document.getElementById("taskFormDestructiveRow").hidden = mode !== "edit";
  openModal("modal-taskForm");
}

function readTaskFormFields() {
  const subjectId = document.getElementById("taskFormSubject").value || null;
  const title = document.getElementById("taskFormTitleInput").value.trim();
  const dateVal = document.getElementById("taskFormDate").value;
  const priority = getPriorityChoice();
  const estimateVal = document.getElementById("taskFormEstimate").value;
  const recurrenceVal = document.getElementById("taskFormRecurrence").value;
  const untilVal = document.getElementById("taskFormUntil").value;
  const notes = document.getElementById("taskFormNotes").value.trim();
  return {
    subjectId,
    title,
    deadline: dateVal ? new Date(dateVal).toISOString() : null,
    priority,
    estimateMinutes: estimateVal ? Math.round(parseFloat(estimateVal) * 60) : null,
    recurrence: recurrenceVal ? { freq: recurrenceVal } : null,
    recurrenceUntil: recurrenceVal && untilVal ? new Date(untilVal).toISOString() : null,
    notes
  };
}

function saveTaskForm() {
  const titleInput = document.getElementById("taskFormTitleInput");
  const title = titleInput.value.trim();
  const errorEl = document.getElementById("taskTitleError");

  // Clear previous validation
  titleInput.classList.remove("invalid");
  errorEl.classList.remove("visible");

  if (!title) {
    titleInput.classList.add("invalid");
    errorEl.classList.add("visible");
    titleInput.focus();
    return;
  }
  const fields = readTaskFormFields();
  fields.title = title;
  if (taskFormMode === "edit" && taskFormEditingId) {
    Storage.updateTask(taskFormEditingId, fields);
  } else {
    Storage.addTask({
      id: uid(),
      status: "pending",
      createdAt: new Date().toISOString(),
      completedAt: null,
      subtasks: [],
      ...fields
    });
  }
  loadState();
  rerender();
  closeModal();
}

function duplicateCurrentTask() {
  if (!taskFormEditingId) return;
  const original = state.tasks.find((t) => t.id === taskFormEditingId);
  if (!original) return;
  const copy = {
    ...original,
    id: uid(),
    status: "pending",
    completedAt: null,
    createdAt: new Date().toISOString()
  };
  Storage.addTask(copy);
  loadState();
  taskFormEditingId = copy.id;
  document.getElementById("taskFormTitle").textContent = "Edit task (duplicated)";
  showToast("Task duplicated", null);
}

function deleteTaskFromForm() {
  if (!taskFormEditingId) return;
  closeModal();
  deleteTaskWithUndo(taskFormEditingId);
}

// ---------- Calendar ----------
function shiftCalendarMonth(delta) {
  if (state.calendarView === "week") {
    // In week view, shift by 7 days
    const d = new Date(state.calendarSelectedDate);
    d.setDate(d.getDate() + (delta * 7));
    state.calendarSelectedDate = d;
    state.calendarMonth = d.getMonth();
    state.calendarYear = d.getFullYear();
  } else {
    let m = state.calendarMonth + delta;
    let y = state.calendarYear;
    if (m < 0) { m = 11; y -= 1; }
    if (m > 11) { m = 0; y += 1; }
    state.calendarMonth = m;
    state.calendarYear = y;
  }
  if (state.calendarView === "week") {
    renderCalendarWeek(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
  } else {
    renderCalendar(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
  }
  renderCalendarDay(state.calendarSelectedDate, state.tasks, state.subjects);
}

function selectCalendarDay(dateISO) {
  state.calendarSelectedDate = new Date(dateISO);
  if (state.calendarView === "week") {
    renderCalendarWeek(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
  } else {
    renderCalendar(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
  }
  renderCalendarDay(state.calendarSelectedDate, state.tasks, state.subjects);
}

window.selectCalendarDay = selectCalendarDay;

function toggleCalendarView(view) {
  state.calendarView = view;
  document.getElementById("calendarGrid").hidden = view === "week";
  document.getElementById("calendarWeekGrid").hidden = view !== "week";
  document.querySelectorAll("#calViewToggle button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.calview === view);
  });
  if (view === "week") {
    renderCalendarWeek(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
  } else {
    renderCalendar(state.calendarYear, state.calendarMonth, state.tasks, state.subjects, state.calendarSelectedDate);
  }
}

// ---------- Focus mode ----------
function enterFocusMode() {
  state.focusMode = true;
  document.getElementById("section-focus").hidden = false;
  document.getElementById("fullDashboardSections").hidden = true;
  document.getElementById("onboarding").hidden = true;
  document.querySelector(".focus-toggle-row").hidden = true;
  renderFocusList(state.tasks, state.subjects);
}
function exitFocusMode() {
  state.focusMode = false;
  document.getElementById("section-focus").hidden = true;
  const hasAnyData = state.subjects.length > 0 || state.tasks.length > 0;
  document.getElementById("fullDashboardSections").hidden = !hasAnyData;
  document.getElementById("onboarding").hidden = hasAnyData;
  document.querySelector(".focus-toggle-row").hidden = false;
}

// ---------- Context menu ----------
let contextMenuTaskId = null;

function showContextMenu(taskId, x, y) {
  contextMenuTaskId = taskId;
  const task = state.tasks.find((t) => t.id === taskId);
  const menu = document.getElementById("contextMenu");
  document.getElementById("ctxCompleteText").textContent = task && task.status === "done" ? "Mark pending" : "Mark done";

  // Position menu within viewport
  menu.hidden = false;
  const menuRect = menu.getBoundingClientRect();
  const maxX = window.innerWidth - menuRect.width - 8;
  const maxY = window.innerHeight - menuRect.height - 8;
  menu.style.left = Math.min(x, maxX) + "px";
  menu.style.top = Math.min(y, maxY) + "px";

  // Haptic feedback
  if (navigator.vibrate) navigator.vibrate(30);
}

function hideContextMenu() {
  document.getElementById("contextMenu").hidden = true;
  contextMenuTaskId = null;
}

function openMoveTaskModal(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const list = document.getElementById("moveTaskSubjectList");
  list.innerHTML = "";
  state.subjects.filter(s => !s.archived).forEach((s) => {
    const btn = document.createElement("button");
    btn.className = "settings-action-btn";
    btn.style.justifyContent = "flex-start";
    btn.innerHTML = `<span class="subject-dot" style="background:${s.colorAccent};width:12px;height:12px;border-radius:50%;flex-shrink:0;"></span> ${escapeHTML(s.name)}`;
    if (s.id === task.subjectId) btn.style.borderColor = "var(--primary)";
    btn.addEventListener("click", () => {
      Storage.updateTask(taskId, { subjectId: s.id });
      loadState();
      rerender();
      closeModal();
      showToast(`Moved to ${s.name}`, () => {
        Storage.updateTask(taskId, { subjectId: task.subjectId });
        loadState();
        rerender();
      });
    });
    list.appendChild(btn);
  });
  // Option to remove subject
  const noBtn = document.createElement("button");
  noBtn.className = "settings-action-btn";
  noBtn.style.justifyContent = "flex-start";
  noBtn.innerHTML = `<span class="subject-dot" style="background:var(--text-faint);width:12px;height:12px;border-radius:50%;flex-shrink:0;"></span> No subject`;
  noBtn.addEventListener("click", () => {
    Storage.updateTask(taskId, { subjectId: null });
    loadState();
    rerender();
    closeModal();
  });
  list.appendChild(noBtn);
  openModal("modal-moveTask");
}

// ---------- Drag to reorder ----------
function initDragToReorder(container) {
  if (!container) return;
  let draggedRow = null;

  container.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".task-row");
    if (!row) return;
    draggedRow = row;
    row.classList.add("dragging");
    e.dataTransfer.setData("text/plain", row.dataset.taskId);
    e.dataTransfer.effectAllowed = "move";
  });

  container.addEventListener("dragend", (e) => {
    const row = e.target.closest(".task-row");
    if (row) row.classList.remove("dragging");
    container.querySelectorAll(".task-row").forEach(r => r.classList.remove("drag-over"));
    draggedRow = null;
  });

  container.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const row = e.target.closest(".task-row");
    if (row && row !== draggedRow) {
      container.querySelectorAll(".task-row").forEach(r => r.classList.remove("drag-over"));
      row.classList.add("drag-over");
    }
  });

  container.addEventListener("dragleave", (e) => {
    const row = e.target.closest(".task-row");
    if (row) row.classList.remove("drag-over");
  });

  container.addEventListener("drop", (e) => {
    e.preventDefault();
    const targetRow = e.target.closest(".task-row");
    if (!targetRow || !draggedRow) return;
    const fromId = draggedRow.dataset.taskId;
    const toId = targetRow.dataset.taskId;
    if (fromId === toId) return;

    // Reorder in state
    const taskList = state.tasks.slice();
    const fromIdx = taskList.findIndex(t => t.id === fromId);
    const toIdx = taskList.findIndex(t => t.id === toId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = taskList.splice(fromIdx, 1);
    taskList.splice(toIdx, 0, moved);
    state.tasks = taskList;
    Storage.saveTasks(taskList);
    rerender();
  });
}

// ---------- Export ----------
function exportBackup() {
  const blob = new Blob([Storage.exportData()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pstracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);

  const meta = Storage.getMeta();
  meta.lastBackup = new Date().toISOString();
  Storage.saveMeta(meta);
}

// ---------- Settings ----------
function initSettingsUI() {
  const settings = getSettings();

  // Dark mode toggle
  const darkBtns = document.querySelectorAll('#darkModeToggle .toggle-btn');
  darkBtns.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === settings.theme);
    btn.addEventListener('click', () => {
      const s = getSettings();
      s.theme = btn.dataset.theme;
      saveSettings(s);
      applySettings(s);
      darkBtns.forEach(b => b.classList.toggle('active', b.dataset.theme === s.theme));
    });
  });

  // Accent picker
  const accentPicker = document.getElementById('accentPicker');
  const accents = [
    { name: 'pink', color: '#F2799E' },
    { name: 'blue', color: '#5FA8D3' },
    { name: 'green', color: '#6FAE81' },
    { name: 'purple', color: '#B18AE0' },
    { name: 'orange', color: '#E3A23F' },
    { name: 'teal', color: '#4DB6A9' }
  ];
  accentPicker.innerHTML = '';
  accents.forEach(a => {
    const dot = document.createElement('div');
    dot.className = 'accent-dot' + (a.name === settings.accent ? ' active' : '');
    dot.style.background = a.color;
    dot.dataset.accent = a.name;
    dot.addEventListener('click', () => {
      const s = getSettings();
      s.accent = a.name;
      saveSettings(s);
      applySettings(s);
      accentPicker.querySelectorAll('.accent-dot').forEach(d => d.classList.toggle('active', d.dataset.accent === s.accent));
    });
    accentPicker.appendChild(dot);
  });

  // Font size toggle
  const fontBtns = document.querySelectorAll('#fontSizeToggle .toggle-btn');
  fontBtns.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.size === settings.fontSize);
    btn.addEventListener('click', () => {
      const s = getSettings();
      s.fontSize = btn.dataset.size;
      saveSettings(s);
      applySettings(s);
      fontBtns.forEach(b => b.classList.toggle('active', b.dataset.size === s.fontSize));
    });
  });

  // Default priority
  const priSelect = document.getElementById('defaultPrioritySelect');
  priSelect.value = settings.defaultPriority;
  priSelect.addEventListener('change', () => {
    const s = getSettings();
    s.defaultPriority = priSelect.value;
    saveSettings(s);
  });

  // Show completed
  const showComp = document.getElementById('showCompletedToggle');
  showComp.checked = settings.showCompleted;
  showComp.addEventListener('change', () => {
    const s = getSettings();
    s.showCompleted = showComp.checked;
    saveSettings(s);
  });

  // Sort tasks
  const sortSelect = document.getElementById('sortTasksSelect');
  sortSelect.value = settings.sortBy;
  sortSelect.addEventListener('change', () => {
    const s = getSettings();
    s.sortBy = sortSelect.value;
    saveSettings(s);
  });

  // Backup reminder
  const backupSelect = document.getElementById('backupReminderSelect');
  backupSelect.value = settings.backupReminder;
  backupSelect.addEventListener('change', () => {
    const s = getSettings();
    s.backupReminder = backupSelect.value;
    saveSettings(s);
  });

  // Export
  document.getElementById('settingsExportBtn').addEventListener('click', exportBackup);

  // Import
  document.getElementById('settingsImportBtn').addEventListener('click', () => {
    document.getElementById('settingsImportFile').click();
  });
  document.getElementById('settingsImportFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        Storage.importData(reader.result);
        loadState();
        rerender();
        showToast("Data imported successfully", null);
      } catch (err) {
        showToast("Import failed: " + err.message, null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
}

function checkBackupReminder() {
  const settings = getSettings();
  if (settings.backupReminder === 'off') return;
  const meta = Storage.getMeta();
  const lastBackup = meta.lastBackup ? new Date(meta.lastBackup) : null;
  const interval = parseInt(settings.backupReminder) * 24 * 60 * 60 * 1000;
  if (!lastBackup || (Date.now() - lastBackup.getTime()) > interval) {
    setTimeout(() => {
      showToast("Consider backing up your data in Settings", null);
    }, 3000);
  }
}

// ---------- Event delegation for task rows ----------
function wireTaskListEvents(container) {
  if (!container) return;
  container.addEventListener("click", (e) => {
    const row = e.target.closest(".task-row");
    if (!row) return;
    const taskId = row.dataset.taskId;
    if (e.target.closest(".task-check")) toggleTaskDone(taskId);
    else if (e.target.closest(".delete-btn")) deleteTaskWithUndo(taskId);
    else if (e.target.closest(".edit-btn")) {
      const task = state.tasks.find((t) => t.id === taskId);
      if (task) openTaskForm("edit", task);
    } else if (!e.target.closest(".drag-handle")) {
      // Clicking the task main area opens detail view
      openTaskDetail(taskId);
    }
  });
}

// ---------- Init ----------
document.addEventListener("DOMContentLoaded", () => {
  // Apply saved settings before first paint
  applySettings(getSettings());

  // Hydrate data-icon spans
  Icons.hydrate();

  loadState();
  rerender();
  showView("dashboard");

  // Hide skeleton after a brief delay (simulates loading)
  setTimeout(() => {
    const skel = document.getElementById("skeletonWrap");
    if (skel) skel.style.display = "none";
  }, 600);

  initSettingsUI();

  ["list-overdue", "list-today", "list-upcoming", "list-nodate", "list-subjectTasks", "list-focus", "list-search", "list-calendarDay"].forEach((id) => {
    const el = document.getElementById(id);
    wireTaskListEvents(el);
    initSwipeGestures(el);
    initDragToReorder(el);
  });

  document.getElementById("quickAddForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("quickAddInput");
    if (input.value.trim()) {
      input.classList.remove("invalid");
      handleQuickAdd(input.value);
    } else {
      input.classList.add("invalid");
      input.focus();
      setTimeout(() => input.classList.remove("invalid"), 1500);
    }
  });
  document.getElementById("detailedAddBtn").addEventListener("click", () => openTaskForm("add"));

  document.getElementById("bulkAddBtn").addEventListener("click", () => openModal("modal-bulkAdd"));
  document.getElementById("bulkAddText").addEventListener("input", refreshBulkPreview);
  document.getElementById("confirmBulkAddBtn").addEventListener("click", confirmBulkAdd);
  document.getElementById("csvImportTrigger").addEventListener("click", () => document.getElementById("csvFileInput").click());
  document.getElementById("csvFileInput").addEventListener("change", (e) => {
    if (e.target.files[0]) handleCSVFile(e.target.files[0]);
  });

  // FAB menu
  const fabBtn = document.getElementById("fabBtn");
  const fabMenu = document.getElementById("fabMenu");
  fabBtn.addEventListener("click", () => {
    if (state.currentView === "subject" && state.activeSubjectId) {
      openTaskForm("add");
      return;
    }
    const isOpen = !fabMenu.hidden;
    fabMenu.hidden = isOpen;
    fabBtn.classList.toggle("open", !isOpen);
  });
  document.getElementById("fabAddTask").addEventListener("click", (e) => {
    e.stopPropagation();
    fabMenu.hidden = true;
    fabBtn.classList.remove("open");
    openTaskForm("add");
  });
  document.getElementById("fabAddSubject").addEventListener("click", (e) => {
    e.stopPropagation();
    fabMenu.hidden = true;
    fabBtn.classList.remove("open");
    openSubjectModal("add");
  });
  // Close FAB menu when tapping outside (but not if a modal just opened)
  document.addEventListener("click", (e) => {
    if (!fabBtn.contains(e.target) && !fabMenu.contains(e.target)) {
      fabMenu.hidden = true;
      fabBtn.classList.remove("open");
    }
  });

  document.getElementById("unknownSubjectConfirm").addEventListener("click", () => {
    if (!pendingQuickAddLine) return closeModal();
    const newSubject = { id: uid(), name: pendingQuickAddLine.subjectName, colorAccent: SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length], emoji: "", archived: false, createdAt: new Date().toISOString() };
    Storage.addSubject(newSubject);
    loadState();
    pendingQuickAddLine.subjectId = newSubject.id;
    finalizeQuickAdd(pendingQuickAddLine);
    closeModal();
  });
  document.getElementById("unknownSubjectCancel").addEventListener("click", closeModal);

  // Subjects CRUD
  document.getElementById("addSubjectBtn").addEventListener("click", () => openSubjectModal("add"));
  document.getElementById("onboardingAddSubject").addEventListener("click", () => openSubjectModal("add"));
  document.getElementById("onboardingAddTask").addEventListener("click", () => {
    document.getElementById("quickAddInput").focus();
  });
  document.getElementById("editSubjectBtn").addEventListener("click", () => {
    const subject = subjectById(state.subjects, state.activeSubjectId);
    if (subject) openSubjectModal("edit", subject);
  });
  document.getElementById("saveSubjectBtn").addEventListener("click", saveSubject);
  document.getElementById("newSubjectName").addEventListener("input", function() {
    this.classList.remove("invalid");
    document.getElementById("subjectNameError").classList.remove("visible");
  });
  document.getElementById("archiveSubjectBtn").addEventListener("click", toggleArchiveSubject);
  document.getElementById("deleteSubjectBtn").addEventListener("click", deleteSubjectWithUndo);
  document.getElementById("colorSwatches").addEventListener("click", (e) => {
    const btn = e.target.closest(".color-swatch");
    if (!btn) return;
    selectedNewSubjectColor = btn.dataset.color;
    renderColorSwatches(selectedNewSubjectColor);
  });
  document.getElementById("emojiPicker").addEventListener("click", (e) => {
    const btn = e.target.closest(".emoji-choice:not(.emoji-choice-custom)");
    if (!btn) return;
    selectedNewSubjectEmoji = btn.dataset.emoji || "";
    renderEmojiPicker(selectedNewSubjectEmoji);
  });
  document.getElementById("toggleArchivedBtn").addEventListener("click", () => {
    const list = document.getElementById("list-subjects-archived");
    list.hidden = !list.hidden;
    renderSubjectList(state.subjects, state.tasks);
  });
  [document.getElementById("list-subjects"), document.getElementById("list-subjects-archived")].forEach((el) => {
    el.addEventListener("click", (e) => {
      const row = e.target.closest(".subject-row");
      if (row) openSubjectDetail(row.dataset.subjectId);
    });
  });

  // Task form
  document.getElementById("saveTaskFormBtn").addEventListener("click", saveTaskForm);
  document.getElementById("taskFormTitleInput").addEventListener("input", function() {
    this.classList.remove("invalid");
    document.getElementById("taskTitleError").classList.remove("visible");
  });
  document.getElementById("duplicateTaskBtn").addEventListener("click", duplicateCurrentTask);
  document.getElementById("deleteTaskFromFormBtn").addEventListener("click", deleteTaskFromForm);
  document.getElementById("taskFormPriority").addEventListener("click", (e) => {
    const btn = e.target.closest(".priority-choice");
    if (btn) setPriorityChoice(btn.dataset.priority);
  });
  document.getElementById("taskFormRecurrence").addEventListener("change", (e) => {
    document.getElementById("taskFormUntilWrap").hidden = !e.target.value;
  });

  // Task detail view
  document.getElementById("backFromTaskDetail").addEventListener("click", () => {
    const prev = state.activeSubjectId ? "subject" : "dashboard";
    showView(prev);
  });
  document.getElementById("taskDetailEdit").addEventListener("click", () => {
    const task = state.tasks.find((t) => t.id === state.activeTaskId);
    if (task) openTaskForm("edit", task);
  });
  document.getElementById("taskDetailToggle").addEventListener("click", () => {
    if (state.activeTaskId) {
      toggleTaskDone(state.activeTaskId);
      const task = state.tasks.find((t) => t.id === state.activeTaskId);
      if (task) renderTaskDetail(task, state.subjects);
    }
  });
  document.getElementById("taskDetailDelete").addEventListener("click", () => {
    if (state.activeTaskId) {
      closeModal();
      deleteTaskWithUndo(state.activeTaskId);
      showView(state.activeSubjectId ? "subject" : "dashboard");
    }
  });

  // Subtasks
  document.getElementById("addSubtaskBtn").addEventListener("click", addSubtask);
  document.getElementById("subtaskInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); addSubtask(); }
  });
  document.getElementById("subtaskInput").addEventListener("input", function() {
    this.classList.remove("invalid");
  });
  document.getElementById("subtaskList").addEventListener("click", (e) => {
    const checkBtn = e.target.closest(".subtask-check");
    const delBtn = e.target.closest(".subtask-delete");
    if (checkBtn) toggleSubtask(parseInt(checkBtn.dataset.idx));
    else if (delBtn) deleteSubtask(parseInt(delBtn.dataset.idx));
  });

  document.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", closeModal));
  document.getElementById("modalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "modalOverlay") closeModal();
  });

  document.getElementById("backFromSubject").addEventListener("click", () => showView("dashboard"));

  document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => showView(btn.dataset.view));
  });

  // Search with recent searches
  document.getElementById("searchInput").addEventListener("input", (e) => {
    renderSearchResults(e.target.value, state.tasks, state.subjects);
  });
  document.getElementById("searchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const q = e.target.value.trim();
      if (q) {
        state.recentSearches = [q, ...state.recentSearches.filter(s => s !== q)].slice(0, 5);
        localStorage.setItem("pstracker_recentSearches", JSON.stringify(state.recentSearches));
        renderRecentSearches(state.recentSearches);
      }
    }
  });
  document.getElementById("clearRecentSearches").addEventListener("click", () => {
    state.recentSearches = [];
    localStorage.setItem("pstracker_recentSearches", "[]");
    renderRecentSearches([]);
  });

  // Calendar
  document.getElementById("calPrevBtn").addEventListener("click", () => shiftCalendarMonth(-1));
  document.getElementById("calNextBtn").addEventListener("click", () => shiftCalendarMonth(1));
  document.getElementById("calendarGrid").addEventListener("click", (e) => {
    const cell = e.target.closest(".cal-cell:not(.empty)");
    if (cell) selectCalendarDay(cell.dataset.date);
  });
  document.getElementById("calViewToggle").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-calview]");
    if (btn) toggleCalendarView(btn.dataset.calview);
  });

  // Focus mode
  document.getElementById("focusToggleBtn").addEventListener("click", enterFocusMode);
  document.getElementById("exitFocusBtn").addEventListener("click", exitFocusMode);

  // Deep link: ?action=add
  const params = new URLSearchParams(location.search);
  if (params.get("action") === "add") {
    requestAnimationFrame(() => {
      const input = document.getElementById("quickAddInput");
      if (input) input.focus();
    });
  }

  // Register service worker
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Check backup reminder
  checkBackupReminder();

  // Batch mode buttons
  document.getElementById("batchCancelBtn").addEventListener("click", exitBatchMode);
  document.getElementById("batchDoneBtn").addEventListener("click", batchComplete);
  document.getElementById("batchDeleteBtn").addEventListener("click", batchDelete);

  // Context menu (replaces long-press batch mode)
  let longPressTimer = null;
  let longPressTarget = null;
  document.addEventListener("touchstart", (e) => {
    const row = e.target.closest(".task-row");
    if (!row || state.batchMode) return;
    if (e.target.closest(".task-check") || e.target.closest(".edit-btn") || e.target.closest(".delete-btn") || e.target.closest(".drag-handle")) return;
    longPressTarget = row;
    longPressTimer = setTimeout(() => {
      showContextMenu(row.dataset.taskId, e.touches[0].clientX, e.touches[0].clientY);
    }, 500);
  }, { passive: true });
  document.addEventListener("touchend", () => { clearTimeout(longPressTimer); longPressTarget = null; }, { passive: true });
  document.addEventListener("touchmove", () => { clearTimeout(longPressTimer); longPressTarget = null; }, { passive: true });

  // Context menu actions
  document.getElementById("ctxEdit").addEventListener("click", () => {
    hideContextMenu();
    const task = state.tasks.find((t) => t.id === contextMenuTaskId);
    if (task) openTaskForm("edit", task);
  });
  document.getElementById("ctxComplete").addEventListener("click", () => {
    hideContextMenu();
    if (contextMenuTaskId) toggleTaskDone(contextMenuTaskId);
  });
  document.getElementById("ctxCopy").addEventListener("click", () => {
    hideContextMenu();
    const task = state.tasks.find((t) => t.id === contextMenuTaskId);
    if (task) {
      const copy = { ...task, id: uid(), status: "pending", completedAt: null, createdAt: new Date().toISOString(), subtasks: (task.subtasks || []).map(s => ({...s})) };
      Storage.addTask(copy);
      loadState();
      rerender();
      showToast("Task duplicated", null);
    }
  });
  document.getElementById("ctxMove").addEventListener("click", () => {
    hideContextMenu();
    openMoveTaskModal(contextMenuTaskId);
  });
  document.getElementById("ctxDelete").addEventListener("click", () => {
    hideContextMenu();
    if (contextMenuTaskId) deleteTaskWithUndo(contextMenuTaskId);
  });

  // Close context menu on outside click
  document.addEventListener("click", (e) => {
    if (!document.getElementById("contextMenu").contains(e.target)) hideContextMenu();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    // Escape closes modals, context menu, or exits batch mode
    if (e.key === "Escape") {
      if (!document.getElementById("contextMenu").hidden) { hideContextMenu(); return; }
      if (state.batchMode) { exitBatchMode(); return; }
      if (!document.getElementById("modalOverlay").hidden) { closeModal(); return; }
      if (state.currentView === "taskDetail") { showView(state.activeSubjectId ? "subject" : "dashboard"); return; }
    }
    // Don't intercept when typing in an input
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
    // / or n → focus quick-add
    if (e.key === "/" || e.key === "n") {
      e.preventDefault();
      document.getElementById("quickAddInput").focus();
    }
    // 1-4 → switch tabs
    if (e.key >= "1" && e.key <= "4") {
      const views = ["dashboard", "calendar", "search", "settings"];
      showView(views[parseInt(e.key) - 1]);
    }
  });

  // Local notifications
  requestNotificationPermission().then((granted) => {
    if (granted) scheduleTaskNotifications();
  });

  // Listen for system theme changes when in auto mode
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const settings = getSettings();
    if (settings.theme === 'auto') applySettings(settings);
  });
});
