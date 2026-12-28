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
