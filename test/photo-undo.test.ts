import { expect, setSystemTime, test } from "bun:test";
import { BoardPhotos } from "../src/client/photos";
import { BoardState } from "../src/client/state";
import { deletion, type Item, retention } from "../src/model";

const original = {
  id: "flowerbed",
  revision: 4,
  text: "",
  x: -32,
  y: 16,
  photo: { id: "garden", width: 340, height: 170 },
};

test("undo uses the saved deletion revision even if the save finishes during undo", () => {
  for (const savedFirst of [true, false]) {
    const state = new BoardState();
    const photos = new BoardPhotos("board", () => {});
    state.revision = original.revision;
    photos.rememberDeletion(original);
    state.edit(deletion(original));
    const request = state.request();
    const acknowledge = () =>
      state.receive(request, {
        revision: 5,
        reset: false,
        conflicts: [],
        items: [{ ...deletion(original), revision: 5 }],
      });

    if (savedFirst) acknowledge();
    const restored = photos.undoDeletion(state.items);
    if (!restored) throw new Error("Missing photo");
    state.edit(restored);
    if (!savedFirst) acknowledge();
    expect(state.request().changes).toEqual([{ ...original, revision: 5 }]);
    expect(state.conflicts.size).toBe(0);
  }
});

test("undo restores local photo deletions newest first and skips newer remote edits", () => {
  const photos = new BoardPhotos("board", () => {});
  const items = new Map<string, Item>();
  for (const id of ["first", "second", "third"]) {
    const item = { ...original, id };
    photos.rememberDeletion(item);
    items.set(id, deletion(item));
  }
  items.set("second", { ...original, id: "second", x: 90, revision: 6 });

  expect(photos.undoDeletion(items)?.id).toBe("third");
  expect(photos.undoDeletion(items)?.id).toBe("first");
  expect(photos.undoDeletion(items)).toBeUndefined();
});

test("undo never submits a reference past the photo retention window", () => {
  const photos = new BoardPhotos("board", () => {});
  const items = new Map([[original.id, deletion(original)]]);
  photos.rememberDeletion(original);
  try {
    setSystemTime(new Date(Date.now() + retention));
    expect(photos.undoDeletion(items)).toBeUndefined();
  } finally {
    setSystemTime();
  }
});
