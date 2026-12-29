import { defaultNoteStyle, type Item, maxFontSize, minFontSize, type Point } from "../model";
import type { Bounds } from "./viewport";

export interface Placed {
  item: Item;
  bounds: Bounds;
  path?: Path2D;
}

type Handle = "start" | "end" | "nw" | "ne" | "se" | "sw";
export interface Target extends Placed {
  handle?: Handle;
}

interface Grip extends Point {
  handle: Handle;
}

type Grips = [] | [Grip, Grip] | [Grip, Grip, Grip, Grip];

function grips({ item, bounds }: Placed, zoom: number): Grips {
  const { drawing } = item;
  if (drawing?.kind === "line" || drawing?.kind === "arrow") {
    return [
      { handle: "start", x: item.x, y: item.y },
      { handle: "end", x: item.x + drawing.end.x, y: item.y + drawing.end.y },
    ];
  }
  // A pen tap has no path to stretch. Its diameter is the stroke width.
  if (drawing?.kind === "pen" && !drawing.points.length) return [];
  const margin = 6 / zoom - (drawing?.width ?? 0) / 2;
  const left = bounds.x - margin;
  const top = bounds.y - margin;
  const right = bounds.x + bounds.width + margin;
  const bottom = bounds.y + bounds.height + margin;
  return [
    { handle: "nw", x: left, y: top },
    { handle: "ne", x: right, y: top },
    { handle: "se", x: right, y: bottom },
    { handle: "sw", x: left, y: bottom },
  ];
}

export function drawSelection(
  ctx: CanvasRenderingContext2D,
  placed: Placed,
  zoom: number,
  handles: boolean,
  paper: string,
) {
  const points: Grips = handles ? grips(placed, zoom) : [];
  const { bounds } = placed;
  const margin = 6 / zoom;
  ctx.save();
  ctx.lineWidth = 1.5 / zoom;
  if (points.length === 4) {
    const [first, , opposite] = points;
    ctx.strokeRect(first.x, first.y, opposite.x - first.x, opposite.y - first.y);
  } else if (!points.length) {
    ctx.strokeRect(
      bounds.x - margin,
      bounds.y - margin,
      bounds.width + 2 * margin,
      bounds.height + 2 * margin,
    );
  }
  ctx.fillStyle = paper;
  ctx.lineWidth = 2 / zoom;
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.5 / zoom, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function handleAt(placed: Placed, p: Point, zoom: number, touch: boolean) {
  let nearest: Handle | undefined;
  const points = grips(placed, zoom);
  if (!points.length) return;
  const first = points[0];
  const opposite = points.length === 4 ? points[2] : points[1];
  // Keep the middle available for moving, even when the handles overlap at low zoom.
  const toCenter = Math.hypot(p.x - (first.x + opposite.x) / 2, p.y - (first.y + opposite.y) / 2);
  let radius = Math.min((touch ? 19 : 11) / zoom, toCenter);
  for (const point of points) {
    const distance = Math.hypot(point.x - p.x, point.y - p.y);
    if (distance <= radius) {
      nearest = point.handle;
      radius = distance;
    }
  }
  return nearest;
}

export function cursorFor(target: Target) {
  switch (target.handle) {
    case "nw":
    case "se":
      return "nwse-resize";
    case "ne":
    case "sw":
      return "nesw-resize";
    case "start":
    case "end":
      return "crosshair";
    default:
      return "move";
  }
}

// Always transform the original item so returning to the start restores it exactly.
export function transform({ item, bounds, handle }: Target, delta: Point, zoom: number): Item {
  if (!delta.x && !delta.y) return item;
  if (!handle) return { ...item, x: item.x + delta.x, y: item.y + delta.y };
  const { drawing } = item;
  if (drawing?.kind === "line" || drawing?.kind === "arrow") {
    const start = handle === "start";
    const sign = start ? -1 : 1;
    const end = { x: drawing.end.x + sign * delta.x, y: drawing.end.y + sign * delta.y };
    if (Math.hypot(end.x, end.y) * zoom < 2) return item;
    return {
      ...item,
      x: start ? item.x + delta.x : item.x,
      y: start ? item.y + delta.y : item.y,
      drawing: { ...drawing, end },
    };
  }

  const left = handle === "nw" || handle === "sw";
  const top = handle === "nw" || handle === "ne";
  const dx = left ? -delta.x : delta.x;
  const dy = top ? -delta.y : delta.y;
  const width = bounds.width - (drawing?.width ?? 0);
  const height = bounds.height - (drawing?.width ?? 0);

  if (!drawing) {
    // Project onto the diagonal so notes and photos keep their proportions.
    const scale = 1 + (width * dx + height * dy) / (width ** 2 + height ** 2);
    if (item.photo) {
      const factor = Math.max(Math.min(1, 24 / (Math.max(width, height) * zoom)), scale);
      return {
        ...item,
        x: left ? item.x + width * (1 - factor) : item.x,
        y: top ? item.y + height * (1 - factor) : item.y,
        photo: { ...item.photo, width: width * factor, height: height * factor },
      };
    }
    const style = item.noteStyle ?? defaultNoteStyle;
    const fontSize = Math.max(
      minFontSize,
      Math.min(maxFontSize, Math.round(style.fontSize * scale)),
    );
    if (fontSize === style.fontSize) return item;
    const growth = fontSize / style.fontSize - 1;
    return {
      ...item,
      x: left ? item.x - growth * width : item.x,
      y: top ? item.y - growth * height : item.y,
      noteStyle: { ...style, fontSize },
    };
  }

  // Scale about the opposite corner, including strokes drawn in reverse.
  const stretch = (size: number, change: number) =>
    size > 0 ? Math.max(Math.min(2 / zoom, size), size + change) / size : 1;
  const sx = stretch(width, dx);
  const sy = stretch(height, dy);
  const anchorX = bounds.x + drawing.width / 2 + (left ? width : 0);
  const anchorY = bounds.y + drawing.width / 2 + (top ? height : 0);
  const scalePoint = (p: Point) => ({ x: p.x * sx, y: p.y * sy });
  return {
    ...item,
    x: item.x + (item.x - anchorX) * (sx - 1),
    y: item.y + (item.y - anchorY) * (sy - 1),
    drawing:
      drawing.kind === "pen"
        ? { ...drawing, points: drawing.points.map(scalePoint) }
        : { ...drawing, end: scalePoint(drawing.end) },
  };
}
