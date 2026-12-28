import { expect, setSystemTime, test } from "bun:test";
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
