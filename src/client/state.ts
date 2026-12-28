import { hasContent, type Item, type SyncRequest, type SyncResult, sameContent } from "../model";

export class BoardState {
  revision = 0;
  readonly items = new Map<string, Item>();
  readonly conflicts = new Map<string, Item>();
  private readonly pending = new Map<string, Item>();

  get unsaved() {
    return this.pending.size > 0;
  }

  edit(item: Item) {
    this.items.set(item.id, item);
    this.pending.set(item.id, item);
  }

  request(): SyncRequest {
    return {
      revision: this.revision,
      changes: [...this.pending.values()].filter((item) => !this.conflicts.has(item.id)),
    };
  }

  receive(request: SyncRequest, result: SyncResult) {
    this.revision = result.revision;
    if (result.reset) {
      for (const id of this.items.keys()) {
        if (!this.pending.has(id)) this.items.delete(id);
      }
    }
    const sent = new Set(request.changes.map((item) => item.id));
    const rejected = new Set(result.conflicts);
    for (const saved of result.items) {
      const id = saved.id;
      const local = this.pending.get(id);
      if (this.conflicts.has(id)) {
        // Keep the draft intact while a person is reviewing the previous pair.
        this.conflicts.set(id, saved);
      } else if (!local || sameContent(local, saved)) {
        this.pending.delete(id);
        // An open editor can still resume typing after clearing a saved note.
        this.items.set(id, saved);
      } else if (sent.has(id) && !rejected.has(id)) {
        // The submitted version was accepted. Keystrokes since then are newer.
        this.edit({ ...local, revision: saved.revision });
      } else if (rejected.has(id) || local.revision !== saved.revision) {
        this.conflicts.set(id, saved);
      }
    }
  }

  resolve(shown: Item, choice: Item) {
    const latest = this.conflicts.get(shown.id);
    if (!latest) return;
    this.conflicts.delete(shown.id);
    if (sameContent(choice, shown)) {
      this.pending.delete(shown.id);
      if (hasContent(latest)) this.items.set(shown.id, latest);
      else this.items.delete(shown.id);
    } else {
      // A newer remote edit during review must get its own revision check.
      this.edit({ ...choice, revision: shown.revision });
    }
  }
}
