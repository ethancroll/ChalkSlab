import {
  colors,
  type Drawing,
  maxFontSize,
  minFontSize,
  type NoteStyle,
  type Point,
  type SyncRequest,
  TITLE,
  widths,
} from "../model";
import type { openStore } from "./store";

function validRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validPoint(point: Point) {
  return Number.isFinite(point?.x) && Number.isFinite(point?.y);
}

function validDrawing(drawing: Drawing) {
  if (!drawing || !colors.includes(drawing.color) || !widths.includes(drawing.width)) return false;
  switch (drawing.kind) {
    case "pen":
      return Array.isArray(drawing.points) && drawing.points.every(validPoint);
    case "line":
    case "arrow":
    case "rectangle":
      return validPoint(drawing.end);
    default:
      return false;
  }
}

function validNoteStyle(style: NoteStyle) {
  return (
    style &&
    colors.includes(style.color) &&
    Number.isInteger(style.fontSize) &&
    style.fontSize >= minFontSize &&
    style.fontSize <= maxFontSize
  );
}

function validSync(body: Partial<SyncRequest> | null): body is SyncRequest {
  if (!validRevision(body?.revision) || !Array.isArray(body.changes)) return false;
  const ids = new Set<string>();
  for (const item of body.changes) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^[\w-]{1,64}$/.test(item.id) ||
      ids.has(item.id) ||
      !validRevision(item.revision) ||
      item.revision > body.revision ||
      !validPoint(item) ||
      typeof item.text !== "string" ||
      (item.drawing !== undefined && (item.text !== "" || !validDrawing(item.drawing))) ||
      (item.noteStyle !== undefined &&
        (item.drawing || item.id === TITLE || !validNoteStyle(item.noteStyle))) ||
      (item.id === TITLE && (!item.text.trim() || /[\r\n]/.test(item.text)))
    )
      return false;
    ids.add(item.id);
  }
  return true;
}

function isJson(request: Request) {
  return request.headers.get("content-type")?.split(";")[0] === "application/json";
}

export function api(store: ReturnType<typeof openStore>) {
  return {
    "/api/boards": {
      GET: () => Response.json(store.list(), { headers: { "Cache-Control": "no-store" } }),
      POST: (request: Request) => {
        if (!isJson(request)) return new Response("Expected JSON", { status: 415 });
        return Response.json(store.create(), { status: 201 });
      },
    },
    "/api/boards/:id/sync": {
      POST: async (request: Bun.BunRequest<"/api/boards/:id/sync">) => {
        if (!isJson(request)) {
          return new Response("Expected JSON", { status: 415 });
        }
        const body = await request.json().catch(() => null);
        if (!validSync(body)) return new Response("Invalid changes", { status: 400 });
        const result = store.sync(request.params.id, body);
        return result ? Response.json(result) : new Response("Board not found", { status: 404 });
      },
    },
  };
}
