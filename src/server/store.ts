import { Database } from "bun:sqlite";
import {
  type BoardSummary,
  deletion,
  hasContent,
  type Item,
  type SyncRequest,
  type SyncResult,
  sameContent,
  TITLE,
} from "../model";
import { photoRetention } from "./photo-retention";

const retention = 30 * 24 * 60 * 60 * 1000;

interface Board {
  revision: number;
  historyStart: number;
}

type Row = Omit<Item, "drawing" | "noteStyle" | "photo"> & {
  drawing: string | null;
  noteStyle: string | null;
  photo: string | null;
};

function readItem({ drawing, noteStyle, photo, ...item }: Row): Item {
  if (photo) return { ...item, photo: JSON.parse(photo) };
  if (drawing) return { ...item, drawing: JSON.parse(drawing) };
  return noteStyle ? { ...item, noteStyle: JSON.parse(noteStyle) } : item;
}

interface StoredPhoto {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}

export function openStore(filename: string) {
  const db = new Database(filename, { create: true, strict: true });
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS boards (
      id TEXT PRIMARY KEY,
      updatedAt INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      historyStart INTEGER NOT NULL DEFAULT 0
    ) STRICT;

    CREATE TABLE IF NOT EXISTS items (
      boardId TEXT NOT NULL REFERENCES boards(id),
      id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      text TEXT NOT NULL,
      deletedAt INTEGER,
      PRIMARY KEY (boardId, id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS changes ON items(boardId, revision);
    CREATE INDEX IF NOT EXISTS deletions ON items(boardId, deletedAt) WHERE deletedAt IS NOT NULL;

    CREATE TABLE IF NOT EXISTS photos (
      boardId TEXT NOT NULL REFERENCES boards(id),
      id TEXT NOT NULL,
      type TEXT NOT NULL,
      bytes BLOB NOT NULL,
      PRIMARY KEY (boardId, id)
    ) STRICT;
  `);

  // Add optional fields without rewriting existing items or their revisions.
  const columnExists = db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = ?");
  for (const column of ["drawing", "noteStyle", "photo"]) {
    if (!columnExists.get(column)) db.exec(`ALTER TABLE items ADD COLUMN ${column} TEXT`);
  }
  const unusedPhotos = photoRetention(db, retention);
  unusedPhotos.cleanup();

  const recent = db.query<BoardSummary, []>(`
    SELECT b.id, title.text AS title, b.updatedAt,
      (SELECT substr(text, 1, 240) FROM items
       WHERE boardId = b.id AND id != 'title' AND deletedAt IS NULL AND drawing IS NULL AND photo IS NULL
       ORDER BY revision DESC LIMIT 1) AS preview
    FROM boards b JOIN items title ON title.boardId = b.id AND title.id = 'title'
    ORDER BY b.updatedAt DESC, b.rowid DESC
  `);
  const board = db.query<Board, [string]>("SELECT revision, historyStart FROM boards WHERE id = ?");
  const photo = db.query<StoredPhoto, [string, string]>(
    "SELECT type, bytes FROM photos WHERE boardId = ? AND id = ?",
  );
  const hasPhoto = db.query("SELECT 1 FROM photos WHERE boardId = ? AND id = ?");
  const upload = db.query(
    "INSERT OR IGNORE INTO photos (boardId, id, type, bytes) VALUES (?, ?, ?, ?)",
  );
  const matches = db.query("SELECT 1 FROM photos WHERE boardId = ? AND id = ? AND bytes = ?");
  const savePhoto = db.transaction((id: string, photoId: string, { type, bytes }: StoredPhoto) => {
    if (!board.get(id)) return "missing";
    // Retrying an upload after a lost response must never replace an existing image.
    if (upload.run(id, photoId, type, bytes).changes) {
      unusedPhotos.markUnused(id, photoId, Date.now());
      return "created";
    }
    return matches.get(id, photoId, bytes) ? "duplicate" : "conflict";
  });

  const current = db.query<Row, [string, string]>(
    "SELECT id, revision, x, y, text, drawing, noteStyle, photo FROM items WHERE boardId = ? AND id = ?",
  );
  const changes = db.query<Row, [string, number]>(
    "SELECT id, revision, x, y, text, drawing, noteStyle, photo FROM items WHERE boardId = ? AND revision > ? ORDER BY revision",
  );
  const write = db.query(`
    INSERT INTO items (boardId, id, revision, x, y, text, drawing, noteStyle, photo, deletedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (boardId, id) DO UPDATE SET
      revision = excluded.revision, x = excluded.x, y = excluded.y,
      text = excluded.text, drawing = excluded.drawing, noteStyle = excluded.noteStyle,
      photo = excluded.photo, deletedAt = excluded.deletedAt
  `);

  const create = db.transaction(() => {
    const id = crypto.randomUUID();
    db.run("INSERT INTO boards (id, updatedAt, revision) VALUES (?, ?, 1)", [id, Date.now()]);
    write.run(id, TITLE, 1, 0, 0, "Untitled board", null, null, null, null);
    return { id };
  });

  const expired = db.query<{ last: number | null }, [string, number]>(
    "SELECT max(revision) AS last FROM items WHERE boardId = ? AND deletedAt <= ?",
  );
  const sync = db.transaction((id: string, request: SyncRequest): SyncResult | null | undefined => {
    const state = board.get(id);
    if (!state) return;
    // Validate all references before committing any changes in this batch.
    for (const { photo } of request.changes) {
      if (photo && !hasPhoto.get(id, photo.id)) return null;
    }

    const now = Date.now();
    const last = expired.get(id, now - retention)?.last;
    if (last) {
      state.historyStart = Math.max(last, state.historyStart);
      db.run("DELETE FROM items WHERE boardId = ? AND deletedAt <= ?", [id, now - retention]);
      db.run("UPDATE boards SET historyStart = ? WHERE id = ?", [state.historyStart, id]);
    }

    const reset = request.revision < state.historyStart || request.revision > state.revision;
    const since = reset ? 0 : request.revision;
    const conflicts: string[] = [];
    const extra: Item[] = [];
    let revision = state.revision;
    for (const change of request.changes) {
      const row = current.get(id, change.id);
      const saved = row && readItem(row);
      // A retry after a lost response may already have been committed.
      const duplicate = saved && sameContent(saved, change);
      if (duplicate || change.revision !== (saved?.revision ?? 0)) {
        if (!duplicate) conflicts.push(change.id);
        // The latest version may already be behind this client's board cursor.
        if (!saved || saved.revision <= since) {
          extra.push(saved ?? { ...deletion(change), revision: 0 });
        }
        continue;
      }
      write.run(
        id,
        change.id,
        ++revision,
        change.x,
        change.y,
        change.text,
        change.drawing ? JSON.stringify(change.drawing) : null,
        change.noteStyle ? JSON.stringify(change.noteStyle) : null,
        change.photo ? JSON.stringify(change.photo) : null,
        hasContent(change) ? null : now,
      );
      if (saved?.photo?.id !== change.photo?.id) {
        if (saved?.photo) unusedPhotos.markUnused(id, saved.photo.id, now);
        if (change.photo) unusedPhotos.markUsed(id, change.photo.id);
      }
    }
    if (revision !== state.revision) {
      db.run("UPDATE boards SET revision = ?, updatedAt = ? WHERE id = ?", [revision, now, id]);
    }
    return {
      revision,
      reset,
      items: changes.all(id, since).map(readItem).concat(extra),
      conflicts,
    };
  });

  return {
    list: () => recent.all(),
    create,
    sync,
    savePhoto,
    cleanupPhotos: unusedPhotos.cleanup,
    getPhoto: (id: string, photoId: string) => photo.get(id, photoId),
    close: () => db.close(),
  };
}
