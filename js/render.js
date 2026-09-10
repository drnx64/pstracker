/*
  render.js — everything here reads state and produces DOM. No event
  listeners, no storage calls. app.js decides *when* to re-render;
  this file only decides *what it looks like*.
*/

const SUBJECT_COLORS = [
  "#F2799E", "#5FA8D3", "#6FAE81", "#B18AE0",
  "#E3A23F", "#4DB6A9", "#E2604F", "#7C8CF0",
  "#D4A76A", "#A0C4E8", "#C48FBF", "#8CC084"
];

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function daysBetween(a, b) {
  return Math.round((startOfDay(a) - startOfDay(b)) / 86400000);
}
function formatDate(dateStr) {
  const d = new Date(dateStr);
  const diff = daysBetween(d, new Date());
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function sameDay(a, b) {
  return daysBetween(a, b) === 0;
}

function subjectById(subjects, id) {
  return subjects.find((s) => s.id === id) || null;
}

function formatEstimate(minutes) {
  if (!minutes) return "";
  const hrs = minutes / 60;
  return (hrs % 1 === 0 ? hrs.toFixed(0) : hrs.toFixed(1)) + "h";
}

function renderTaskRow(task, subjects) {
  const li = document.createElement("li");
  li.className = "task-row" + (isOverdue(task) ? " overdue" : "");
  li.dataset.taskId = task.id;
  li.draggable = true;

  const subject = subjectById(subjects, task.subjectId);
  const metaBits = [];
  metaBits.push(
    subject
      ? `<span class="subject-tag" style="background:${subject.colorAccent}">${escapeHTML(subject.name)}</span>`
      : `<span class="subject-tag" style="background:var(--text-faint)">No subject</span>`
  );
  metaBits.push(`<span class="priority-dot ${task.priority}"></span>`);
  metaBits.push(`<span>${task.deadline ? formatDate(task.deadline) : "No date"}</span>`);
  if (task.recurrence) metaBits.push(`<span class="recur-badge" title="Repeats ${task.recurrence.freq}">${Icons.get('repeat', { size: 13 })}</span>`);
  if (task.estimateMinutes) metaBits.push(`<span class="estimate-badge">${formatEstimate(task.estimateMinutes)}</span>`);

  const checkSvg = Icons.get('check', { size: 12, color: '#fff' });
  const editSvg = Icons.get('edit', { size: 15 });
  const trashSvg = Icons.get('trash', { size: 15 });
  const dragSvg = `<svg viewBox="0 0 24 24" width="16" height="16" style="color:currentColor"><circle cx="9" cy="6" r="1.5" fill="currentColor"/><circle cx="15" cy="6" r="1.5" fill="currentColor"/><circle cx="9" cy="12" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/><circle cx="9" cy="18" r="1.5" fill="currentColor"/><circle cx="15" cy="18" r="1.5" fill="currentColor"/></svg>`;

  const notesPreview = task.notes ? `<p class="task-notes-preview">${escapeHTML(task.notes.length > 60 ? task.notes.slice(0, 60) + '…' : task.notes)}</p>` : '';

  const subtaskInfo = task.subtasks && task.subtasks.length > 0
    ? `<span class="estimate-badge">${task.subtasks.filter(s => s.done).length}/${task.subtasks.length}</span>`
    : '';

  li.innerHTML = `
    <div class="drag-handle" title="Drag to reorder">${dragSvg}</div>
    <button class="task-check ${task.status === "done" ? "done" : ""}" aria-label="Toggle done">
      ${checkSvg}
    </button>
    <div class="task-main">
      <p class="task-title ${task.status === "done" ? "done" : ""}">${escapeHTML(task.title)}</p>
      ${notesPreview}
      <div class="task-meta">${metaBits.join("")}${subtaskInfo}</div>
    </div>
    <div class="task-actions">
      <button class="edit-btn" aria-label="Edit">
        ${editSvg}
      </button>
      <button class="delete-btn" aria-label="Delete">
        ${trashSvg}
      </button>
    </div>
  `;
  return li;
}

function isOverdue(task) {
  if (task.status === "done" || !task.deadline) return false;
  return daysBetween(new Date(task.deadline), new Date()) < 0;
}
function isDueToday(task) {
  if (task.status === "done" || !task.deadline) return false;
  return daysBetween(new Date(task.deadline), new Date()) === 0;
}
function isUpcoming(task) {
  if (task.status === "done" || !task.deadline) return false;
  const diff = daysBetween(new Date(task.deadline), new Date());
  return diff > 0 && diff <= 7;
}

function renderList(containerId, emptyId, tasks, subjects) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";
  const settings = typeof getSettings === 'function' ? getSettings() : { sortBy: 'deadline', showCompleted: true };
  let sorted = tasks.slice();
  if (!settings.showCompleted) sorted = sorted.filter((t) => t.status !== "done");
  sorted.sort((a, b) => {
    if (settings.sortBy === 'priority') {
      const order = { high: 0, med: 1, low: 2 };
      return (order[a.priority] ?? 1) - (order[b.priority] ?? 1);
    }
    if (settings.sortBy === 'created') return new Date(b.createdAt) - new Date(a.createdAt);
    if (settings.sortBy === 'title') return (a.title || "").localeCompare(b.title || "");
    return new Date(a.deadline || 0) - new Date(b.deadline || 0);
  });
  sorted
    .forEach((t, i) => {
      const row = renderTaskRow(t, subjects);
      row.style.animationDelay = `${i * 30}ms`;
      container.appendChild(row);
    });
  const emptyEl = document.getElementById(emptyId);
  if (emptyEl) emptyEl.hidden = sorted.length > 0;
  const section = container.closest(".section");
  if (section && section.id === "section-overdue") section.hidden = sorted.length === 0;
  if (section && section.id === "section-nodate") section.hidden = sorted.length === 0;
}

function archivedSubjectIdSet(subjects) {
  return new Set(subjects.filter((s) => s.archived).map((s) => s.id));
}

function activeTasks(tasks, subjects) {
  const archivedIds = archivedSubjectIdSet(subjects);
  return tasks.filter((t) => !(t.subjectId && archivedIds.has(t.subjectId)));
}

function computeWorkloadMinutes(tasks, subjects) {
  return activeTasks(tasks, subjects)
    .filter((t) => t.status !== "done" && t.deadline && !isOverdue(t))
    .filter((t) => daysBetween(new Date(t.deadline), new Date()) <= 7)
    .reduce((sum, t) => sum + (t.estimateMinutes || 0), 0);
}

function renderDashboard(tasks, subjects) {
  const pending = activeTasks(tasks, subjects).filter((t) => t.status !== "done");
  const overdue = pending.filter(isOverdue);
  const today = pending.filter(isDueToday);
  const upcoming = pending.filter(isUpcoming);
  const noDate = pending.filter((t) => !t.deadline);

  // Show onboarding when no subjects and no tasks exist yet
  const hasAnyData = subjects.length > 0 || tasks.length > 0;
  const onboardingEl = document.getElementById("onboarding");
  if (onboardingEl) onboardingEl.hidden = hasAnyData;
  // Show/hide dashboard sections
  const sectionsEl = document.getElementById("fullDashboardSections");
  if (sectionsEl) sectionsEl.hidden = !hasAnyData;

  renderList("list-overdue", null, overdue, subjects);
  renderList("list-today", "empty-today", today, subjects);
  renderList("list-upcoming", "empty-upcoming", upcoming, subjects);
  renderList("list-nodate", null, noDate, subjects);

  document.getElementById("statPending").textContent = pending.length;
  document.getElementById("statToday").textContent = today.length;
  document.getElementById("statOverdue").textContent = overdue.length;

  const workloadMin = computeWorkloadMinutes(tasks, subjects);
  const workloadRow = document.getElementById("statWorkloadRow");
  if (workloadMin > 0) {
    workloadRow.hidden = false;
    const hrs = workloadMin / 60;
    document.getElementById("statWorkload").textContent = (hrs % 1 === 0 ? hrs.toFixed(0) : hrs.toFixed(1)) + "h";
  } else {
    workloadRow.hidden = true;
  }

  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  document.getElementById("overallPercent").textContent = pct + "%";
  const circumference = 326.7;
  document.getElementById("ringFill").style.strokeDashoffset = String(circumference * (1 - pct / 100));

  renderSubjectList(subjects, tasks);

  // Update overdue badge on Home nav icon
  const overdueBadge = document.getElementById("overdueBadge");
  if (overdueBadge) {
    if (overdue.length > 0) {
      overdueBadge.textContent = overdue.length;
      overdueBadge.hidden = false;
    } else {
      overdueBadge.hidden = true;
    }
  }
}

function renderFocusList(tasks, subjects) {
  const pending = activeTasks(tasks, subjects).filter((t) => t.status !== "done");
  const ranked = pending
    .slice()
    .sort((a, b) => {
      if (!a.deadline && !b.deadline) return 0;
      if (!a.deadline) return 1;
      if (!b.deadline) return -1;
      return new Date(a.deadline) - new Date(b.deadline);
    })
    .slice(0, 3);
  renderList("list-focus", "empty-focus", ranked, subjects);
}

function renderSubjectRow(s, tasks) {
  const subjectTasks = tasks.filter((t) => t.subjectId === s.id);
  const done = subjectTasks.filter((t) => t.status === "done").length;
  const pct = subjectTasks.length === 0 ? 0 : Math.round((done / subjectTasks.length) * 100);
  const pendingCount = subjectTasks.length - done;

  const li = document.createElement("li");
  li.className = "subject-row";
  li.dataset.subjectId = s.id;
  const emojiHtml = s.emoji ? `<span class="subject-emoji">${s.emoji}</span>` : '';
  li.innerHTML = `
    <div class="subject-row-top">
      <span class="subject-name">${emojiHtml}<span class="subject-dot" style="background:${s.colorAccent}"></span>${escapeHTML(s.name)}</span>
      <span class="subject-count">${s.archived ? "archived" : pendingCount + " pending"}</span>
    </div>
    <div class="bar-track"><div class="fill" style="width:${pct}%; background:${s.colorAccent}"></div></div>
  `;
  return li;
}

function renderSubjectList(subjects, tasks) {
  const active = subjects.filter((s) => !s.archived);
  const archived = subjects.filter((s) => s.archived);

  const container = document.getElementById("list-subjects");
  container.innerHTML = "";
  active.forEach((s) => container.appendChild(renderSubjectRow(s, tasks)));
  document.getElementById("empty-subjects").hidden = active.length > 0;

  const archivedContainer = document.getElementById("list-subjects-archived");
  const toggleBtn = document.getElementById("toggleArchivedBtn");
  archivedContainer.innerHTML = "";
  archived.forEach((s) => archivedContainer.appendChild(renderSubjectRow(s, tasks)));
  toggleBtn.hidden = archived.length === 0;
  toggleBtn.textContent = `${archivedContainer.hidden === false ? "Hide" : "Show"} archived (${archived.length})`;
}

function renderSubjectDetail(subject, tasks) {
  document.getElementById("subjectDetailName").textContent = subject.name + (subject.archived ? " (archived)" : "");
  const subjectTasks = tasks.filter((t) => t.subjectId === subject.id);
  const done = subjectTasks.filter((t) => t.status === "done").length;
  const pct = subjectTasks.length === 0 ? 0 : Math.round((done / subjectTasks.length) * 100);
  document.getElementById("subjectDetailFill").style.width = pct + "%";
  document.getElementById("subjectDetailFill").style.background = subject.colorAccent;
  document.getElementById("subjectDetailPercent").textContent = `${done}/${subjectTasks.length} complete (${pct}%)`;

  renderList("list-subjectTasks", "empty-subjectTasks", subjectTasks, [subject]);
}

function renderColorSwatches(selected) {
  const wrap = document.getElementById("colorSwatches");
  wrap.innerHTML = "";
  SUBJECT_COLORS.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-swatch" + (c === selected ? " selected" : "");
    btn.style.background = c;
    btn.dataset.color = c;
    wrap.appendChild(btn);
  });
}

function renderBulkPreview(parsedLines) {
  const wrap = document.getElementById("bulkPreview");
  wrap.innerHTML = "";
  parsedLines.forEach((p) => {
    const div = document.createElement("div");
    div.className = "bulk-preview-line" + (p.error ? " error" : "");
    if (p.error) {
      div.innerHTML = `${Icons.get('warning', { size: 14 })} ${escapeHTML(p.error)}`;
    } else {
      div.textContent = `${p.subjectName} — ${p.title} @ ${p.deadline ? formatDate(p.deadline) : "no date"}`;
    }
    wrap.appendChild(div);
  });
}

function renderSearchResults(query, tasks, subjects) {
  const q = query.trim().toLowerCase();
  const emptyEl = document.getElementById("empty-search");
  if (!q) {
    document.getElementById("list-search").innerHTML = "";
    emptyEl.hidden = false;
    emptyEl.textContent = "Type to search across every subject.";
    return;
  }
  const results = tasks.filter((t) => {
    const subject = subjectById(subjects, t.subjectId);
    return (
      t.title.toLowerCase().includes(q) ||
      (t.notes && t.notes.toLowerCase().includes(q)) ||
      (subject && subject.name.toLowerCase().includes(q))
    );
  });
  renderList("list-search", null, results, subjects);
  emptyEl.hidden = results.length > 0;
  emptyEl.textContent = "No matching tasks.";
}

// ---------- Calendar ----------
function renderCalendar(year, month, tasks, subjects, selectedDate) {
  const grid = document.getElementById("calendarGrid");
  grid.innerHTML = "";
  document.getElementById("calMonthLabel").textContent = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long", year: "numeric"
  });

  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const tasksByDay = {};
  tasks.forEach((t) => {
    if (!t.deadline || t.status === "done") return;
    const d = new Date(t.deadline);
    if (d.getFullYear() === year && d.getMonth() === month) {
      const day = d.getDate();
      (tasksByDay[day] = tasksByDay[day] || []).push(t);
    }
  });

  for (let i = 0; i < startOffset; i++) {
    grid.appendChild(document.createElement("div")).className = "cal-cell empty";
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const cellDate = new Date(year, month, day);
    const cell = document.createElement("button");
    cell.className = "cal-cell";
    if (sameDay(cellDate, new Date())) cell.classList.add("cal-today");
    if (selectedDate && sameDay(cellDate, selectedDate)) cell.classList.add("cal-selected");
    cell.dataset.date = cellDate.toISOString();

    const dayTasks = tasksByDay[day] || [];
    const dots = dayTasks
      .slice(0, 3)
      .map((t) => {
        const subject = subjectById(subjects, t.subjectId);
        return `<span class="cal-dot" style="background:${subject ? subject.colorAccent : "var(--text-faint)"}"></span>`;
      })
      .join("");

    cell.innerHTML = `<span class="cal-daynum">${day}</span><span class="cal-dots">${dots}</span>`;
    grid.appendChild(cell);

    // Drop target for drag-to-reschedule
    cell.addEventListener("dragover", (e) => { e.preventDefault(); cell.classList.add("drag-over"); });
    cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
    cell.addEventListener("drop", (e) => {
      e.preventDefault();
      cell.classList.remove("drag-over");
      const taskId = e.dataTransfer.getData("text/plain");
      if (taskId && typeof window.rescheduleTask === 'function') {
        window.rescheduleTask(taskId, cell.dataset.date);
      }
    });
  }
}

function renderCalendarDay(date, tasks, subjects) {
  document.getElementById("calSelectedDateLabel").textContent =
    "Tasks on " + date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  const dayTasks = tasks.filter((t) => t.deadline && sameDay(new Date(t.deadline), date));
  renderList("list-calendarDay", "empty-calendarDay", dayTasks, subjects);
}

function escapeHTML(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function updateGreeting() {
  const now = new Date();
  document.getElementById("dateLabel").textContent = now.toLocaleDateString(undefined, {
    weekday: "long", month: "long", day: "numeric"
  });
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  document.getElementById("greeting").textContent = greeting;
}

// ---------- Calendar week view ----------
function renderCalendarWeek(year, month, tasks, subjects, selectedDate) {
  const grid = document.getElementById("calendarWeekGrid");
  grid.innerHTML = "";

  // Find the week containing the selected date
  const refDate = selectedDate || new Date();
  const dayOfWeek = refDate.getDay();
  const weekStart = new Date(refDate);
  weekStart.setDate(refDate.getDate() - dayOfWeek);
  weekStart.setHours(0, 0, 0, 0);

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Update header to show week range
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  document.getElementById("calMonthLabel").textContent =
    weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' – ' +
    weekEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  for (let i = 0; i < 7; i++) {
    const cellDate = new Date(weekStart);
    cellDate.setDate(weekStart.getDate() + i);

    const cell = document.createElement("div");
    cell.className = "cal-week-cell";
    if (sameDay(cellDate, new Date())) cell.classList.add("cal-today");
    if (selectedDate && sameDay(cellDate, selectedDate)) cell.classList.add("cal-selected");
    cell.dataset.date = cellDate.toISOString();
    cell.draggable = false;

    // Get tasks for this day
    const dayTasks = tasks.filter((t) => t.deadline && t.status !== "done" && sameDay(new Date(t.deadline), cellDate));

    const taskItems = dayTasks.slice(0, 3).map((t) => {
      const subject = subjectById(subjects, t.subjectId);
      const color = subject ? subject.colorAccent : 'var(--text-faint)';
      return `<div class="cal-week-task" style="border-left:3px solid ${color};background:${color}15" title="${escapeHTML(t.title)}">${escapeHTML(t.title.length > 12 ? t.title.slice(0, 12) + '…' : t.title)}</div>`;
    }).join('');

    const extraCount = dayTasks.length - 3;
    const extra = extraCount > 0 ? `<div class="cal-week-more">+${extraCount} more</div>` : '';

    cell.innerHTML = `
      <span class="cal-week-dayname">${dayNames[i]}</span>
      <span class="cal-week-daynum">${cellDate.getDate()}</span>
      <div class="cal-week-tasks">${taskItems}${extra}</div>
    `;

    // Drop target for drag-to-reschedule
    cell.addEventListener("dragover", (e) => { e.preventDefault(); cell.classList.add("drag-over"); });
    cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
    cell.addEventListener("drop", (e) => {
      e.preventDefault();
      cell.classList.remove("drag-over");
      const taskId = e.dataTransfer.getData("text/plain");
      if (taskId) {
        const newDate = cell.dataset.date;
        if (typeof window.rescheduleTask === 'function') window.rescheduleTask(taskId, newDate);
      }
    });

    // Click to select day
    cell.addEventListener("click", () => {
      if (typeof window.selectCalendarDay === 'function') window.selectCalendarDay(cell.dataset.date);
    });

    grid.appendChild(cell);
  }
}

// ---------- Recent searches ----------
function renderRecentSearches(searches) {
  const wrap = document.getElementById("recentSearches");
  const chips = document.getElementById("recentChips");
  if (!searches || searches.length === 0) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  chips.innerHTML = "";
  searches.forEach((q) => {
    const chip = document.createElement("button");
    chip.className = "recent-chip";
    chip.innerHTML = `${Icons.get('search', { size: 12 })} ${escapeHTML(q)}`;
    chip.addEventListener("click", () => {
      document.getElementById("searchInput").value = q;
      document.getElementById("searchInput").dispatchEvent(new Event("input"));
    });
    chips.appendChild(chip);
  });
}
