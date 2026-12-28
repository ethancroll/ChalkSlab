import { deletion, hasContent, type Item, type Point, TITLE } from "../model";
import { geometry, hitsPath, paint } from "./drawing";
import { drawGesture, eraseGesture, gestureBase, newItem } from "./gestures";
import type { Tool } from "./toolbar";
import { element } from "./ui";
import { type Bounds, navigation, Viewport } from "./viewport";

const font = "20px Arial, sans-serif";
const lineHeight = 28;

interface Placed {
  item: Item;
  bounds: Bounds;
  path?: Path2D;
}

export function boardCanvas(items: Map<string, Item>, edit: (item: Item) => void) {
  const canvas = element<HTMLCanvasElement>("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D unavailable");
  const ctx = context;
  const editor = element<HTMLTextAreaElement>("#editor");
  const hint = element("#hint");
  const zoom = element("#zoom");
  const view = new Viewport();
  let active: Item | undefined;
  let selected: string | undefined;
  let preview: (Point & { id: string }) | undefined;
  let placed: Placed[] = [];
  let draft: Item | undefined;
  let erasing: ReadonlyMap<string, Item> | undefined;
  let tool: Tool = "select";
  const tools = element("#tools");
  const toolbarHeight = () => canvas.clientHeight - tools.offsetTop;
  const placements = new WeakMap<Item, Placed>();

  function place(item: Item): Placed {
    if (!item.drawing) return { item, bounds: measure(item) };
    // Unchanged strokes can reuse their path across syncs and local edits.
    const cached = placements.get(item);
    if (cached) return cached;
    const { path, bounds } = geometry(item.drawing);
    const entry = { item, path, bounds: { ...bounds, x: bounds.x + item.x, y: bounds.y + item.y } };
    placements.set(item, entry);
    return entry;
  }

  function measure(item: Item) {
    ctx.font = font;
    const lines = item.text.split("\n");
    let width = 16;
    for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
    return { x: item.x, y: item.y, width, height: lineHeight * lines.length };
  }

  function placeEditor(item: Item) {
    const pos = view.screen(item);
    const scale = Math.max(0.8, view.zoom);
    const size = measure(item);
    const width = Math.min(canvas.clientWidth - 24, Math.max(196, size.width * scale + 34));
    const height = Math.min(canvas.clientHeight - 24, size.height * scale + 18);
    const left = Math.max(12, Math.min(pos.x - 9, canvas.clientWidth - width - 12));
    const top = Math.max(12, Math.min(pos.y - 9, canvas.clientHeight - height - 12));
    Object.assign(editor.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      fontSize: `${20 * scale}px`,
      lineHeight: `${lineHeight * scale}px`,
    });
  }

  function draw() {
    const style = getComputedStyle(canvas);
    const dpr = devicePixelRatio;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    ctx.translate(view.x, view.y);
    ctx.scale(view.zoom, view.zoom);
    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.fillStyle = style.color;
    ctx.strokeStyle = style.getPropertyValue("--accent");
    ctx.lineWidth = 1.5 / view.zoom;
    const grid = 24 * view.zoom * (view.zoom < 0.12 ? 16 : view.zoom < 0.5 ? 4 : 1);
    canvas.style.backgroundSize = `${grid}px ${grid}px`;
    canvas.style.backgroundPosition = `${view.x}px ${view.y}px`;
    zoom.textContent = `${Math.round(view.zoom * 100)}%`;
    for (const { item, path, bounds } of placed) {
      if (active?.id === item.id || erasing?.has(item.id)) continue;
      const at = preview?.id === item.id ? preview : item;
      if (item.id === (preview?.id ?? selected)) {
        const margin = 6 / view.zoom;
        ctx.strokeRect(
          bounds.x + at.x - item.x - margin,
          bounds.y + at.y - item.y - margin,
          bounds.width + 2 * margin,
          bounds.height + 2 * margin,
        );
      }
      if (item.drawing && path) {
        paint(ctx, style, item.drawing, path, at);
      } else {
        item.text.split("\n").forEach((line, index) => {
          ctx.fillText(line, at.x, at.y + (index + 0.5) * lineHeight);
        });
      }
    }
    if (draft?.drawing) paint(ctx, style, draft.drawing, geometry(draft.drawing).path, draft);
    if (active) placeEditor(active);
    hint.hidden = !!active || placed.length > 0 || (tool !== "select" && tool !== "text");
  }

  function fit() {
    view.fit(
      canvas,
      placed.map((p) => p.bounds),
      toolbarHeight(),
    );
    draw();
  }

  function refresh() {
    const empty = !placed.length;
    placed = [...items.values()].filter((item) => item.id !== TITLE && hasContent(item)).map(place);
    const selection = selected ? items.get(selected) : undefined;
    if (!selection || !hasContent(selection)) selected = undefined;
    showSelection(selection?.drawing);
    if (active) {
      const latest = items.get(active.id);
      if (latest && !latest.drawing && (latest.text || !active.text)) {
        active = latest;
        if (editor.value !== latest.text) editor.value = latest.text;
      } else if (active.revision > 0) {
        editor.blur();
      }
    }
    const outside =
      empty &&
      placed.some(({ bounds: note }) => {
        const { x, y } = view.screen(note);
        return (
          x < 0 ||
          y < 0 ||
          x + note.width * view.zoom > canvas.clientWidth ||
          y + note.height * view.zoom > canvas.clientHeight - toolbarHeight()
        );
      });
    if (outside && !active) fit();
    else draw();
  }

  function resize() {
    canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
    canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
    draw();
  }

  function hit(p: Point, textOnly = false) {
    const pad = 8 / view.zoom;
    return placed.findLast(({ item, path, bounds: b }) => {
      if (
        p.x < b.x - pad ||
        p.y < b.y - pad ||
        p.x > b.x + b.width + pad ||
        p.y > b.y + b.height + pad
      )
        return false;
      if (!item.drawing || !path) return true;
      return (
        !textOnly && hitsPath(ctx, item.drawing, path, { x: p.x - item.x, y: p.y - item.y }, pad)
      );
    })?.item;
  }

  function tap(p: Point, begin: boolean, textOnly: boolean) {
    const note = hit(p, textOnly);
    selected = note?.id;
    showSelection(note?.drawing);
    if (begin && !note?.drawing) {
      active = note ?? newItem({ x: p.x, y: p.y - lineHeight / 2 });
      editor.value = active.text;
      editor.hidden = false;
      placeEditor(active);
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
    draw();
  }

  function drag(item: Item, origin: Point) {
    const position = (p: Point) => ({
      x: item.x + (p.x - origin.x),
      y: item.y + (p.y - origin.y),
    });
    return {
      move(p: Point) {
        preview = { id: item.id, ...position(p) };
        draw();
      },
      end(drop?: Point) {
        preview = undefined;
        const base = gestureBase(item, items.get(item.id));
        if (drop && base) {
          selected = item.id;
          const { x, y } = position(drop);
          if (x !== item.x || y !== item.y) {
            edit({ ...base, x, y });
          }
        }
        refresh();
      },
    };
  }

  const showSelection = navigation(canvas, view, draw, fit, {
    hit,
    tap,
    drag,
    select(next) {
      tool = next;
      selected = undefined;
      draw();
    },
    recolor(color) {
      const item = selected ? items.get(selected) : undefined;
      if (item?.drawing?.kind !== "rectangle" || item.drawing.color === color) return;
      edit({ ...item, drawing: { ...item.drawing, color } });
      refresh();
    },
    start(brush, origin) {
      if (brush === "eraser") {
        return eraseGesture(
          origin,
          view.zoom,
          items,
          hit,
          (erased) => {
            erasing = erased;
            if (erased) draw();
            else refresh();
          },
          edit,
        );
      }
      return drawGesture(
        brush,
        origin,
        view.zoom,
        (item) => {
          draft = item;
          if (item) draw();
          else refresh();
        },
        edit,
      );
    },
  });

  editor.oninput = () => {
    if (!active) return;
    active = { ...active, text: editor.value };
    edit(active);
    placeEditor(active);
  };
  editor.onblur = () => {
    active = undefined;
    selected = undefined;
    editor.hidden = true;
    refresh();
  };
  editor.onkeydown = (event) => {
    if (event.key === "Escape" && !event.isComposing) {
      editor.blur();
      canvas.focus({ preventScroll: true });
    }
  };
  canvas.onkeydown = (event) => {
    if (preview) return;
    if ((event.key === "Delete" || event.key === "Backspace") && selected) {
      const item = items.get(selected);
      if (item) edit(deletion(item));
      selected = undefined;
      refresh();
    }
  };
  hint.textContent = matchMedia("(pointer: coarse)").matches
    ? "Double-tap anywhere to write a note"
    : "Double-click anywhere to write a note";
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("themechange", draw);
  resize();
  refresh();
  return refresh;
}
