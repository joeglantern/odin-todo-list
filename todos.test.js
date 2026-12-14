import test from "node:test";
import assert from "node:assert/strict";
import { addDays, describeDue, isDay } from "./dates.js";
import { BROKEN_KEY, KEY, load, save } from "./storage.js";
import { addExamples, Planner, readListName, readTodo } from "./todos.js";

const DAY = "2026-12-14";
const fields = (more) => ({ title: "A", notes: "", due: "", priority: "normal", ...more });
const titles = (todos) => todos.map((todo) => todo.title);

function fakeStore(start = {}) {
  const kept = new Map(Object.entries(start));
  return () => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), kept });
}

test("a new planner has one default list, and to-dos go there", () => {
  const planner = new Planner();
  planner.save(fields());
  assert.deepEqual(titles(planner.lists[0].todos), ["A"]);
  assert.equal(planner.current.name, "Everyday");
});

test("the next to-do is the soonest, then the most important, with undated ones last", () => {
  const planner = new Planner();
  planner.save(fields({ title: "undated high", priority: "high" }));
  planner.save(fields({ title: "today low", due: DAY, priority: "low" }));
  planner.save(fields({ title: "late", due: "2026-12-01" }));
  planner.save(fields({ title: "today high", due: DAY, priority: "high" }));
  assert.deepEqual(titles(planner.current.left), ["late", "today high", "today low", "undated high"]);
});

test("finished to-dos leave the route and stay in the order they were finished", () => {
  const planner = new Planner();
  const [a, b] = ["A", "B"].map((title) => planner.save(fields({ title })));
  b.toggle(1);
  a.toggle(2);
  assert.deepEqual(titles(planner.current.finished), ["B", "A"]);
  assert.equal(planner.current.left.length, 0);
  a.toggle();
  assert.deepEqual(titles(planner.current.left), ["A"]);
});

test("changing a to-do can move it to another list without copying it", () => {
  const planner = new Planner();
  const todo = planner.save(fields());
  const fair = planner.addList("Fair");
  planner.save(fields({ title: "B", listId: fair.id }), todo.id);
  assert.equal(planner.lists[0].todos.length, 0);
  assert.equal(fair.todos[0], todo);
  assert.equal(todo.title, "B");
});

test("a deleted to-do and a deleted list go back where they were", () => {
  const planner = new Planner();
  const [a] = ["A", "B"].map((title) => planner.save(fields({ title })));
  const removed = planner.remove(a.id);
  assert.deepEqual(titles(planner.current.todos), ["B"]);
  planner.putBack(removed);
  assert.deepEqual(titles(planner.current.todos), ["A", "B"]);

  const list = planner.addList("Fair");
  planner.addList("Move");
  planner.putListBack(planner.removeList(list.id));
  assert.deepEqual(planner.lists.map(({ name }) => name), ["Everyday", "Fair", "Move"]);
  assert.equal(planner.current, list);
});

test("the default list can't be deleted", () => {
  const planner = new Planner();
  assert.equal(planner.removeList(planner.lists[0].id), null);
  assert.equal(planner.lists.length, 1);
});

test("saved data comes back as working objects", () => {
  const store = fakeStore();
  const planner = new Planner();
  addExamples(planner, DAY);
  assert.equal(save(store, planner), true);
  const { planner: loaded, problem } = load(store);
  assert.equal(problem, null);
  assert.equal(JSON.stringify(loaded), JSON.stringify(planner));
  loaded.current.left[0].toggle();
  assert.equal(loaded.current.finished.length, 2);
});

test("missing, damaged and blocked storage never stop the app", () => {
  assert.equal(load(fakeStore()).problem, null);
  for (const text of ["{oops", "null", "7", "[]", '{"lists":[]}', '{"lists":[null]}', '{"lists":[{"id":"x","name":"y"}]}']) {
    const store = fakeStore({ [KEY]: text });
    const { planner, problem } = load(store);
    assert.equal(problem, "damaged", text);
    assert.equal(planner.current.name, "Everyday");
    assert.equal(store().kept.get(BROKEN_KEY), text);
  }
  const blocked = () => {
    throw new Error("SecurityError");
  };
  assert.equal(load(blocked).problem, "blocked");
  assert.equal(save(blocked, new Planner()), false);
});

test("one damaged to-do doesn't take the others with it", () => {
  const odd = { id: "1", title: "Good", due: "soon", priority: "huge", done: "yes" };
  const saved = { lists: [{ id: "l", name: "L", line: 99, todos: [odd, { id: "2" }, null] }] };
  const { planner, problem } = load(fakeStore({ [KEY]: JSON.stringify(saved) }));
  assert.equal(problem, "damaged");
  const [todo] = planner.current.left;
  assert.deepEqual([todo.title, todo.due, todo.priority, todo.done, planner.current.line], ["Good", "", "normal", null, 0]);
});

test("the form says what is wrong in words", () => {
  assert.equal(readTodo(fields({ title: "  " })).errors.title, "Type what needs doing.");
  assert.match(readTodo(fields({ title: "a".repeat(151) })).errors.title, /150/);
  assert.match(readTodo(fields({ halfDate: true })).errors.due, /Finish/);
  assert.match(readTodo(fields({ due: "0002-01-01" })).errors.due, /2000/);
  assert.equal(readTodo(fields({ title: " Buy   milk " })).values.title, "Buy milk");
});

test("list names must be new and not empty", () => {
  const { lists } = new Planner();
  assert.match(readListName(" ", lists).error, /Type a name/);
  assert.match(readListName("everyday", lists).error, /already/);
  assert.deepEqual(readListName(" Science  fair ", lists), { name: "Science fair", error: "" });
});

test("dates read the way people say them", () => {
  const said = [-2, -1, 0, 1, 4, 7, 18].map((days) => describeDue(addDays(DAY, days), DAY));
  assert.deepEqual(said, ["2 days late", "1 day late", "Today", "Tomorrow", "Friday", "21 December", "1 January 2027"]);
  assert.equal(describeDue("", DAY), "No date");
  assert.deepEqual(["2026-02-30", "2028-02-29", "x"].map(isDay), [false, true, false]);
});
