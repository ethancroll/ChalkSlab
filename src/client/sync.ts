import type { SyncRequest, SyncResult } from "../model";
import type { BoardPhotos } from "./photos";
import type { BoardState } from "./state";

export type Connection = "online" | "offline" | "missing";

export function connect(
  id: string,
  state: BoardState,
  photos: BoardPhotos,
  update: (status: Connection) => void,
) {
  let flight: Promise<void> | undefined;
  let retry: SyncRequest | undefined;
  const endpoint = `/api/boards/${encodeURIComponent(id)}/sync`;

  async function exchange() {
    // Slow uploads shouldn't block other edits or polling for remote changes.
    photos.retry();
    const request = retry ?? state.request();
    request.changes = request.changes.filter(
      (item) => !item.photo || !photos.pending(item.photo.id),
    );
    let result: SyncResult;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(4800),
      });
      if (response.status === 404) {
        update("missing");
        return;
      }
      if (!response.ok) throw new Error();
      result = await response.json();
    } catch {
      // The server may have committed the request before the connection failed.
      if (request.changes.length) retry = request;
      update("offline");
      return;
    }
    retry = undefined;
    state.receive(request, result);
    update("online");
  }

  function sync() {
    flight ??= exchange().finally(() => {
      flight = undefined;
    });
    return flight;
  }

  window.setInterval(sync, 5000);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) sync();
  });
  sync();
  return sync;
}
