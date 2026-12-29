import {
  colors,
  type Drawing,
  maxFontSize,
  minFontSize,
  type NoteStyle,
  type Photo,
  type Point,
  type SyncRequest,
  TITLE,
  widths,
} from "../model";
import type { openStore } from "./store";

function validId(id: unknown): id is string {
  return typeof id === "string" && /^[\w-]{1,64}$/.test(id);
}

function validPhoto(photo: Photo) {
  return (
    validId(photo?.id) &&
    Object.keys(photo).length === 3 &&
    Number.isFinite(photo.width) &&
    photo.width > 0 &&
    Number.isFinite(photo.height) &&
    photo.height > 0
  );
}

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
      !validId(item.id) ||
      ids.has(item.id) ||
      !validRevision(item.revision) ||
      item.revision > body.revision ||
      !validPoint(item) ||
      typeof item.text !== "string" ||
      (item.photo !== undefined &&
        (item.text !== "" || item.drawing || item.noteStyle || !validPhoto(item.photo))) ||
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
    "/api/boards/:id/photos/:photoId": {
      PUT: async (request: Bun.BunRequest<"/api/boards/:id/photos/:photoId">) => {
        const { id, photoId } = request.params;
        if (!validId(photoId)) return new Response("Invalid photo ID", { status: 400 });
        const type = request.headers.get("content-type");
        if (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp")
          return new Response("Unsupported photo type", { status: 415 });
        const bytes = await request.bytes();
        const info = await new Bun.Image(bytes).metadata().catch(() => null);
        if (!info || type !== `image/${info.format}`)
          return new Response("Invalid photo", { status: 400 });
        const result = store.savePhoto(id, photoId, { type, bytes });
        if (result === "missing") return new Response("Board not found", { status: 404 });
        if (result === "conflict") return new Response("Photo ID in use", { status: 409 });
        return new Response(null, { status: result === "created" ? 201 : 204 });
      },
      GET: (request: Bun.BunRequest<"/api/boards/:id/photos/:photoId">) => {
        const { id, photoId } = request.params;
        const photo = store.getPhoto(id, photoId);
        if (!photo) return new Response("Photo not found", { status: 404 });
        return new Response(photo.bytes, {
          headers: {
            "Content-Type": photo.type,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=31536000, immutable",
          },
        });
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
        if (result === null) return new Response("Unknown photo", { status: 400 });
        return result ? Response.json(result) : new Response("Board not found", { status: 404 });
      },
    },
  };
}
