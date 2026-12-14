import { addDays, isDay } from "./dates.js";

export const PRIORITIES = ["high", "normal", "low"];
export const LIMITS = { title: 150, notes: 2000, name: 60 };
const LINES = 6;

const newId = () => crypto.randomUUID();
const tidy = (text) => text.trim().replace(/\s+/g, " ");

export class Todo {
  constructor({ id = newId(), title, notes = "", due = "", priority = "normal", done = null }) {
    Object.assign(this, { id, title, notes, due, priority, done });
  }

  // `done` is the moment it was finished, so finished to-dos keep their order.
  toggle(now = Date.now()) {
    this.done = this.done === null ? now : null;
  }
}

export class List {
  constructor({ id = newId(), name, line = 0, todos = [] }) {
    Object.assign(this, { id, name, line, todos });
  }

  // Soonest first, undated last. On the same day, high priority comes first.
  get left() {
    const key = (todo) => `${todo.due || "9999"} ${PRIORITIES.indexOf(todo.priority)}`;
    return this.todos.filter((todo) => todo.done === null).sort((a, b) => key(a).localeCompare(key(b)));
  }

  get finished() {
    return this.todos.filter((todo) => todo.done !== null).sort((a, b) => a.done - b.done);
  }
}

export class Planner {
  constructor(lists = [new List({ name: "Everyday" })], currentId = lists[0].id) {
    this.lists = lists;
    this.currentId = currentId;
  }

  get current() {
    return this.lists.find((list) => list.id === this.currentId) ?? this.lists[0];
  }

  open(listId) {
    this.currentId = listId;
  }

  find(todoId) {
    for (const list of this.lists) {
      const todo = list.todos.find(({ id }) => id === todoId);
      if (todo) return { list, todo };
    }
    return null;
  }

  addList(name) {
    const used = this.lists.map((list) => list.line);
    const free = [...Array(LINES).keys()].find((line) => !used.includes(line));
    const list = new List({ name, line: free ?? this.lists.length % LINES });
    this.lists.push(list);
    this.currentId = list.id;
    return list;
  }

  // The first list always stays, so a to-do has somewhere to go.
  removeList(listId) {
    const index = this.lists.findIndex((list) => list.id === listId);
    if (index < 1) return null;
    const [list] = this.lists.splice(index, 1);
    if (this.currentId === listId) this.currentId = this.lists[0].id;
    return { list, index };
  }

  putListBack({ list, index }) {
    this.lists.splice(index, 0, list);
    this.currentId = list.id;
  }

  #listOrFirst(listId) {
    return this.lists.find((list) => list.id === listId) ?? this.lists[0];
  }

  // Changes the to-do with this id, or adds a new one if there is none.
  save({ title, notes, due, priority, listId }, todoId) {
    const target = this.#listOrFirst(listId);
    const found = this.find(todoId);
    const todo = found?.todo ?? new Todo({ title });
    Object.assign(todo, { title, notes, due, priority });
    if (found?.list !== target) {
      if (found) found.list.todos = found.list.todos.filter((other) => other !== todo);
      target.todos.push(todo);
    }
    return todo;
  }

  remove(todoId) {
    const found = this.find(todoId);
    if (!found) return null;
    const index = found.list.todos.indexOf(found.todo);
    found.list.todos.splice(index, 1);
    return { todo: found.todo, index, listId: found.list.id };
  }

  putBack({ todo, index, listId }) {
    this.#listOrFirst(listId).todos.splice(index, 0, todo);
  }
}

/* Reading the forms */
export function readTodo({ title, notes, due, priority, listId, halfDate = false }) {
  const values = { title: tidy(title), notes: notes.trim(), due, priority, listId };
  const errors = {};
  if (!values.title) errors.title = "Type what needs doing.";
  else if (values.title.length > LIMITS.title) {
    errors.title = `Keep it to ${LIMITS.title} characters. The rest can go in notes.`;
  }
  if (values.notes.length > LIMITS.notes) errors.notes = `Keep the notes to ${LIMITS.notes} characters.`;
  if (halfDate) errors.due = "Finish the date, or clear it.";
  else if (due && !isDay(due)) errors.due = "Pick a date between 2000 and 2099.";
  if (!PRIORITIES.includes(priority)) values.priority = "normal";
  return { values, errors };
}

export function readListName(typed, lists) {
  const name = tidy(typed);
  const taken = lists.find((list) => list.name.toLowerCase() === name.toLowerCase());
  if (!name) return { name, error: "Type a name for the list." };
  if (name.length > LIMITS.name) return { name, error: `Keep the name to ${LIMITS.name} characters.` };
  if (taken) return { name, error: `You already have a list called ${taken.name}.` };
  return { name, error: "" };
}

/* Saved data comes back as plain objects, or as anything at all if it was damaged. */
const isText = (value, limit) => typeof value === "string" && value.trim() !== "" && value.length <= limit;

function reviveTodo(raw) {
  if (!isText(raw?.id, 100) || !isText(raw.title, LIMITS.title)) return null;
  return new Todo({
    id: raw.id,
    title: raw.title,
    notes: isText(raw.notes, LIMITS.notes) ? raw.notes : "",
    due: typeof raw.due === "string" && isDay(raw.due) ? raw.due : "",
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : "normal",
    done: Number.isFinite(raw.done) ? raw.done : null,
  });
}

function reviveList(raw) {
  if (!isText(raw?.id, 100) || !isText(raw.name, LIMITS.name) || !Array.isArray(raw.todos)) return null;
  return new List({
    id: raw.id,
    name: raw.name,
    line: Number.isInteger(raw.line) && raw.line >= 0 && raw.line < LINES ? raw.line : 0,
    todos: raw.todos.map(reviveTodo),
  });
}

export function revive(raw) {
  const found = Array.isArray(raw?.lists) ? raw.lists.map(reviveList) : [];
  const lists = found.filter(Boolean);
  let damaged = lists.length === 0 || lists.length < found.length;
  for (const list of lists) {
    const whole = list.todos.filter(Boolean);
    if (whole.length < list.todos.length) damaged = true;
    list.todos = whole;
  }
  return { planner: lists.length ? new Planner(lists, raw.currentId) : new Planner(), damaged };
}

export function addExamples(planner, today) {
  const everyday = planner.lists[0];
  everyday.todos.push(
    new Todo({ title: "Return the library books", due: addDays(today, -2), priority: "high" }),
    new Todo({ title: "Buy flour and yeast", due: today, notes: "The strong white kind, two bags" }),
    new Todo({ title: "Call the bike shop", due: addDays(today, 1) }),
    new Todo({ title: "Sort the photo drawer", priority: "low" }),
    new Todo({ title: "Water the tomatoes", due: today, done: Date.now() }),
  );
  const fair = planner.addList("Science fair");
  fair.todos.push(
    new Todo({ title: "Ask for a table by the window", due: addDays(today, 3) }),
    new Todo({ title: "Print the labels", due: addDays(today, 9), priority: "high" }),
  );
  planner.open(everyday.id);
}
