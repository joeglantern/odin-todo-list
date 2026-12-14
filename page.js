import { describeDue, daysUntil, toDay } from "./dates.js";
import { KEY, load, save } from "./storage.js";
import { addExamples, readListName, readTodo } from "./todos.js";

const FIELDS = ["title", "notes", "due", "priority", "listId"];
const CHECKED = ["title", "notes", "due"];
const PROBLEMS = {
  blocked: "This browser won’t let the page save. Your to-dos will be gone when you close it.",
  damaged: "Some saved to-dos were damaged and couldn’t be read. A copy of the old data is kept in this browser.",
  "damaged-no-copy": "Some saved to-dos were damaged and couldn’t be read.",
};

const byId = (id) => document.getElementById(id);
const store = () => window.localStorage;
const today = () => toDay(new Date());

const main = document.querySelector("main");
const undo = byId("undo");
const dialog = byId("edit");
const form = dialog.querySelector("form");
const newList = byId("new-list");
const listForm = newList.querySelector("form");

const start = load(store);
let { planner } = start;
let showFinished = false;
let takeBack = null;
let editing = null;
const drafts = new Map();

function make(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

/* Drawing */
function makeListItem(list) {
  const button = make("button");
  button.type = "button";
  button.dataset.list = list.id;
  button.dataset.line = list.line;
  if (list === planner.current) button.setAttribute("aria-current", "true");
  button.append(make("span", list.name));
  if (list.todos.length) button.append(make("span", list.left.length ? `${list.left.length} left` : "All done", "count"));
  const item = make("li");
  item.append(button);
  return item;
}

function makeStop(todo) {
  const stop = make("li", "", "stop");
  stop.dataset.id = todo.id;
  stop.dataset.priority = todo.priority;

  const box = make("input");
  box.type = "checkbox";
  box.checked = todo.done !== null;
  box.setAttribute("aria-label", `${todo.title}, done`);
  const tick = make("label", "", "tick");
  tick.append(box);

  const open = make("button", "", "open");
  open.type = "button";
  open.append(make("strong", todo.title));
  if (todo.done === null) {
    const late = todo.due && daysUntil(todo.due, today()) < 0;
    const priority = todo.priority === "normal" ? "" : `, ${todo.priority} priority`;
    open.append(make("span", describeDue(todo.due, today()) + priority, late ? "due late" : "due"));
    if (todo.notes) open.append(make("span", todo.notes, "notes"));
  }
  stop.append(tick, open);
  return stop;
}

function draw() {
  const { current, lists } = planner;
  const { left, finished } = current;
  byId("lists").replaceChildren(...lists.map(makeListItem));
  main.dataset.line = current.line;
  byId("name").textContent = current.name;

  byId("left").hidden = left.length === 0;
  byId("left").replaceChildren(...left.map(makeStop));
  byId("finished").hidden = !showFinished || finished.length === 0;
  byId("finished").replaceChildren(...(showFinished ? finished.map(makeStop) : []));

  const toggle = byId("show-finished");
  toggle.hidden = finished.length === 0;
  toggle.textContent = `${showFinished ? "Hide" : "Show"} ${finished.length} done`;

  byId("add").hidden = left.length === 0;
  byId("saved").hidden = left.length === 0;
  byId("fresh").hidden = left.length > 0;
  byId("kept").hidden = finished.length > 0;
  byId("empty").textContent = finished.length ? "All done here." : "Nothing on this list yet.";
  byId("examples").hidden = lists.length > 1 || lists[0].todos.length > 0;
  byId("delete-list").hidden = current === lists[0];
}

// With nothing left to do, the button sits on the road instead of at the top.
const addButton = () => byId(planner.current.left.length ? "add" : "add-first");
const moving = () => [...main.querySelectorAll(".van, .stop")];

// Redraws, then slides the van and every stage from where they were.
function redraw() {
  const before = new Map(moving().map((item) => [item.dataset.id, item.getBoundingClientRect().top]));
  draw();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const item of moving()) {
    if (!before.has(item.dataset.id)) continue;
    const distance = before.get(item.dataset.id) - item.getBoundingClientRect().top;
    if (distance) {
      item.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], {
        duration: 300,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
    }
  }
}

function say(text, undoWith = null) {
  byId("said").textContent = text;
  takeBack = undoWith;
  undo.hidden = !undoWith;
}

// Every change goes through here, so nothing changes without being saved.
function change(action, message, undoWith = null) {
  action();
  const saved = save(store, planner);
  redraw();
  say(saved ? message : `${message} It couldn’t be saved, so it will be gone when you close this page.`, undoWith);
}

function focusStop(id, part) {
  const stop = main.querySelector(`.stop[data-id="${CSS.escape(id ?? "")}"]`);
  (stop?.querySelector(part) ?? addButton()).focus();
}

/* Lists */
byId("lists").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  planner.open(button.dataset.list);
  save(store, planner);
  showFinished = false;
  draw();
  say("");
  byId("lists").querySelector("[aria-current]").focus();
});

function showListError(error) {
  const input = listForm.elements.name;
  byId("name-error").textContent = error;
  byId("name-error").hidden = !error;
  if (error) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

newList.addEventListener("toggle", () => {
  if (newList.open) listForm.elements.name.focus();
});

listForm.addEventListener("input", (event) => {
  if (event.target.hasAttribute("aria-invalid")) showListError(readListName(event.target.value, planner.lists).error);
});

listForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const { name, error } = readListName(listForm.elements.name.value, planner.lists);
  showListError(error);
  if (error) {
    listForm.elements.name.focus();
    return;
  }
  showFinished = false;
  change(() => planner.addList(name), `Added the list ${name}.`);
  listForm.reset();
  newList.open = false;
  addButton().focus();
});

byId("delete-list").addEventListener("click", () => {
  const { name, id } = planner.current;
  let removed;
  change(
    () => {
      removed = planner.removeList(id);
    },
    `Deleted the list ${name} and everything on it.`,
    () => {
      change(() => planner.putListBack(removed), `${name} is back.`);
      byId("delete-list").focus();
    },
  );
  undo.focus();
});

/* The route */
function flip(todo, undoWith) {
  const message = todo.done === null ? `${todo.title} is done.` : `${todo.title} is back on the route.`;
  change(() => todo.toggle(), message, undoWith);
}

main.addEventListener("change", (event) => {
  const stop = event.target.closest(".stop");
  if (!stop) return;
  const { todo } = planner.find(stop.dataset.id);
  const next = (stop.nextElementSibling ?? stop.previousElementSibling)?.dataset.id;
  flip(todo, () => {
    flip(todo);
    focusStop(todo.id, "input");
  });
  focusStop(next, "input");
});

byId("show-finished").addEventListener("click", () => {
  showFinished = !showFinished;
  redraw();
});

byId("examples").addEventListener("click", () => {
  change(() => addExamples(planner, today()), "Added a few examples. Change or delete them as you like.");
  addButton().focus();
});

undo.addEventListener("click", () => takeBack());

/* Adding and changing */
const typed = () => ({
  ...Object.fromEntries(FIELDS.map((name) => [name, form.elements[name].value])),
  halfDate: form.elements.due.validity.badInput,
});

function showErrors(errors) {
  for (const name of CHECKED) {
    const error = byId(`${name}-error`);
    error.textContent = errors[name] ?? "";
    error.hidden = !errors[name];
    if (errors[name]) form.elements[name].setAttribute("aria-invalid", "true");
    else form.elements[name].removeAttribute("aria-invalid");
  }
}

function openForm(todo = null) {
  editing = todo?.id ?? null;
  byId("edit-title").textContent = todo ? "Change this to-do" : "Add a to-do";
  byId("save").textContent = todo ? "Save" : "Add it";
  byId("delete").hidden = !todo;

  const blank = { title: "", notes: "", due: "", priority: "normal" };
  const values = { ...blank, ...todo, listId: planner.current.id, ...drafts.get(editing) };
  if (!planner.lists.some(({ id }) => id === values.listId)) values.listId = planner.current.id;
  form.elements.listId.replaceChildren(...planner.lists.map((list) => new Option(list.name, list.id)));
  for (const name of FIELDS) form.elements[name].value = values[name];
  showErrors({});
  dialog.showModal();
}

for (const id of ["add", "add-first"]) byId(id).addEventListener("click", () => openForm());

main.addEventListener("click", (event) => {
  const open = event.target.closest(".open");
  if (open) openForm(planner.find(open.closest(".stop").dataset.id).todo);
});

// Escape keeps what was typed for next time. Cancel throws it away.
dialog.addEventListener("cancel", () => drafts.set(editing, typed()));

byId("cancel").addEventListener("click", () => {
  drafts.delete(editing);
  dialog.close();
});

// Once a field has been marked wrong, its message follows the typing.
form.addEventListener("input", (event) => {
  if (!event.target.hasAttribute("aria-invalid")) return;
  const { errors } = readTodo(typed());
  const marked = CHECKED.filter((name) => form.elements[name].hasAttribute("aria-invalid"));
  showErrors(Object.fromEntries(marked.map((name) => [name, errors[name]])));
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const { values, errors } = readTodo(typed());
  showErrors(errors);
  const firstWrong = CHECKED.find((name) => errors[name]);
  if (firstWrong) {
    form.elements[firstWrong].focus();
    return;
  }
  const verb = planner.find(editing) ? "Saved" : "Added";
  const elsewhere = values.listId === planner.current.id ? "" : ` on ${form.elements.listId.selectedOptions[0].text}`;
  drafts.delete(editing);
  dialog.close();
  let todo;
  change(() => {
    todo = planner.save(values, editing);
  }, `${verb} ${values.title}${elsewhere}.`);
  focusStop(todo.id, ".open");
});

byId("delete").addEventListener("click", () => {
  const { todo } = planner.find(editing) ?? {};
  drafts.delete(editing);
  dialog.close();
  if (!todo) return;
  let removed;
  change(
    () => {
      removed = planner.remove(todo.id);
    },
    `Deleted ${todo.title}.`,
    () => {
      change(() => planner.putBack(removed), `${todo.title} is back.`);
      focusStop(todo.id, ".open");
    },
  );
  undo.focus();
});

/* Keeping up with other tabs and with midnight */
window.addEventListener("storage", (event) => {
  if (event.key !== KEY && event.key !== null) return;
  const { currentId } = planner;
  ({ planner } = load(store));
  planner.open(currentId);
  draw();
  say("Your to-dos changed in another tab. This page now matches.");
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) draw();
});

draw();
if (start.problem) say(PROBLEMS[start.problem]);
