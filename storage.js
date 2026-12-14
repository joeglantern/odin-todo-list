import { Planner, revive } from "./todos.js";

export const KEY = "todo-list";
export const BROKEN_KEY = "todo-list-damaged";

// `store` is a function, because even touching localStorage can throw when it is blocked.
export function load(store) {
  let text;
  try {
    text = store().getItem(KEY);
  } catch {
    return { planner: new Planner(), problem: "blocked" };
  }
  if (text === null) return { planner: new Planner(), problem: null };

  let raw = null;
  try {
    raw = JSON.parse(text);
  } catch {
    // revive() treats null as damaged
  }
  const { planner, damaged } = revive(raw);
  if (!damaged) return { planner, problem: null };
  try {
    store().setItem(BROKEN_KEY, text);
    return { planner, problem: "damaged" };
  } catch {
    return { planner, problem: "damaged-no-copy" };
  }
}

export function save(store, planner) {
  try {
    store().setItem(KEY, JSON.stringify(planner));
    return true;
  } catch {
    return false;
  }
}
