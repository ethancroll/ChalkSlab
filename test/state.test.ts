import { expect, test } from "bun:test";
import { BoardState } from "../src/client/state";
import type { Item } from "../src/model";

const note = { id: "a", revision: 0, text: "One", x: 0, y: 0 };

test("typing during a save keeps the newer draft and advances its base revision", () => {
  const state = new BoardState();
  state.edit(note);
  const request = state.request();
  state.edit({ ...note, text: "One\n\nTwo" });
  state.receive(request, {
    revision: 2,
    items: [{ ...note, revision: 2 }],
    conflicts: [],
    reset: false,
  });
  expect(state.request().changes).toEqual([{ ...note, text: "One\n\nTwo", revision: 2 }]);
});

test("concurrent moves need review even when the text matches", () => {
  const state = new BoardState();
  state.revision = 2;
  const local = { ...note, revision: 2, x: -32.5 };
  const remote = { ...note, revision: 3, y: 80 };
  state.edit(local);
  state.receive(state.request(), {
    revision: 3,
    items: [remote],
    conflicts: [note.id],
    reset: false,
  });
  expect(state.conflicts.get(note.id)).toEqual(remote);
  expect(state.items.get(note.id)).toEqual(local);
  state.resolve(remote, local);
  expect(state.request().changes).toEqual([{ ...local, revision: 3 }]);
});

test("a remote edit during a poll cannot overwrite typing or a subsequent merge", () => {
  const state = new BoardState();
  const request = state.request();
  const remote = { ...note, revision: 2, text: "Two" };
  state.edit(note);
  state.receive(request, { revision: 2, items: [remote], reset: true, conflicts: [] });
  expect(state.items.get("a")).toEqual(note);
  expect(state.unsaved).toBe(true);
  expect(state.request().changes).toEqual([]);
  state.receive(state.request(), {
    revision: 3,
    items: [{ ...remote, revision: 3, text: "Three" }],
    reset: false,
    conflicts: [],
  });
  state.resolve(remote, { ...note, text: "One\nTwo" });
  expect(state.request().changes).toEqual([{ ...note, revision: 2, text: "One\nTwo" }]);
});

test("choosing the remote stroke preserves its points and clears the pending edit", () => {
  const state = new BoardState();
  const stroke: Item = {
    ...note,
    text: "",
    drawing: { kind: "pen", color: "ink", width: 2, points: [{ x: -3, y: 1 }] },
  };
  const remote: Item = {
    ...stroke,
    revision: 2,
    drawing: { kind: "pen", color: "ink", width: 2, points: [{ x: -3, y: 2 }] },
  };
  state.edit(stroke);
  state.receive(state.request(), { revision: 2, items: [remote], conflicts: ["a"], reset: false });
  expect(state.conflicts.get("a")).toEqual(remote);
  state.resolve(remote, remote);
  expect(state.items.get("a")).toEqual(remote);
  expect(state.unsaved).toBe(false);
});
