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

test("photo bytes are immutable, board-specific, and separate from edits", () => {
  const store = openStore(":memory:");
  try {
    const { id } = store.create();
    const other = store.create().id;
    const file = { type: "image/png", bytes: new Uint8Array([1, 2, 3]) };
    const item = { ...note, id: "b", text: "", photo: { id: "garden", width: 200, height: 100 } };
    const request = { revision: 1, changes: [note, item] };
    expect(store.savePhoto(id, "garden", file)).toBe("created");
    expect(store.savePhoto(id, "garden", file)).toBe("duplicate");
    expect(store.savePhoto(id, "garden", { ...file, bytes: new Uint8Array([4]) })).toBe("conflict");
    expect(store.getPhoto(other, "garden")).toBeNull();
    expect(store.sync(other, request)).toBeNull();
    expect(store.sync(other, { revision: 1, changes: [] })?.items).toEqual([]);
    expect(store.sync(id, request)?.items[1]).toEqual({ ...item, revision: 3 });
    expect(store.list().find((board) => board.id === id)?.preview).toBe(note.text);
    const resized = { ...item, revision: 3, photo: { ...item.photo, width: 400, height: 200 } };
    const saved = store.sync(id, { revision: 3, changes: [resized] });
    expect(saved?.items).toEqual([{ ...resized, revision: 4 }]);
    const moved = { ...item, revision: 3, x: 90 };
    const conflict = store.sync(id, { revision: 3, changes: [moved] });
    expect(conflict?.conflicts).toEqual(["b"]);
    expect(conflict?.items).toEqual(saved?.items);
    expect(store.getPhoto(id, "garden")).toEqual(file);
    const removed = deletion({ ...resized, revision: 4 });
    expect(store.sync(id, { revision: 4, changes: [removed] })?.items).toEqual([
      { ...removed, revision: 5 },
    ]);
  } finally {
    store.close();
  }
});

test("abandoned uploads expire at 30 days without affecting another board's photo", () => {
  const store = openStore(":memory:");
  const start = Date.now();
  const expires = start + 30 * 86400000;
  const file = { type: "image/png", bytes: new Uint8Array([1, 2, 3]) };
  try {
    setSystemTime(new Date(start));
    const abandoned = store.create().id;
    const active = store.create().id;
    store.savePhoto(abandoned, "garden", file);
    store.savePhoto(active, "garden", file);
    const item = { ...note, text: "", photo: { id: "garden", width: 200, height: 100 } };
    store.sync(active, { revision: 1, changes: [item] });

    setSystemTime(new Date(expires - 1));
    expect(store.savePhoto(abandoned, "garden", file)).toBe("duplicate");
    expect(store.cleanupPhotos()).toBe(0);
    expect(store.getPhoto(abandoned, "garden")).toEqual(file);

    setSystemTime(new Date(expires));
    expect(store.cleanupPhotos()).toBe(1);
    expect(store.getPhoto(abandoned, "garden")).toBeNull();
    expect(store.getPhoto(active, "garden")).toEqual(file);
    expect(store.sync(abandoned, { revision: 1, changes: [] })?.revision).toBe(1);
  } finally {
    setSystemTime();
    store.close();
  }
});

test("only the last photo reference starts the clock and reusing the photo resets it", () => {
  const store = openStore(":memory:");
  const start = Date.now();
  const day = (days: number) => setSystemTime(new Date(start + days * 86400000));
  try {
    day(0);
    const { id } = store.create();
    const file = { type: "image/jpeg", bytes: new Uint8Array([4, 5]) };
    store.savePhoto(id, "garden", file);
    const first = { ...note, text: "", photo: { id: "garden", width: 200, height: 100 } };
    const second = { ...first, id: "b" };
    store.sync(id, { revision: 1, changes: [first, second] });
    day(35);
    store.sync(id, { revision: 3, changes: [deletion({ ...first, revision: 2 })] });
    day(66);
    expect(store.cleanupPhotos()).toBe(0);
    expect(store.getPhoto(id, "garden")).toEqual(file);
    store.sync(id, { revision: 4, changes: [deletion({ ...second, revision: 3 })] });

    day(90);
    const reused = { ...first, id: "c" };
    expect(store.sync(id, { revision: 5, changes: [reused] })?.revision).toBe(6);
    day(91);
    store.sync(id, { revision: 6, changes: [{ ...note, id: "c", revision: 6 }] });
    day(120);
    expect(store.cleanupPhotos()).toBe(0);
    expect(store.getPhoto(id, "garden")).toEqual(file);
    day(121);
    expect(store.cleanupPhotos()).toBe(1);
    expect(store.getPhoto(id, "garden")).toBeNull();
  } finally {
    setSystemTime();
    store.close();
  }
});
