import { expect, setSystemTime, test } from "bun:test";
import { deletion } from "../src/model";
import { openStore } from "../src/server/store";

const note = { id: "a", revision: 0, text: "Beans\n\nPeas\n", x: 12, y: 20 };

test("retries are idempotent and a conflict doesn't discard a different note", () => {
  const store = openStore(":memory:");
  const { id } = store.create();
  const request = { revision: 1, changes: [note] };
  const saved = store.sync(id, request);
  expect(store.sync(id, request)).toEqual(saved);
  expect(store.sync(id, { revision: 2, changes: [] })?.items).toEqual([]);

  const other = { ...note, id: "b" };
  expect(store.sync(id, { revision: 1, changes: [{ ...note, text: "Carrots" }, other] })).toEqual({
    revision: 3,
    reset: false,
    conflicts: ["a"],
    items: [
      { ...note, revision: 2 },
      { ...other, revision: 3 },
    ],
  });
  expect(store.sync(store.create().id, { revision: 1, changes: [] })?.items).toEqual([]);
  store.close();
});

test("clients that missed an expired deletion refresh without losing pending notes", () => {
  const store = openStore(":memory:");
  try {
    const { id } = store.create();
    store.sync(id, { revision: 1, changes: [note] });
    const deletion = { ...note, revision: 2, text: "" };
    store.sync(id, { revision: 2, changes: [deletion] });
    expect(store.sync(id, { revision: 2, changes: [] })?.items).toEqual([
      { ...deletion, revision: 3 },
    ]);
    setSystemTime(new Date(Date.now() + 31 * 86400000));
    const draft = { ...note, id: "b" };
    const refreshed = store.sync(id, { revision: 2, changes: [draft] });
    expect(refreshed?.reset).toBe(true);
    expect(refreshed?.items.map((item) => item.id)).toEqual(["title", "b"]);
    expect(refreshed?.items[1]?.text).toBe(draft.text);
  } finally {
    setSystemTime();
    store.close();
  }
});

test("drawings sync as items and disappear only when explicitly erased", () => {
  const store = openStore(":memory:");
  try {
    const { id } = store.create();
    const rectangle = {
      ...note,
      id: "rectangle",
      text: "",
      drawing: { kind: "rectangle", end: { x: -52, y: 40 }, color: "blue", width: 4 },
    } as const;
    const request = { revision: 1, changes: [note, rectangle] };
    const saved = store.sync(id, request);
    expect(store.sync(id, request)).toEqual(saved);
    expect(store.list()[0]?.preview).toBe(note.text);
    expect(store.sync(id, { revision: 2, changes: [] })?.items).toEqual([
      { ...rectangle, revision: 3 },
    ]);

    const recolored = {
      ...rectangle,
      revision: 3,
      drawing: { ...rectangle.drawing, color: "red" },
    } as const;
    const next = store.sync(id, { revision: 3, changes: [recolored] });
    expect(next?.items).toEqual([{ ...recolored, revision: 4 }]);
    const moved = { ...rectangle, x: 44, revision: 3 };
    const conflict = store.sync(id, { revision: 3, changes: [moved] });
    expect(conflict?.conflicts).toEqual(["rectangle"]);
    expect(conflict?.items).toEqual(next?.items);

    const erased = deletion({ ...recolored, revision: 4 });
    expect(store.sync(id, { revision: 4, changes: [erased] })?.items).toEqual([
      { id: "rectangle", x: 12, y: 20, revision: 5, text: "" },
    ]);
  } finally {
    store.close();
  }
});

test("restyling a note syncs independently of its text and detects competing changes", () => {
  const store = openStore(":memory:");
  try {
    const { id } = store.create();
    store.sync(id, { revision: 1, changes: [note] });
    const styled = { ...note, revision: 2, noteStyle: { color: "blue", fontSize: 28 } } as const;
    const request = { revision: 2, changes: [styled] };
    const saved = store.sync(id, request);
    expect(saved?.items).toEqual([{ ...styled, revision: 3 }]);
    expect(store.sync(id, request)).toEqual(saved);
    for (const noteStyle of [
      { ...styled.noteStyle, fontSize: 32 },
      { ...styled.noteStyle, color: "red" },
    ] as const) {
      const other = store.sync(id, { revision: 2, changes: [{ ...styled, noteStyle }] });
      expect(other?.conflicts).toEqual([note.id]);
      expect(other?.items).toEqual(saved?.items);
    }
  } finally {
    store.close();
  }
});
