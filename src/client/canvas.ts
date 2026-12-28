import { type Item, TITLE } from "../model";
import { element } from "./ui";
import { type Bounds, navigation, Viewport } from "./viewport";

const font = "20px Arial, sans-serif";
const lineHeight = 28;

function newId() {
  // getRandomValues is available even on a private network over plain HTTP.
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}

export function noteCanvas(items: Map<string, Item>, edit: (item: Item) => void) {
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
  let notes: (Bounds & Item)[] = [];

  function measure(item: Item) {
    ctx.font = font;
    const lines = item.text.split("\n");
    let width = 16;
    for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
    return { ...item, width, height: lineHeight * lines.length };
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
    for (const note of notes) {
      if (active?.id === note.id) continue;
      if (note.id === selected) {
        ctx.strokeRect(note.x - 7, note.y - 7, note.width + 14, note.height + 14);
      }
      const lines = note.text.split("\n");
      lines.forEach((line, index) => {
        ctx.fillText(line, note.x, note.y + (index + 0.5) * lineHeight);
      });
    }
    if (active) placeEditor(active);
    hint.hidden = !!active || notes.length > 0;
  }

  function fit() {
    view.fit(canvas, notes);
    draw();
  }

  function refresh() {
    const empty = !notes.length;
    notes = [...items.values()].filter((item) => item.id !== TITLE && item.text).map(measure);
    if (active) {
      const latest = items.get(active.id);
      if (latest && (latest.text || !active.text)) {
        active = latest;
        if (editor.value !== latest.text) editor.value = latest.text;
      } else if (active.revision > 0) {
        editor.blur();
      }
    }
    const outside =
      empty &&
      notes.some((note) => {
        const { x, y } = view.screen(note);
        return (
          x < 0 ||
          y < 0 ||
          x + note.width * view.zoom > canvas.clientWidth ||
          y + note.height * view.zoom > canvas.clientHeight - 80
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

  navigation(canvas, view, draw, fit, (p, begin) => {
    const padding = 8 / view.zoom;
    const hit = notes.findLast(
      (note) =>
        p.x >= note.x - padding &&
        p.y >= note.y - padding &&
        p.x <= note.x + note.width + padding &&
        p.y <= note.y + note.height + padding,
    );
    selected = hit?.id;
    if (begin) {
      active = hit ?? { id: newId(), revision: 0, x: p.x, y: p.y - lineHeight / 2, text: "" };
      editor.value = active.text;
      editor.hidden = false;
      placeEditor(active);
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
    draw();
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
    if (event.key === "Escape") {
      selected = undefined;
      draw();
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selected) {
      const note = items.get(selected);
      if (note) edit({ ...note, text: "" });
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
