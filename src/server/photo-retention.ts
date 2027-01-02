import type { Database } from "bun:sqlite";

export function photoRetention(db: Database, retention: number) {
  // Match photos.id's TEXT affinity so SQLite can use both parts of the index.
  const photoId = "CAST(json_extract(photo, '$.id') AS TEXT)";
  // Keep timestamps separate so tracking a reference never rewrites a large image.
  db.exec(`
    CREATE INDEX IF NOT EXISTS photoReferences ON items(boardId, ${photoId})
      WHERE photo IS NOT NULL;
    CREATE TABLE IF NOT EXISTS unusedPhotos (
      boardId TEXT NOT NULL,
      id TEXT NOT NULL,
      unusedSince INTEGER NOT NULL,
      PRIMARY KEY (boardId, id),
      FOREIGN KEY (boardId, id) REFERENCES photos(boardId, id) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS unusedSince ON unusedPhotos(unusedSince);
  `);

  const unused = `NOT EXISTS (
    SELECT 1 FROM items WHERE items.boardId = photos.boardId
      AND photo IS NOT NULL AND ${photoId} = photos.id
  )`;
  const track = `INSERT INTO unusedPhotos (boardId, id, unusedSince)
    SELECT boardId, id, ? FROM photos WHERE ${unused}`;

  // Older databases have no upload or removal dates. Give those files a full
  // retention window, preserving any timestamps already recorded across restarts.
  db.run(`${track} ON CONFLICT DO NOTHING`, [Date.now()]);

  const mark = db.query(`${track} AND boardId = ? AND id = ?
    ON CONFLICT DO UPDATE SET unusedSince = excluded.unusedSince`);
  const clear = db.query("DELETE FROM unusedPhotos WHERE boardId = ? AND id = ?");
  // Recheck the actual references in the same statement that removes the bytes.
  const remove = db.query(`
    DELETE FROM photos WHERE (boardId, id) IN (
      SELECT boardId, id FROM unusedPhotos WHERE unusedSince <= ?
    ) AND ${unused}
  `);

  return {
    markUnused: (boardId: string, id: string, now: number) => mark.run(now, boardId, id),
    markUsed: (boardId: string, id: string) => clear.run(boardId, id),
    cleanup: () => remove.run(Date.now() - retention).changes,
  };
}
