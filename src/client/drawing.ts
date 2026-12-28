import type { Drawing, Point } from "../model";
import type { Bounds } from "./viewport";

export interface Geometry {
  path: Path2D;
  bounds: Bounds;
}

const origin = { x: 0, y: 0 };

// One local path for rendering and hit testing, independent of position and zoom.
export function geometry(drawing: Drawing): Geometry {
  const path = new Path2D();
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0;
  function include(p: Point) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }

  // Small alternating bends stay fixed across redraws, moves, and devices.
  function edge(a: Point, b: Point, handDrawn: boolean) {
    include(b);
    if (!handDrawn) {
      path.lineTo(b.x, b.y);
      return;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.min(60, Math.ceil(length / 84)));
    const bend = Math.min(4, length / 10) / (length || 1);
    for (let i = 0; i < steps; i++) {
      const amount = bend * (i % 2 ? -0.8 : 1);
      const control = {
        x: a.x + (dx * (i + 0.4)) / steps - dy * amount,
        y: a.y + (dy * (i + 0.4)) / steps + dx * amount,
      };
      include(control);
      path.quadraticCurveTo(
        control.x,
        control.y,
        a.x + (dx * (i + 1)) / steps,
        a.y + (dy * (i + 1)) / steps,
      );
    }
  }

  path.moveTo(0, 0);
  if (drawing.kind === "pen") {
    let previous = origin;
    for (const p of drawing.points) {
      include(p);
      path.quadraticCurveTo(previous.x, previous.y, (previous.x + p.x) / 2, (previous.y + p.y) / 2);
      previous = p;
    }
    // Some browsers skip the cap of a zero-length line. Draw a tap explicitly.
    if (drawing.points.length) path.lineTo(previous.x, previous.y);
    else path.arc(0, 0, drawing.width / 2, 0, 2 * Math.PI);
  } else {
    const { end, handDrawn } = drawing;
    if (drawing.kind === "rectangle") {
      const across = { x: end.x, y: 0 };
      const down = { x: 0, y: end.y };
      edge(origin, across, handDrawn);
      edge(across, end, handDrawn);
      edge(end, down, handDrawn);
      edge(down, origin, handDrawn);
      path.closePath();
    } else {
      edge(origin, end, handDrawn);
      if (drawing.kind === "arrow") {
        const angle = Math.atan2(end.y, end.x);
        const size = Math.min(10 + drawing.width * 2, Math.hypot(end.x, end.y) * 0.55);
        for (const side of [angle - 0.52, angle + 0.52]) {
          path.moveTo(end.x, end.y);
          edge(
            end,
            { x: end.x - size * Math.cos(side), y: end.y - size * Math.sin(side) },
            handDrawn,
          );
        }
      }
    }
  }
  const pad = drawing.width / 2;
  return {
    path,
    bounds: {
      x: left - pad,
      y: top - pad,
      width: right - left + 2 * pad,
      height: bottom - top + 2 * pad,
    },
  };
}

function stroke(ctx: CanvasRenderingContext2D, width: number) {
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.lineWidth = width;
}

export function paint(
  ctx: CanvasRenderingContext2D,
  style: CSSStyleDeclaration,
  drawing: Drawing,
  path: Path2D,
  at: Point,
) {
  ctx.save();
  ctx.translate(at.x, at.y);
  stroke(ctx, drawing.width);
  ctx.strokeStyle = style.getPropertyValue(`--${drawing.color}`);
  if (drawing.kind === "pen" && !drawing.points.length) {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill(path);
  } else {
    if (drawing.kind === "rectangle") {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.globalAlpha = 0.16;
      ctx.fill(path);
      ctx.globalAlpha = 1;
    }
    ctx.stroke(path);
  }
  ctx.restore();
}

export function hitsPath(
  ctx: CanvasRenderingContext2D,
  drawing: Drawing,
  path: Path2D,
  local: Point,
  padding: number,
) {
  if (drawing.kind === "pen" && !drawing.points.length)
    return Math.hypot(local.x, local.y) <= drawing.width / 2 + padding;
  ctx.save();
  ctx.resetTransform();
  stroke(ctx, drawing.width + 2 * padding);
  const hit =
    (drawing.kind === "rectangle" && ctx.isPointInPath(path, local.x, local.y)) ||
    ctx.isPointInStroke(path, local.x, local.y);
  ctx.restore();
  return hit;
}
