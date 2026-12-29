import {
  type Drawing,
  defaultNoteStyle,
  deletion,
  hasContent,
  type Item,
  type Point,
  sameContent,
  TITLE,
} from "../model";
import { type Geometry, geometry, hitsPath, paint } from "./drawing";
import { drawGesture, eraseGesture, gestureBase, newItem } from "./gestures";
import { defaultLineHeight, measureNote, paintNote, placeEditor } from "./notes";
import { drawSelection, handleAt, type Placed, type Target, transform } from "./selection";
import type { Tool } from "./toolbar";
import { element } from "./ui";
import { navigation, Viewport } from "./viewport";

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
  let preview: Placed | undefined;
  let placed: Placed[] = [];
  let draft: Item | undefined;
  let erasing: ReadonlyMap<string, Item> | undefined;
  let tool: Tool = "select";
  const tools = element("#tools");
  const toolbarHeight = () => canvas.clientHeight - tools.offsetTop;
  const paths = new WeakMap<Drawing, Geometry>();

  function place(item: Item): Placed {
    if (!item.drawing) return { item, bounds: measureNote(ctx, item) };
    // A move can reuse the path. A resize creates a new drawing.
    let shape = paths.get(item.drawing);
    if (!shape) {
      shape = geometry(item.drawing);
      paths.set(item.drawing, shape);
    }
    const { path, bounds } = shape;
    return { item, path, bounds: { ...bounds, x: bounds.x + item.x, y: bounds.y + item.y } };
  }

  function draw() {
    const style = getComputedStyle(canvas);
    const dpr = devicePixelRatio;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    ctx.translate(view.x, view.y);
    ctx.scale(view.zoom, view.zoom);
    const grid = 24 * view.zoom * (view.zoom < 0.12 ? 16 : view.zoom < 0.5 ? 4 : 1);
    canvas.style.backgroundSize = `${grid}px ${grid}px`;
    canvas.style.backgroundPosition = `${view.x}px ${view.y}px`;
    zoom.textContent = `${Math.round(view.zoom * 100)}%`;
    let selection: Placed | undefined;
    for (const entry of placed) {
      const visible = preview?.item.id === entry.item.id ? preview : entry;
      const { item, path } = visible;
      if (active?.id === item.id || erasing?.has(item.id)) continue;
      if (item.id === (preview?.item.id ?? selected)) selection = visible;
      if (item.drawing && path) paint(ctx, style, item.drawing, path, item);
      else paintNote(ctx, style, item);
    }
    if (selection) {
      ctx.strokeStyle = style.getPropertyValue("--muted");
      drawSelection(
        ctx,
        selection,
        view.zoom,
        tool === "select",
        style.getPropertyValue("--paper"),
      );
    }
    if (draft?.drawing) paint(ctx, style, draft.drawing, geometry(draft.drawing).path, draft);
    if (active) placeEditor(ctx, editor, view, active);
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
    showSelection(selected && !active ? selection : undefined);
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
    });
  }

  function tap(p: Point, begin: boolean, textOnly: boolean) {
    const note = hit(p, textOnly)?.item;
    selected = note?.id;
    if (begin && !note?.drawing) {
      active = note ?? newItem({ x: p.x, y: p.y - defaultLineHeight / 2 });
      editor.value = active.text;
      editor.hidden = false;
      placeEditor(ctx, editor, view, active);
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
    showSelection(active ? undefined : note);
    draw();
  }

  function drag(target: Target, origin: Point) {
    const { item } = target;
    const zoom = view.zoom;
    const proposal = (p: Point) =>
      transform(target, { x: p.x - origin.x, y: p.y - origin.y }, zoom);
    return {
      move(p: Point) {
        preview = place(proposal(p));
        if (target.handle && !item.drawing) showSelection(preview.item);
        draw();
      },
      end(drop?: Point) {
        preview = undefined;
        const base = gestureBase(item, items.get(item.id));
        if (drop && base) {
          selected = item.id;
          const next = proposal(drop);
          if (!sameContent(item, next)) edit({ ...next, revision: base.revision });
        }
        refresh();
      },
    };
  }

  const showSelection = navigation(canvas, view, draw, fit, {
    hit(p, textOnly, touch) {
      if (selected && !textOnly) {
        const entry = placed.find(({ item }) => item.id === selected);
        if (entry) {
          const handle = handleAt(entry, p, view.zoom, touch);
          if (handle) return { ...entry, handle };
        }
      }
      return hit(p, textOnly);
    },
    tap,
    drag,
    select(next) {
      tool = next;
      selected = undefined;
      draw();
    },
    restyle(change) {
      const item = selected ? items.get(selected) : undefined;
      if (!item || !hasContent(item)) return;
      let next: Item;
      if (item.drawing) {
        if ("fontSize" in change) return;
        next = { ...item, drawing: { ...item.drawing, ...change } };
      } else {
        if ("width" in change) return;
        next = { ...item, noteStyle: { ...(item.noteStyle ?? defaultNoteStyle), ...change } };
      }
      if (sameContent(item, next)) return;
      edit(next);
      refresh();
    },
    start(brush, origin) {
      if (brush === "eraser") {
        return eraseGesture(
          origin,
          view.zoom,
          items,
          (p) => hit(p)?.item,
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
    placeEditor(ctx, editor, view, active);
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
  element("#board").onkeydown = (event) => {
    if (preview || active || event.target === editor) return;
    if ((event.key === "Delete" || event.key === "Backspace") && selected) {
      const item = items.get(selected);
      if (item) edit(deletion(item));
      selected = undefined;
      refresh();
    }
  };
  hint.textContent = matchMedia("(pointer: coarse)").matches
    ? "Double-tap to write a note"
    : "Double-click to write a note";
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("themechange", draw);
  resize();
  refresh();
  // Recalculate note bounds and redraw if the first frame used a fallback font.
  if (document.fonts.status === "loading") document.fonts.ready.then(refresh);
  return refresh;
}
