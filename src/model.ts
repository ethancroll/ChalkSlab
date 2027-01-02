// The board title has a reserved ID so concurrent renames use the same revision
// checks as notes. Other IDs are generated on the device, including offline.
export const TITLE = "title";

export const retention = 30 * 24 * 60 * 60 * 1000;

export interface BoardSummary {
  id: string;
  title: string;
  updatedAt: number;
  preview: string | null;
}

export interface Point {
  x: number;
  y: number;
}

export const colors = ["ink", "green", "blue", "violet", "red", "amber"] as const;
export const widths = [2, 4, 7] as const;

export interface Stroke {
  color: (typeof colors)[number];
  width: (typeof widths)[number];
}

export interface NoteStyle {
  color: Stroke["color"];
  fontSize: number;
}

export const defaultNoteStyle: NoteStyle = { color: "ink", fontSize: 20 };
export const minFontSize = 8;
export const maxFontSize = 512;

// Coordinates are relative to the item's origin, so a move only changes x and y.
export type Drawing = Stroke &
  ({ kind: "pen"; points: Point[] } | { kind: "line" | "arrow" | "rectangle"; end: Point });

export const photoTypes = ["image/jpeg", "image/png", "image/webp"];

// Only the reference and canvas dimensions travel with an item.
export interface Photo {
  id: string;
  width: number;
  height: number;
}

export interface Item extends Point {
  id: string;
  revision: number;
  text: string;
  drawing?: Drawing;
  noteStyle?: NoteStyle;
  photo?: Photo;
}

export function hasContent(item: Item) {
  return !!(item.text || item.drawing || item.photo);
}

export function deletion({ id, revision, x, y }: Item): Item {
  return { id, revision, x, y, text: "" };
}

export interface SyncRequest {
  revision: number;
  changes: Item[];
}

export interface SyncResult {
  revision: number;
  reset: boolean;
  items: Item[];
  conflicts: string[];
}

function samePoint(a: Point, b?: Point) {
  return a.x === b?.x && a.y === b.y;
}

function sameDrawing(a?: Drawing, b?: Drawing) {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind || a.color !== b.color || a.width !== b.width) return false;
  if (a.kind === "pen") {
    return (
      b.kind === "pen" &&
      a.points.length === b.points.length &&
      a.points.every((p, i) => samePoint(p, b.points[i]))
    );
  }
  return b.kind !== "pen" && samePoint(a.end, b.end);
}

export function sameContent(a: Item, b: Item) {
  const left = a.noteStyle ?? defaultNoteStyle;
  const right = b.noteStyle ?? defaultNoteStyle;
  return (
    a.text === b.text &&
    samePoint(a, b) &&
    left.color === right.color &&
    left.fontSize === right.fontSize &&
    a.photo?.id === b.photo?.id &&
    a.photo?.width === b.photo?.width &&
    a.photo?.height === b.photo?.height &&
    sameDrawing(a.drawing, b.drawing)
  );
}
