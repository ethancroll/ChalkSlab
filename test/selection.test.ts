import { expect, test } from "bun:test";
import { handleAt, type Placed, transform } from "../src/client/selection";

const origin = { id: "a", revision: 5, x: 80, y: 30, text: "" };

test("a short arrow can still move from the middle and resize from either end", () => {
  const arrow = {
    item: { ...origin, drawing: { kind: "arrow", color: "green", width: 2, end: { x: 16, y: 0 } } },
    bounds: { x: 79, y: 25, width: 18, height: 10 },
  } satisfies Placed;
  expect(handleAt(arrow, { x: 88, y: 30 }, 1, true)).toBeUndefined();
  expect(handleAt(arrow, origin, 1, true)).toBe("start");
  expect(handleAt(arrow, { x: 96, y: 30 }, 1, true)).toBe("end");
  const resized = transform({ ...arrow, handle: "start" }, { x: -16, y: 12 }, 1);
  expect(resized).toEqual({
    ...origin,
    x: 64,
    y: 42,
    drawing: { ...arrow.item.drawing, end: { x: 32, y: -12 } },
  });
});

test("resizing a reverse-drawn rectangle keeps its opposite corner and stroke fixed", () => {
  const item = {
    ...origin,
    drawing: { kind: "rectangle", color: "blue", width: 4, end: { x: -64, y: -24 } },
  } as const;
  const target = { item, bounds: { x: 14, y: 4, width: 68, height: 28 }, handle: "sw" } as const;
  expect(transform(target, { x: -32, y: 12 }, 2)).toEqual({
    ...item,
    y: 42,
    drawing: { ...item.drawing, end: { x: -96, y: -36 } },
  });
});

test("photo corners preserve the aspect ratio and anchor the opposite corner", () => {
  const photo = { id: "garden", width: 120, height: 60 };
  const item = { ...origin, photo };
  const placed = { item, bounds: { x: item.x, y: item.y, width: 120, height: 60 } };
  expect(transform(placed, { x: 30, y: -20 }, 1)).toEqual({ ...item, x: 110, y: 10 });
  for (const handle of ["nw", "ne", "se", "sw"] as const) {
    const left = handle.endsWith("w");
    const top = handle.startsWith("n");
    const resized = transform({ ...placed, handle }, { x: left ? -75 : 75, y: 0 }, 1);
    expect(resized).toEqual({
      ...item,
      x: left ? 20 : 80,
      y: top ? 0 : 30,
      photo: { ...photo, width: 180, height: 90 },
    });
  }
  const small = transform({ ...placed, handle: "se" }, { x: -200, y: -100 }, 1);
  expect(small.photo).toEqual({ ...photo, width: 24, height: 12 });
});
