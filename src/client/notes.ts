import { defaultNoteStyle, type Item } from "../model";
import type { Viewport } from "./viewport";

const spacing = 1.4;
export const defaultLineHeight = defaultNoteStyle.fontSize * spacing;

export function measureNote(
  ctx: CanvasRenderingContext2D,
  item: Item,
  fontSize = item.noteStyle?.fontSize ?? defaultNoteStyle.fontSize,
) {
  const lines = item.text.split("\n");
  ctx.font = `${fontSize}px ${getComputedStyle(ctx.canvas).fontFamily}`;
  let width = fontSize * 0.8;
  for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
  return { x: item.x, y: item.y, width, height: fontSize * spacing * lines.length };
}

export function paintNote(ctx: CanvasRenderingContext2D, style: CSSStyleDeclaration, item: Item) {
  const { fontSize, color } = item.noteStyle ?? defaultNoteStyle;
  ctx.font = `${fontSize}px ${style.fontFamily}`;
  ctx.fillStyle = style.getPropertyValue(`--${color}`);
  ctx.textBaseline = "middle";
  item.text.split("\n").forEach((line, index) => {
    ctx.fillText(line, item.x, item.y + (index + 0.5) * fontSize * spacing);
  });
}

export function placeEditor(
  ctx: CanvasRenderingContext2D,
  editor: HTMLTextAreaElement,
  view: Viewport,
  item: Item,
) {
  const { canvas } = ctx;
  const { color, fontSize } = item.noteStyle ?? defaultNoteStyle;
  const pos = view.screen(item);
  // Keep the editor legible and at least one full line visible at extreme zoom levels.
  const pixels = Math.max(
    16,
    Math.min(fontSize * view.zoom, canvas.clientHeight / 2, canvas.clientWidth / 3),
  );
  // Optical sizing can change glyph widths at the editor's zoomed font size.
  const size = measureNote(ctx, item, pixels);
  const width = Math.min(canvas.clientWidth - 24, Math.max(196, size.width + 34));
  const height = Math.min(canvas.clientHeight - 24, size.height + 18);
  const left = Math.max(12, Math.min(pos.x - 9, canvas.clientWidth - width - 12));
  const top = Math.max(12, Math.min(pos.y - 9, canvas.clientHeight - height - 12));
  Object.assign(editor.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
    color: `var(--${color})`,
    fontSize: `${pixels}px`,
    lineHeight: `${pixels * spacing}px`,
  });
}
