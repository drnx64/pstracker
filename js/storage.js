/*
  storage.js — persistence layer.

  Currently backed by localStorage, which is fine for a single student's
  task list (a few hundred tasks max). Everything else in the app talks to
  the functions below, never to localStorage directly — that's what makes
  swapping the backend later a one-file change instead of a rewrite.

  FUTURE UPDATE NOTE (when to move to IndexedDB):
  - If task count grows into the thousands, or you add attachments/notes
    with images, localStorage's ~5-10MB limit and synchronous API will
    start to hurt.
  - To migrate: keep the same function names/signatures below (getSubjects,
    saveSubjects, getTasks, saveTasks, exportData, importData) but make them
    return Promises backed by IndexedDB. Every caller already does
    `Storage.getTasks()` etc., so as long as callers are updated to
    `await` them, the rest of the app barely changes.
*/

const STORAGE_KEYS = {
  subjects: "pstracker.subjects",
  tasks: "pstracker.tasks",
  meta: "pstracker.meta" // last backup reminder date, settings, etc.
};

const Storage = {
  getSubjects() {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.subjects) || "[]");
  },
  saveSubjects(subjects) {
    localStorage.setItem(STORAGE_KEYS.subjects, JSON.stringify(subjects));
  },

  getTasks() {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.tasks) || "[]");
  },
  saveTasks(tasks) {
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
  },

  getMeta() {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.meta) || "{}");
  },
  saveMeta(meta) {
    localStorage.setItem(STORAGE_KEYS.meta, JSON.stringify(meta));
  },

  addSubject(subject) {
    const subjects = this.getSubjects();
    subjects.push(subject);
    this.saveSubjects(subjects);
    return subject;
  },

  updateSubject(subjectId, changes) {
    const subjects = this.getSubjects().map((s) =>
      s.id === subjectId ? { ...s, ...changes } : s
    );
    this.saveSubjects(subjects);
  },

  deleteSubject(subjectId) {
    const subjects = this.getSubjects().filter((s) => s.id !== subjectId);
    this.saveSubjects(subjects);
    // Orphaned tasks are kept but tagged — see render.js "No subject" bucket
    // rather than silently deleted, so a mis-click never loses data.
    const tasks = this.getTasks().map((t) =>
      t.subjectId === subjectId ? { ...t, subjectId: null } : t
    );
    this.saveTasks(tasks);
  },

  addTask(task) {
    const tasks = this.getTasks();
    tasks.push(task);
    this.saveTasks(tasks);
    return task;
  },

  updateTask(taskId, changes) {
    const tasks = this.getTasks().map((t) =>
      t.id === taskId ? { ...t, ...changes } : t
    );
    this.saveTasks(tasks);
  },

  deleteTask(taskId) {
    const tasks = this.getTasks().filter((t) => t.id !== taskId);
    this.saveTasks(tasks);
  },

  // Full backup as a downloadable JSON blob — protects against a cleared
  // browser cache wiping the only copy of the student's data.
  exportData() {
    return JSON.stringify(
      {
        subjects: this.getSubjects(),
        tasks: this.getTasks(),
        exportedAt: new Date().toISOString(),
        version: 1
      },
      null,
      2
    );
  },

  importData(jsonString, { merge = false } = {}) {
    const data = JSON.parse(jsonString);
    if (!data.subjects || !data.tasks) throw new Error("Invalid backup file");
    if (merge) {
      const existingSubjects = this.getSubjects();
      const existingTasks = this.getTasks();
      const existingSubjectIds = new Set(existingSubjects.map((s) => s.id));
      const existingTaskIds = new Set(existingTasks.map((t) => t.id));
      this.saveSubjects([
        ...existingSubjects,
        ...data.subjects.filter((s) => !existingSubjectIds.has(s.id))
      ]);
      this.saveTasks([
        ...existingTasks,
        ...data.tasks.filter((t) => !existingTaskIds.has(t.id))
      ]);
    } else {
      this.saveSubjects(data.subjects);
      this.saveTasks(data.tasks);
    }
  }
};

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
