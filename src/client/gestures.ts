import { type Drawing, deletion, hasContent, type Item, type Point, sameContent } from "../model";
import type { Drag } from "./viewport";

export function newItem({ x, y }: Point): Item {
  // getRandomValues is available even on a private network over plain HTTP.
  const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
  return { id, revision: 0, x, y, text: "" };
}

// An acknowledgement can advance the revision during a gesture. Keep the
// original revision for a competing edit so the two versions get reviewed.
export function gestureBase(initial: Item, latest?: Item) {
  if (!latest || !hasContent(latest)) return;
  return sameContent(initial, latest) ? latest : initial;
}

export function drawGesture(
  drawing: Drawing,
  origin: Point,
  zoom: number,
  preview: (item?: Item) => void,
  edit: (item: Item) => void,
): Drag {
  const item = { ...newItem(origin), drawing };
  let last = origin;

  function extend(p: Point, final = false) {
    const offset = { x: p.x - origin.x, y: p.y - origin.y };
    if (drawing.kind === "pen") {
      const distance = Math.hypot(p.x - last.x, p.y - last.y) * zoom;
      if (distance <= (final ? 0 : 1)) return;
      drawing.points.push(offset);
      last = p;
    } else {
      drawing.end = offset;
    }
  }

  function hasSize() {
    if (drawing.kind === "pen") return true;
    const { x, y } = drawing.end;
    const size =
      drawing.kind === "rectangle" ? Math.min(Math.abs(x), Math.abs(y)) : Math.hypot(x, y);
    return size * zoom >= 2;
  }

  if (drawing.kind === "pen") preview(item);
  return {
    move(p) {
      extend(p);
      preview(item);
    },
    end(drop) {
      if (drop) {
        extend(drop, true);
        if (hasSize()) edit(item);
      }
      preview();
    },
  };
}

export function eraseGesture(
  origin: Point,
  zoom: number,
  items: Map<string, Item>,
  hit: (p: Point) => Item | undefined,
  preview: (erased?: ReadonlyMap<string, Item>) => void,
  edit: (item: Item) => void,
): Drag {
  const erased = new Map<string, Item>();
  let last = origin;

  function move(p: Point) {
    // Sample between pointer events so fast swipes also catch thin lines.
    const steps = Math.max(1, Math.ceil((Math.hypot(p.x - last.x, p.y - last.y) * zoom) / 6));
    const count = erased.size;
    for (let i = 1; i <= steps; i++) {
      const item = hit({
        x: last.x + ((p.x - last.x) * i) / steps,
        y: last.y + ((p.y - last.y) * i) / steps,
      });
      if (item && !erased.has(item.id)) erased.set(item.id, item);
    }
    last = p;
    if (erased.size !== count) preview(erased);
  }

  move(origin);
  return {
    move,
    end(drop) {
      // Keep the gesture reversible until release, including during a pinch.
      if (drop) {
        move(drop);
        for (const item of erased.values()) {
          const base = gestureBase(item, items.get(item.id));
          if (base) edit(deletion(base));
        }
      }
      preview();
    },
  };
}
