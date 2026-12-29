import type { Drawing, Point } from "../model";
import { cursorFor, type Target } from "./selection";
import { type StyleChange, type Tool, toolbar } from "./toolbar";
import { element } from "./ui";

export interface Bounds extends Point {
  width: number;
  height: number;
}

export class Viewport {
  x = 0;
  y = 0;
  zoom = 1;

  world(p: Point) {
    return { x: (p.x - this.x) / this.zoom, y: (p.y - this.y) / this.zoom };
  }

  screen(p: Point) {
    return { x: p.x * this.zoom + this.x, y: p.y * this.zoom + this.y };
  }

  scale(at: Point, zoom: number) {
    const anchor = this.world(at);
    this.zoom = Math.max(0.05, Math.min(4, zoom));
    this.x = at.x - anchor.x * this.zoom;
    this.y = at.y - anchor.y * this.zoom;
  }

  fit(canvas: HTMLCanvasElement, bounds: Bounds[], toolbarHeight: number) {
    if (!bounds.length) {
      this.x = this.y = 0;
      this.zoom = 1;
      return;
    }
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const rect of bounds) {
      left = Math.min(left, rect.x);
      top = Math.min(top, rect.y);
      right = Math.max(right, rect.x + rect.width);
      bottom = Math.max(bottom, rect.y + rect.height);
    }
    const width = canvas.clientWidth;
    const height = Math.max(80, canvas.clientHeight - toolbarHeight);
    this.zoom = Math.min(1, (width - 48) / (right - left), (height - 48) / (bottom - top));
    this.x = (width - (left + right) * this.zoom) / 2;
    this.y = (height - (top + bottom) * this.zoom) / 2;
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface Drag {
  move(point: Point): void;
  end(drop?: Point): void;
}

interface CanvasActions {
  select(tool: Tool): void;
  restyle(change: StyleChange): void;
  hit(point: Point, textOnly: boolean, touch: boolean): Target | undefined;
  tap(point: Point, edit: boolean, textOnly: boolean): void;
  drag(target: Target, origin: Point): Drag;
  start(tool: Drawing | "eraser", origin: Point): Drag;
}

export function navigation(
  canvas: HTMLCanvasElement,
  view: Viewport,
  render: () => void,
  fit: () => void,
  actions: CanvasActions,
) {
  const zoom = (
    scale: number,
    anchor = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 },
  ) => {
    view.scale(anchor, scale);
    render();
  };
  element("#in").onclick = () => zoom(view.zoom * 1.25);
  element("#out").onclick = () => zoom(view.zoom / 1.25);
  element("#zoom").onclick = () => zoom(1);
  element("#fit").onclick = fit;

  const tools = toolbar((tool) => {
    cancel();
    actions.select(tool);
  }, actions.restyle);
  function cursor(target?: Target) {
    const { tool } = tools;
    if (tool === "pan") canvas.style.cursor = "grab";
    else if (tool === "text" || tool === "select")
      canvas.style.cursor = target ? cursorFor(target) : tool === "text" ? "text" : "default";
    else canvas.style.cursor = "crosshair";
  }
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing) {
      tools.select("select");
    }
  });

  const point = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.onwheel = (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      zoom(view.zoom * Math.exp(-event.deltaY / 160), point(event));
    } else {
      view.x -= event.deltaX;
      view.y -= event.deltaY;
      render();
    }
  };

  const pointers = new Map<number, Point>();
  let down: { screen: Point; world: Point; target?: Target } | undefined;
  let drag: Drag | undefined;
  let lastTap: { point: Point; time: number } | undefined;
  let panning = false;

  function cancel() {
    down = lastTap = undefined;
    drag?.end();
    drag = undefined;
    cursor();
  }

  function startDrag(next: Point, event: PointerEvent) {
    if (!down) return;
    const threshold = down.target !== undefined && event.pointerType === "mouse" ? 3 : 8;
    if (distance(down.screen, next) <= threshold) return;
    if (down.target !== undefined) {
      drag = actions.drag(down.target, down.world);
      cursor(down.target);
    }
    down = lastTap = undefined;
  }

  // Pointer events handle the entire gesture. Prevent a fast stroke from being
  // treated as a fling that consumes the next tap on a toolbar button.
  canvas.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
  canvas.onpointerdown = (event) => {
    if (event.button > 1) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    const screen = point(event);
    pointers.set(event.pointerId, screen);
    const { tool } = tools;
    panning = tool === "pan" || event.button === 1;
    if (pointers.size > 1 || panning) {
      cancel();
      return;
    }
    const world = view.world(screen);
    if (tool === "select" || tool === "text") {
      down = {
        screen,
        world,
        target: actions.hit(world, tool === "text", event.pointerType === "touch"),
      };
    } else if (tool !== "pan") {
      drag = actions.start(tool === "eraser" ? tool : tools.drawing(tool), world);
    }
  };
  canvas.onpointermove = (event) => {
    const previous = pointers.get(event.pointerId);
    const next = point(event);
    if (!previous) {
      if (!pointers.size && (tools.tool === "select" || tools.tool === "text"))
        cursor(actions.hit(view.world(next), tools.tool === "text", false));
      return;
    }
    pointers.set(event.pointerId, next);
    if (pointers.size === 2) {
      // Follow the midpoint for panning and the distance for pinch zoom.
      const other = [...pointers.values()].find((p) => p !== next);
      if (other && distance(previous, other) > 0) {
        view.scale(
          { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 },
          (view.zoom * distance(next, other)) / distance(previous, other),
        );
        view.x += (next.x - previous.x) / 2;
        view.y += (next.y - previous.y) / 2;
        render();
      }
    } else if (panning) {
      view.x += next.x - previous.x;
      view.y += next.y - previous.y;
      render();
    } else {
      startDrag(next, event);
      drag?.move(view.world(next));
    }
  };
  canvas.onblur = cancel;
  canvas.onpointercancel = canvas.onlostpointercapture = (event) => {
    if (pointers.delete(event.pointerId)) cancel();
  };
  canvas.onpointerup = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    const end = point(event);
    startDrag(end, event);
    if (drag) {
      drag.end(view.world(end));
      drag = undefined;
      return;
    }
    if (!down) return;
    if (down.target?.handle && (down.target.item.drawing || down.target.item.photo)) {
      down = lastTap = undefined;
      return;
    }
    down = undefined;
    const double =
      lastTap && event.timeStamp - lastTap.time < 400 && distance(lastTap.point, end) < 20;
    lastTap = double ? undefined : { point: end, time: event.timeStamp };
    actions.tap(view.world(end), tools.tool === "text" || !!double, tools.tool === "text");
  };
  return tools;
}
