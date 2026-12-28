import { element } from "./ui";

export interface Point {
  x: number;
  y: number;
}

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

  fit(canvas: HTMLCanvasElement, notes: Bounds[]) {
    if (!notes.length) {
      this.x = this.y = 0;
      this.zoom = 1;
      return;
    }
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const rect of notes) {
      left = Math.min(left, rect.x);
      top = Math.min(top, rect.y);
      right = Math.max(right, rect.x + rect.width);
      bottom = Math.max(bottom, rect.y + rect.height);
    }
    const width = canvas.clientWidth;
    const height = Math.max(80, canvas.clientHeight - 80);
    this.zoom = Math.min(1, (width - 48) / (right - left), (height - 48) / (bottom - top));
    this.x = (width - (left + right) * this.zoom) / 2;
    this.y = (height - (top + bottom) * this.zoom) / 2;
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function navigation(
  canvas: HTMLCanvasElement,
  view: Viewport,
  render: () => void,
  fit: () => void,
  tap: (point: Point, edit: boolean) => void,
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

  let tool = "select";
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-tool]");
  function select(next: string) {
    tool = next;
    for (const button of buttons)
      button.setAttribute("aria-pressed", String(button.dataset.tool === next));
    canvas.style.cursor = next === "pan" ? "grab" : next === "text" ? "text" : "default";
  }
  for (const button of buttons) button.onclick = () => select(button.dataset.tool ?? "select");
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing) select("select");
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
  let down: Point | undefined;
  let lastTap: { point: Point; time: number } | undefined;
  let panning = false;

  canvas.onpointerdown = (event) => {
    if (event.button > 1) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    panning = tool === "pan" || event.button === 1;
    down = pointers.size === 1 && !panning ? point(event) : undefined;
    if (!down) lastTap = undefined;
  };
  canvas.onpointermove = (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = point(event);
    pointers.set(event.pointerId, next);
    if (down && distance(down, next) > 8) down = undefined;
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
    }
  };
  canvas.onpointercancel = (event) => {
    pointers.delete(event.pointerId);
    down = lastTap = undefined;
  };
  canvas.onpointerup = (event) => {
    if (!pointers.delete(event.pointerId) || !down) return;
    const end = point(event);
    down = undefined;
    const double =
      lastTap && event.timeStamp - lastTap.time < 400 && distance(lastTap.point, end) < 20;
    lastTap = double ? undefined : { point: end, time: event.timeStamp };
    tap(view.world(end), tool === "text" || !!double);
  };
}
