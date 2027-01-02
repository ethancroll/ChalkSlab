import { hasContent, type Item, photoTypes, retention } from "../model";
import type { Placed } from "./selection";
import { element } from "./ui";
import type { Bounds, Viewport } from "./viewport";

export function photoBounds(
  image: HTMLImageElement,
  index: number,
  count: number,
  width: number,
  height: number,
  view: Viewport,
  placed: Placed[],
): Bounds {
  // Lay out a batch in the visible canvas. Offset repeated pastes so each is reachable.
  const columns = Math.min(count, Math.ceil(Math.sqrt((count * width) / height)));
  const rows = Math.ceil(count / columns);
  const cellWidth = width / columns;
  const cellHeight = height / rows;
  const scale = Math.min(
    1,
    Math.min(520, cellWidth * 0.76) / image.naturalWidth,
    Math.min(420, cellHeight * 0.68) / image.naturalHeight,
  );
  const w = (image.naturalWidth * scale) / view.zoom;
  const h = (image.naturalHeight * scale) / view.zoom;
  const center = view.world({
    x: ((index % columns) + 0.5) * cellWidth,
    y: (Math.floor(index / columns) + 0.5) * cellHeight,
  });
  const step = 32 / view.zoom;
  const occupied = ({ item, bounds }: Placed) =>
    item.photo &&
    Math.abs(bounds.x + bounds.width / 2 - center.x) < step &&
    Math.abs(bounds.y + bounds.height / 2 - center.y) < step;
  for (let i = 1; i <= 4 && placed.some(occupied); i++) {
    // Alternate sides to keep the corners within reach on narrow screens.
    const delta = (i % 2 ? 1 : -1) * i * step;
    center.x += delta;
    center.y += delta;
  }
  return { x: center.x - w / 2, y: center.y - h / 2, width: w, height: h };
}

interface Upload {
  blob: Blob;
  flight?: Promise<void>;
  failed: boolean;
  paused?: boolean;
}

export class BoardPhotos {
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly uploads = new Map<string, Upload>();
  private deleted: { item: Item; expires: number }[] = [];
  private readonly base: string;
  preparing?: Promise<void>;

  constructor(
    boardId: string,
    private readonly showStatus: () => void,
  ) {
    this.base = `/api/boards/${encodeURIComponent(boardId)}/photos/`;
  }

  url(id: string) {
    return this.base + encodeURIComponent(id);
  }

  input(
    insert: (image: HTMLImageElement, file: File, index: number, count: number) => void,
    select: () => void,
  ) {
    const picker = element<HTMLInputElement>("#photo-files");
    const error = element("#photo-error");
    element("button", error).onclick = () => {
      error.hidden = true;
    };
    const report = (message: string) => {
      element("span", error).textContent = message;
      error.hidden = false;
    };
    const read = async (files: File[]) => {
      error.hidden = true;
      // Decode one at a time to avoid a spike in memory on phones.
      for (const [index, file] of files.entries()) {
        if (!photoTypes.includes(file.type)) {
          report("Unsupported photo. Choose a JPEG, PNG, or WebP file.");
          continue;
        }
        if (file.size > 128 * 1024 * 1024) {
          report("This photo exceeds the server’s 128 MB limit.");
          continue;
        }
        const image = new Image();
        const url = URL.createObjectURL(file);
        try {
          image.src = url;
          await image.decode();
        } catch {
          report("Couldn’t read this photo. Try another image.");
          continue;
        } finally {
          URL.revokeObjectURL(url);
        }
        insert(image, file, index, files.length);
      }
    };
    const load = (files: File[]) => {
      const job = (this.preparing ?? Promise.resolve()).then(() => read(files));
      this.preparing = job;
      this.showStatus();
      job.finally(() => {
        if (job === this.preparing) this.preparing = undefined;
        this.showStatus();
      });
    };
    picker.accept = photoTypes.join(",");
    element("#add-photo").onclick = () => picker.click();
    picker.onchange = () => {
      if (!picker.files?.length) return;
      select();
      load([...picker.files]);
      picker.value = "";
    };
    document.addEventListener("paste", (event) => {
      if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, [contenteditable]")
      )
        return;
      const files = Array.from(event.clipboardData?.files ?? []).filter((file) =>
        file.type.startsWith("image/"),
      );
      if (!files.length) return;
      event.preventDefault();
      load(files);
    });
  }

  add(id: string, image: HTMLImageElement, blob: Blob) {
    this.images.set(id, image);
    const upload = { blob, failed: false };
    this.uploads.set(id, upload);
    this.send(id, upload);
  }

  private send(id: string, upload: Upload) {
    if (upload.paused) return;
    upload.flight ??= fetch(this.url(id), {
      method: "PUT",
      body: upload.blob,
      signal: AbortSignal.timeout(60000),
    })
      .then((response) => {
        if (!response.ok) throw new Error();
        this.uploads.delete(id);
        if (upload.failed) this.showStatus();
      })
      .catch(() => {
        upload.flight = undefined;
        upload.failed = true;
        this.showStatus();
      });
    return upload.flight;
  }

  get failed() {
    return [...this.uploads.values()].some((upload) => !upload.paused && upload.failed);
  }

  pending(id: string) {
    return this.uploads.has(id);
  }

  retry() {
    return Promise.all([...this.uploads].map(([id, upload]) => this.send(id, upload)));
  }

  rememberDeletion(item: Item) {
    if (item.photo) this.deleted.push({ item, expires: Date.now() + retention });
  }

  undoDeletion(items: ReadonlyMap<string, Item>) {
    while (this.deleted.length) {
      const entry = this.deleted.pop();
      if (!entry || entry.expires <= Date.now()) continue;
      const current = items.get(entry.item.id);
      // A save may have advanced the deletion's revision since the keypress.
      if (current && !hasContent(current)) return { ...entry.item, revision: current.revision };
    }
  }

  refresh(items: ReadonlyMap<string, Item>, draw: () => void) {
    const keep = new Set<string>();
    for (const { photo } of items.values()) {
      if (!photo) continue;
      keep.add(photo.id);
      const cached = this.images.get(photo.id);
      if (cached && (!cached.complete || cached.naturalWidth)) continue;
      const image = new Image();
      this.images.set(photo.id, image);
      image.onload = image.onerror = draw;
      image.src = this.url(photo.id);
    }
    // A remote restoration or an expired deletion invalidates our local undo.
    const now = Date.now();
    this.deleted = this.deleted.filter(({ item, expires }) => {
      const current = items.get(item.id);
      return expires > now && current && !hasContent(current);
    });
    // Pause retries while deleted, but keep unsent originals available for undo.
    for (const [id, upload] of this.uploads) upload.paused = !keep.has(id);
    for (const [index, { item }] of this.deleted.entries()) {
      // Older saved photos can be fetched again without retaining every decoded image.
      if (item.photo && (this.pending(item.photo.id) || index >= this.deleted.length - 5))
        keep.add(item.photo.id);
    }
    for (const id of this.images.keys()) {
      if (!keep.has(id)) {
        this.images.delete(id);
        this.uploads.delete(id);
      }
    }
  }

  paint(ctx: CanvasRenderingContext2D, item: Item, style: CSSStyleDeclaration) {
    const photo = item.photo;
    if (!photo) return;
    const image = this.images.get(photo.id);
    if (image?.complete && image.naturalWidth) {
      ctx.drawImage(image, item.x, item.y, photo.width, photo.height);
      return;
    }
    ctx.save();
    ctx.fillStyle = style.getPropertyValue("--hover");
    ctx.fillRect(item.x, item.y, photo.width, photo.height);
    ctx.fillStyle = style.getPropertyValue("--muted");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.min(16, photo.height / 3)}px ${style.fontFamily}`;
    ctx.fillText(
      image?.complete ? "Photo unavailable" : "Loading…",
      item.x + photo.width / 2,
      item.y + photo.height / 2,
      photo.width * 0.8,
    );
    ctx.restore();
  }
}
