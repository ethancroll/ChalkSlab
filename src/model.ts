// The board title has a reserved ID so concurrent renames use the same revision
// checks as notes. Other IDs are generated on the device, including offline.
export const TITLE = "title";

export interface BoardSummary {
  id: string;
  title: string;
  updatedAt: number;
  preview: string | null;
}

export interface Item {
  id: string;
  revision: number;
  x: number;
  y: number;
  text: string;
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

export function sameContent(a: Item, b: Item) {
  return a.text === b.text && a.x === b.x && a.y === b.y;
}
