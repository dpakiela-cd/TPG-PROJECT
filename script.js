"use strict";

// The original task key is preserved so tasks from version 0.1 remain available.
const TASKS_KEY = "simplanner-tasks-v1";
const NOTES_KEY = "simplanner-lecture-notes-v1";
const NOTE_SUBJECTS_KEY = "simplanner-note-subjects-v1";
const EXAMS_KEY = "simplanner-exams-v1";
const SUBJECTS_KEY = "simplanner-subjects-v1";

function element(id) { return document.getElementById(id); }
function makeId() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function readList(key, validate) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.filter(validate) : [];
  } catch (error) {
    console.warn(`Unable to read saved data for ${key}`, error);
    return [];
  }
}
function persist(key, value, messageElement, successMessage) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    messageElement.textContent = successMessage;
  } catch (error) {
    console.error("Saving failed:", error);
    messageElement.textContent = "Saving is unavailable in this browser. Your changes may be lost after refreshing.";
  }
}
function formatDate(date) {
  if (!date) return "";
  const value = new Date(`${date}T12:00:00`);
  return Number.isNaN(value.getTime()) ? date : value.toLocaleDateString("en-GB", {day:"numeric",month:"short",year:"numeric"});
}
function todayDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
}
function isNonempty(value) { return typeof value === "string" && value.trim().length > 0; }
function addText(parent, tag, className, value) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  parent.append(node);
  return node;
}
function makeAction(label, className, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `item-button ${className || ""}`.trim();
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}
function setCustomSubject(select, wrap, input) {
  const other = select.value === "__other__";
  wrap.hidden = !other;
  input.required = other;
  if (!other) input.value = "";
}
function getSubject(select, customInput) {
  return select.value === "__other__" ? customInput.value.trim() : select.value.trim();
}
function restoreSubject(select, customInput, wrap, saved) {
  const known = Array.from(select.options).some(opt => opt.value === saved && saved !== "__other__");
  select.value = known ? saved : "__other__";
  setCustomSubject(select, wrap, customInput);
  if (!known) customInput.value = saved;
}

// Section navigation.
document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-button").forEach(item => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll(".view").forEach(view => {
      view.hidden = view.id !== `${button.dataset.view}-view`;
    });
  });
});

// STUDY TASKS — legacy tasks stay available and gain status and notes.
const taskForm = element("task-form");
const taskSelect = element("task-select");
const customTaskWrap = element("custom-task-wrap");
const customTask = element("custom-task");
const taskDeadline = element("task-deadline");
const taskMessage = element("task-message");
const taskDialog = element("task-dialog");
const detailForm = element("task-details-form");
const detailTitle = element("detail-title");
const detailDeadline = element("detail-deadline");
const detailStatus = element("detail-status");
const detailNotes = element("detail-notes");
const detailMessage = element("detail-message");
let editingTaskId = null;
const allowedStatuses = new Set(["planned", "todo", "in_progress", "completed"]);

let tasks = readList(TASKS_KEY, value =>
  value && typeof value.id === "string" && typeof value.name === "string" &&
  typeof value.deadline === "string" && typeof value.completed === "boolean"
);
// Migrate older task records without clearing the existing browser data.
tasks.forEach(task => {
  if (!allowedStatuses.has(task.status)) task.status = task.completed ? "completed" : "todo";
  if (typeof task.notes !== "string") task.notes = "";
  task.completed = task.status === "completed";
});

function updateTaskInput() {
  const other = taskSelect.value === "__other__";
  customTaskWrap.hidden = !other;
  customTask.required = other;
  if (!other) customTask.value = "";
}
taskSelect.addEventListener("change", () => {
  updateTaskInput();
  if (taskSelect.value === "__other__") customTask.focus();
});
function saveTasks(message = "Task saved in this browser.") {
  persist(TASKS_KEY, tasks, taskMessage, message);
}
const statusNames = {planned:"Planned", todo:"To do", in_progress:"In progress", completed:"Completed"};

function openTaskDetails(taskId) {
  const task = tasks.find(entry => entry.id === taskId);
  if (!task) return;
  editingTaskId = task.id;
  detailTitle.value = task.name;
  detailDeadline.value = task.deadline;
  detailStatus.value = task.status;
  detailNotes.value = task.notes;
  detailMessage.textContent = "";
  if (typeof taskDialog.showModal === "function") taskDialog.showModal();
  else taskDialog.setAttribute("open", "");
  detailTitle.focus();
}
function closeTaskDetails() {
  if (typeof taskDialog.close === "function") taskDialog.close();
  else taskDialog.removeAttribute("open");
  editingTaskId = null;
}
element("task-close").addEventListener("click", closeTaskDetails);
element("task-cancel").addEventListener("click", closeTaskDetails);
taskDialog.addEventListener("close", () => {editingTaskId = null;});
// Click outside the dialog content to dismiss it.
taskDialog.addEventListener("click", event => {
  if (event.target === taskDialog) closeTaskDetails();
});

detailForm.addEventListener("submit", event => {
  event.preventDefault();
  const task = tasks.find(entry => entry.id === editingTaskId);
  const title = detailTitle.value.trim();
  if (!task || !title || !detailDeadline.value || !allowedStatuses.has(detailStatus.value)) {
    detailMessage.textContent = "Enter a task name, deadline and valid status.";
    return;
  }
  task.name = title;
  task.deadline = detailDeadline.value;
  task.status = detailStatus.value;
  task.completed = task.status === "completed";
  task.notes = detailNotes.value.trim();
  saveTasks("Task details updated.");
  renderTasks();
  closeTaskDetails();
});

function renderTasks() {
  const list = element("task-list");
  list.replaceChildren();
  element("task-empty").hidden = tasks.length !== 0;
  const active = tasks.filter(task => task.status !== "completed").length;
  element("open-task-count").textContent = String(active);
  element("task-count").textContent = `${tasks.length} task${tasks.length === 1 ? "" : "s"}`;

  tasks.forEach(task => {
    const item = document.createElement("li");
    item.className = `list-item${task.status === "completed" ? " is-complete" : ""}`;

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "task-check";
    check.checked = task.status === "completed";
    check.setAttribute("aria-label", `Mark ${task.name} as completed`);
    check.addEventListener("change", () => {
      task.status = check.checked ? "completed" : "todo";
      task.completed = check.checked;
      saveTasks("Task status updated.");
      renderTasks();
    });

    const body = document.createElement("div");
    body.className = "item-body";
    const title = makeAction(task.name, "task-title-button", () => openTaskDetails(task.id));
    title.className = "item-title task-title-button";
    title.setAttribute("aria-label", `Open details for ${task.name}`);
    body.append(title);
    addText(body, "span", "item-meta", `Deadline: ${formatDate(task.deadline)}`);
    const status = addText(body, "span", "task-status", statusNames[task.status]);
    status.dataset.status = task.status;
    if (task.notes) addText(body, "p", "task-note-preview", `Note: ${task.notes}`);

    const actions = document.createElement("div");
    actions.className = "item-actions";
    actions.append(makeAction("Details / Edit", "", () => openTaskDetails(task.id)));
    actions.append(makeAction("Delete", "delete-button", () => {
      tasks = tasks.filter(entry => entry.id !== task.id);
      if (editingTaskId === task.id) closeTaskDetails();
      saveTasks("Task deleted.");
      renderTasks();
    }));
    item.append(check, body, actions);
    list.append(item);
  });
}

taskForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = (taskSelect.value === "__other__" ? customTask.value : taskSelect.value).trim();
  if (!name || name === "__other__" || !taskDeadline.value) {
    taskMessage.textContent = "Choose a task and deadline (or write your own task).";
    return;
  }
  tasks.push({id:makeId(), name, deadline:taskDeadline.value, completed:false, status:"planned", notes:""});
  saveTasks();
  renderTasks();
  taskForm.reset();
  updateTaskInput();
});

// LECTURE NOTES — each subject is a separately managed card.
// NOTES_KEY is intentionally unchanged: existing saved lecture notes remain usable.
const noteSubjectForm = element("note-subject-form");
const noteSubjectName = element("note-subject-name");
const noteSubjectMessage = element("note-subject-message");
const notesBoard = element("notes-board");

let notes = readList(NOTES_KEY, value =>
  value && typeof value.id === "string" && isNonempty(value.subject) &&
  isNonempty(value.title) && typeof value.content === "string" &&
  typeof value.date === "string");
let noteSubjects = readList(NOTE_SUBJECTS_KEY, value =>
  value && typeof value.id === "string" && isNonempty(value.name));
let activeNoteEditor = null; // {subjectId, id: null | string}

function normalizedSubject(value) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

// Automatically create a card for each subject found in notes from version 0.4.
let restoredNoteSubjects = false;
notes.forEach(note => {
  if (!noteSubjects.some(subject => normalizedSubject(subject.name) === normalizedSubject(note.subject))) {
    noteSubjects.push({id: makeId(), name: note.subject.trim()});
    restoredNoteSubjects = true;
  }
});
if (restoredNoteSubjects) {
  try {
    localStorage.setItem(NOTE_SUBJECTS_KEY, JSON.stringify(noteSubjects));
  } catch (error) {
    console.warn("Old notes were loaded, but subject list could not be saved:", error);
  }
}

function saveNotes(message = "Lecture note saved.") {
  persist(NOTES_KEY, notes, noteSubjectMessage, message);
}
function saveNoteSubjects(message = "Lecture subject saved.") {
  persist(NOTE_SUBJECTS_KEY, noteSubjects, noteSubjectMessage, message);
}

noteSubjectForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = noteSubjectName.value.trim().replace(/\s+/g, " ");
  if (!name) {
    noteSubjectMessage.textContent = "Enter a subject name first.";
    return;
  }
  if (noteSubjects.some(subject => normalizedSubject(subject.name) === normalizedSubject(name))) {
    noteSubjectMessage.textContent = "This subject already exists. Add notes to its card.";
    return;
  }
  noteSubjects.push({id: makeId(), name});
  saveNoteSubjects(`Subject “${name}” created.`);
  noteSubjectForm.reset();
  renderNotes();
});

function makeLectureNoteForm(subject, existing) {
  const form = document.createElement("form");
  form.className = "assessment-form lecture-note-form";
  // Only constant markup here. User-provided values are assigned to form fields below.
  form.innerHTML = `
    <div class="assessment-form-title">${existing ? "Edit lecture note" : "Add a lecture note"}</div>
    <div class="assessment-form-grid">
      <label class="assessment-field assessment-wide">Lecture topic
        <input name="title" type="text" maxlength="120" placeholder="e.g. Introduction to algorithms" required>
      </label>
      <label class="assessment-field assessment-wide">Date of class (optional)
        <input name="date" type="date">
      </label>
      <label class="assessment-field assessment-wide">Your notes
        <textarea name="content" rows="7" maxlength="5000" placeholder="Write lecture notes, definitions, examples or homework reminders..." required></textarea>
      </label>
    </div>
    <p class="assessment-form-message" role="status" aria-live="polite"></p>
    <div class="assessment-form-actions">
      <button type="button" class="secondary-button note-form-cancel">Cancel</button>
      <button type="submit" class="primary-button">${existing ? "Save changes" : "+ Save note"}</button>
    </div>`;

  const title = form.elements.namedItem("title");
  const date = form.elements.namedItem("date");
  const content = form.elements.namedItem("content");
  const message = form.querySelector(".assessment-form-message");
  if (existing) {
    title.value = existing.title;
    date.value = existing.date;
    content.value = existing.content;
  }

  form.querySelector(".note-form-cancel").addEventListener("click", () => {
    activeNoteEditor = null;
    renderNotes();
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    const noteTitle = title.value.trim();
    const noteContent = content.value.trim();
    if (!noteTitle || !noteContent) {
      message.textContent = "Enter a lecture topic and your notes.";
      return;
    }
    const changes = {
      subject: subject.name,
      title: noteTitle,
      date: date.value,
      content: noteContent
    };
    if (existing) {
      const original = notes.find(note => note.id === existing.id);
      if (!original) {
        message.textContent = "This note could not be found. Please try again.";
        return;
      }
      Object.assign(original, changes);
    } else {
      notes.push({id: makeId(), ...changes});
    }
    saveNotes(existing ? "Lecture note updated." : "Lecture note saved.");
    activeNoteEditor = null;
    renderNotes();
  });
  return form;
}

function renderNotes() {
  notesBoard.replaceChildren();
  element("note-empty").hidden = noteSubjects.length > 0;
  element("note-count").textContent = String(notes.length);
  element("notes-count-label").textContent = `${notes.length} note${notes.length === 1 ? "" : "s"}`;

  [...noteSubjects].sort((a, b) => a.name.localeCompare(b.name)).forEach(subject => {
    const subjectNotes = notes.filter(note =>
      normalizedSubject(note.subject) === normalizedSubject(subject.name));
    const card = document.createElement("article");
    card.className = "subject-card";
    const header = document.createElement("div");
    header.className = "subject-card-header";
    const nameBlock = document.createElement("div");
    nameBlock.className = "subject-card-name";
    addText(nameBlock, "span", "subject-symbol", "▤");
    const nameText = document.createElement("div");
    addText(nameText, "h4", "", subject.name);
    addText(nameText, "p", "", `${subjectNotes.length} lecture note${subjectNotes.length === 1 ? "" : "s"}`);
    nameBlock.append(nameText);
    const actions = document.createElement("div");
    actions.className = "subject-card-actions";
    actions.append(makeAction("+ Add note", "subject-add-button", () => {
      activeNoteEditor = {subjectId: subject.id, id: null};
      renderNotes();
      notesBoard.querySelector('.lecture-note-form input[name="title"]')?.focus();
    }));
    actions.append(makeAction("Delete subject", "delete-button", () => {
      const question = subjectNotes.length
        ? `Delete “${subject.name}” and ALL ${subjectNotes.length} lecture notes in it?`
        : `Delete subject “${subject.name}”?`;
      if (!window.confirm(question)) return;
      notes = notes.filter(note => normalizedSubject(note.subject) !== normalizedSubject(subject.name));
      noteSubjects = noteSubjects.filter(item => item.id !== subject.id);
      activeNoteEditor = null;
      saveNotes("Notes updated.");
      saveNoteSubjects("Subject deleted.");
      renderNotes();
    }));
    header.append(nameBlock, actions);
    card.append(header);

    if (activeNoteEditor?.subjectId === subject.id) {
      const selectedNote = activeNoteEditor.id
        ? subjectNotes.find(note => note.id === activeNoteEditor.id)
        : null;
      card.append(makeLectureNoteForm(subject, selectedNote));
    }

    const list = document.createElement("ul");
    list.className = "subject-deadlines lecture-note-list";
    if (subjectNotes.length === 0) {
      const empty = document.createElement("li");
      empty.className = "subject-no-dates";
      empty.textContent = "No lecture notes yet. Click 'Add note' to create the first one.";
      list.append(empty);
    }
    [...subjectNotes].sort((a, b) => b.date.localeCompare(a.date)).forEach(note => {
      const item = document.createElement("li");
      item.className = "lecture-note-item";
      const body = document.createElement("div");
      body.className = "item-body";
      addText(body, "strong", "item-title", note.title);
      addText(body, "span", "item-meta", note.date ? `Class date: ${formatDate(note.date)}` : "Class date not specified");
      addText(body, "p", "item-content", note.content);
      const buttons = document.createElement("div");
      buttons.className = "item-actions";
      buttons.append(makeAction("Edit", "", () => {
        activeNoteEditor = {subjectId: subject.id, id: note.id};
        renderNotes();
        notesBoard.querySelector('.lecture-note-form input[name="title"]')?.focus();
      }));
      buttons.append(makeAction("Delete", "delete-button", () => {
        if (!window.confirm(`Delete lecture note “${note.title}”?`)) return;
        notes = notes.filter(value => value.id !== note.id);
        if (activeNoteEditor?.id === note.id) activeNoteEditor = null;
        saveNotes("Lecture note deleted.");
        renderNotes();
      }));
      item.append(body, buttons);
      list.append(item);
    });
    card.append(list);
    notesBoard.append(card);
  });
}

// SUBJECT AREAS & ASSESSMENTS
// Older exam dates are retained, grouped into subject areas, and assigned a
// compatible new type. Data still uses the original exam storage key.
const assessmentTypes = {
  credit: "Course credit",
  exam: "Exam",
  quiz: "Quiz / midterm",
  semester_project: "Semester project submission",
  small_project: "Exercise / small project submission"
};
const assessmentFormats = {
  closed: "Closed-ended questions",
  open: "Open-ended written questions",
  mixed: "Mixed questions",
  unknown: "Not known yet"
};
const projectTypes = new Set(["semester_project", "small_project"]);
const subjectForm = element("subject-form");
const subjectInput = element("subject-name");
const subjectMessage = element("subject-message");
const deadlineMessagePrefix = "Assessment";

let subjects = readList(SUBJECTS_KEY, value =>
  value && typeof value.id === "string" && isNonempty(value.name));
let exams = readList(EXAMS_KEY, value =>
  value && typeof value.id === "string" && isNonempty(value.subject) &&
  isNonempty(value.name) && typeof value.date === "string" &&
  typeof value.time === "string");
let activeAssessmentEditor = null; // {subjectId, id: null | string}

function getAssessmentType(oldName) {
  const label = (oldName || "").toLowerCase();
  if (label.includes("project") && label.includes("semester")) return "semester_project";
  if (label.includes("project") || label.includes("exercise")) return "small_project";
  if (label.includes("quiz") || label.includes("midterm")) return "quiz";
  if (label.includes("course test") || label.includes("course credit")) return "credit";
  return "exam";
}

// Migrate old saved dates into the new subject/assessment model without
// throwing away names or deadlines. An unknown test format remains "unknown".
exams.forEach(exam => {
  if (!Object.hasOwn(assessmentTypes, exam.type)) {
    exam.type = getAssessmentType(exam.name);
  }
  if (typeof exam.details !== "string") exam.details = "";
  if (!projectTypes.has(exam.type) && !Object.hasOwn(assessmentFormats, exam.format)) {
    exam.format = "unknown";
  }
  if (projectTypes.has(exam.type)) exam.format = "";
});

// Existing exams can contain subjects saved before the subject-card redesign.
// Make these subjects visible even if no separate subjects list existed.
exams.forEach(exam => {
  if (!subjects.some(subject => subject.name.toLocaleLowerCase() === exam.subject.toLocaleLowerCase())) {
    subjects.push({id:makeId(), name:exam.subject});
  }
});

function saveSubjectData(message = "Subjects updated.") {
  persist(SUBJECTS_KEY, subjects, subjectMessage, message);
}
function saveExamData(message = "Deadline saved in this browser.") {
  persist(EXAMS_KEY, exams, subjectMessage, message);
}

subjectForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = subjectInput.value.trim().replace(/\s+/g, " ");
  if (!name) {
    subjectMessage.textContent = "Enter a subject name first.";
    return;
  }
  if (subjects.some(subject => subject.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    subjectMessage.textContent = "This subject already exists. Add deadlines inside its card.";
    return;
  }
  const subject = {id:makeId(), name};
  subjects.push(subject);
  saveSubjectData(`Subject “${name}” created.`);
  subjectForm.reset();
  renderExams();
});

function renderAssessmentForm(subject, existing) {
  const form = document.createElement("form");
  form.className = "assessment-form";
  // The HTML below is a constant template, not interpolated user input.
  form.innerHTML = `
    <div class="assessment-form-title">${existing ? "Edit deadline" : "Add a deadline"}</div>
    <div class="assessment-form-grid">
      <label class="assessment-field assessment-wide">Assessment / submission type
        <select name="type" required>
          <option value="" disabled selected>Choose a type</option>
          <option value="credit">Course credit</option>
          <option value="exam">Exam</option>
          <option value="quiz">Quiz / midterm</option>
          <option value="semester_project">Semester project submission</option>
          <option value="small_project">Exercise / small project submission</option>
        </select>
      </label>
      <label class="assessment-field assessment-wide assessment-format-wrap" hidden>Assessment format
        <select name="format">
          <option value="" disabled selected>Choose a format</option>
          <option value="closed">Closed-ended questions test</option>
          <option value="open">Open-ended written questions test</option>
          <option value="mixed">Mixed test (closed + open questions)</option>
          <option value="unknown">Not known yet</option>
        </select>
      </label>
      <label class="assessment-field">Date
        <input name="date" type="date" required>
      </label>
      <label class="assessment-field">Time (optional)
        <input name="time" type="time">
      </label>
      <label class="assessment-field assessment-wide">Topic / project name (optional)
        <input name="details" maxlength="180" placeholder="e.g. Final project presentation or exercises 1–5">
      </label>
    </div>
    <p class="assessment-form-message" role="status" aria-live="polite"></p>
    <div class="assessment-form-actions">
      <button type="button" class="secondary-button assessment-cancel">Cancel</button>
      <button type="submit" class="primary-button">${existing ? "Save changes" : "+ Save deadline"}</button>
    </div>`;
  const type = form.elements.namedItem("type");
  const format = form.elements.namedItem("format");
  const formatWrap = form.querySelector(".assessment-format-wrap");
  const date = form.elements.namedItem("date");
  const time = form.elements.namedItem("time");
  const details = form.elements.namedItem("details");
  const message = form.querySelector(".assessment-form-message");

  function syncFormat() {
    const applicable = Boolean(type.value) && !projectTypes.has(type.value);
    formatWrap.hidden = !applicable;
    format.required = applicable;
    if (!applicable) format.value = "";
  }
  type.addEventListener("change", syncFormat);
  if (existing) {
    type.value = existing.type;
    syncFormat();
    format.value = projectTypes.has(existing.type) ? "" : existing.format;
    date.value = existing.date;
    time.value = existing.time;
    details.value = existing.details;
  } else {
    syncFormat();
  }

  form.querySelector(".assessment-cancel").addEventListener("click", () => {
    activeAssessmentEditor = null;
    renderExams();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!Object.hasOwn(assessmentTypes, type.value) || !date.value) {
      message.textContent = "Choose a type and date.";
      return;
    }
    if (!projectTypes.has(type.value) && !Object.hasOwn(assessmentFormats, format.value)) {
      message.textContent = "Choose the assessment format, or 'Not known yet'.";
      return;
    }
    const payload = {
      subject:subject.name,
      name:assessmentTypes[type.value],
      type:type.value,
      format:projectTypes.has(type.value) ? "" : format.value,
      date:date.value,
      time:time.value,
      details:details.value.trim()
    };
    if (existing) {
      const target = exams.find(exam => exam.id === existing.id);
      if (target) Object.assign(target, payload);
    } else {
      exams.push({id:makeId(), ...payload});
    }
    saveExamData(existing ? "Deadline updated." : "Deadline added.");
    activeAssessmentEditor = null;
    renderExams();
  });
  return form;
}

function renderExams() {
  const board = element("subjects-board");
  board.replaceChildren();
  const today = todayDate();
  const upcoming = exams.filter(exam => exam.date >= today).length;
  element("upcoming-exam-count").textContent = String(upcoming);
  element("exams-count-label").textContent =
    `${exams.length} deadline${exams.length === 1 ? "" : "s"}`;
  element("exams-empty").hidden = subjects.length > 0;

  [...subjects].sort((a, b) => a.name.localeCompare(b.name)).forEach(subject => {
    const subjectExams = exams.filter(exam =>
      exam.subject.toLocaleLowerCase() === subject.name.toLocaleLowerCase());
    const card = document.createElement("article");
    card.className = "subject-card";
    const header = document.createElement("div");
    header.className = "subject-card-header";
    const titleBlock = document.createElement("div");
    titleBlock.className = "subject-card-name";
    addText(titleBlock,"span","subject-symbol","▦");
    const titleText = document.createElement("div");
    addText(titleText,"h4","",subject.name);
    addText(titleText,"p","",`${subjectExams.length} scheduled date${subjectExams.length === 1 ? "" : "s"}`);
    titleBlock.append(titleText);
    const actions = document.createElement("div");
    actions.className = "subject-card-actions";
    actions.append(makeAction("+ Add deadline", "subject-add-button", () => {
      activeAssessmentEditor = {subjectId:subject.id, id:null};
      renderExams();
      board.querySelector(".assessment-form select[name=type]")?.focus();
    }));
    actions.append(makeAction("Delete subject", "delete-button", () => {
      const prompt = subjectExams.length
        ? `Delete “${subject.name}” AND all ${subjectExams.length} scheduled deadlines?`
        : `Delete subject “${subject.name}”?`;
      if (!window.confirm(prompt)) return;
      exams = exams.filter(exam => exam.subject.toLocaleLowerCase() !== subject.name.toLocaleLowerCase());
      subjects = subjects.filter(item => item.id !== subject.id);
      activeAssessmentEditor = null;
      saveExamData("Deadlines updated.");
      saveSubjectData("Subject deleted.");
      renderExams();
    }));
    header.append(titleBlock, actions);
    card.append(header);

    if (activeAssessmentEditor?.subjectId === subject.id) {
      const existing = activeAssessmentEditor.id
        ? subjectExams.find(exam => exam.id === activeAssessmentEditor.id)
        : null;
      card.append(renderAssessmentForm(subject, existing));
    }

    const list = document.createElement("ul");
    list.className = "subject-deadlines";
    if (!subjectExams.length) {
      const empty = document.createElement("li");
      empty.className = "subject-no-dates";
      empty.textContent = "No dates yet. Click 'Add deadline' to schedule one.";
      list.append(empty);
    }
    subjectExams
      .sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      .forEach(exam => {
        const item = document.createElement("li");
        item.className = "deadline-item";
        const dateChip = document.createElement("div");
        dateChip.className = "deadline-date";
        const [year, month, day] = exam.date.split("-");
        addText(dateChip, "strong", "", day || "—");
        addText(dateChip, "span", "", month && year ? formatDate(exam.date).split(" ").slice(1).join(" ") : exam.date);
        const info = document.createElement("div");
        info.className = "deadline-info";
        addText(info,"strong","item-title",exam.name);
        addText(info,"span","item-meta",`${formatDate(exam.date)}${exam.time ? ` · ${exam.time}` : ""}`);
        if (exam.details) addText(info,"p","item-content",exam.details);
        if (!projectTypes.has(exam.type)) {
          addText(info,"span","deadline-format",`Format: ${assessmentFormats[exam.format] || "Not known yet"}`);
        }
        const status = addText(info,"span","status-pill",exam.date < today ? "Past" : exam.date === today ? "Today" : "Upcoming");
        if (exam.date < today) status.classList.add("is-past");
        if (exam.date === today) status.classList.add("is-today");
        const buttons = document.createElement("div");
        buttons.className = "item-actions";
        buttons.append(makeAction("Edit", "", () => {
          activeAssessmentEditor = {subjectId:subject.id,id:exam.id};
          renderExams();
          board.querySelector(".assessment-form select[name=type]")?.focus();
        }));
        buttons.append(makeAction("Delete", "delete-button", () => {
          if (!window.confirm(`Delete this deadline for ${subject.name}?`)) return;
          exams = exams.filter(item => item.id !== exam.id);
          if (activeAssessmentEditor?.id === exam.id) activeAssessmentEditor = null;
          saveExamData("Deadline deleted.");
          renderExams();
        }));
        item.append(dateChip,info,buttons);
        list.append(item);
      });
    card.append(list);
    board.append(card);
  });
}

updateTaskInput();
renderTasks();
renderNotes();
renderExams();

