import { defaultNoteStyle, type Item, TITLE } from "../model";
import { geometry, paint } from "./drawing";
import type { BoardPhotos } from "./photos";
import type { BoardState } from "./state";
import { element } from "./ui";

function version(container: HTMLElement, item: Item, showTextStyle: boolean, photos: BoardPhotos) {
  container.style.removeProperty("color");
  if (item.photo) {
    const { id, width, height } = item.photo;
    const image = new Image();
    image.src = photos.url(id);
    image.alt = "Photo";
    container.replaceChildren(image);
    return `${width.toLocaleString()} × ${height.toLocaleString()} px`;
  }
  const drawing = item.drawing;
  if (!drawing) {
    container.textContent = item.text || "(Deleted)";
    if (!showTextStyle || !item.text) return "";
    const { color, fontSize } = item.noteStyle ?? defaultNoteStyle;
    container.style.color = `var(--${color})`;
    return `${color} · ${fontSize} px`;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 440;
  canvas.height = 204;
  canvas.setAttribute(
    "aria-label",
    `${drawing.color} ${drawing.kind}, stroke width ${drawing.width}`,
  );
  container.replaceChildren(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const { path, bounds } = geometry(drawing);
  const scale = Math.min(
    4,
    (canvas.width - 20) / bounds.width,
    (canvas.height - 20) / bounds.height,
  );
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  paint(ctx, getComputedStyle(container), drawing, path, {
    x: -bounds.x - bounds.width / 2,
    y: -bounds.y - bounds.height / 2,
  });
  if (drawing.kind === "pen" && !drawing.points.length)
    return `${drawing.color} · ${drawing.width} px dot`;
  const width = Math.round(bounds.width - drawing.width);
  const height = Math.round(bounds.height - drawing.width);
  const size =
    drawing.kind === "arrow" || drawing.kind === "line"
      ? `${Math.round(Math.hypot(drawing.end.x, drawing.end.y))} px long`
      : `${width} × ${height} px`;
  return `${drawing.color} · ${drawing.width} px stroke · ${size}`;
}

export function reviewConflict(state: BoardState, resolved: () => void, photos: BoardPhotos) {
  const dialog = element<HTMLDialogElement>("#conflict");
  const remote = state.conflicts.values().next().value;
  if (!remote || dialog.open) return;
  const local = state.items.get(remote.id);
  if (!local) return;

  const title = local.id === TITLE;
  const drawing = local.drawing || remote.drawing;
  const photo = local.photo || remote.photo;
  const styled = !!(local.noteStyle || remote.noteStyle);
  const moved = !title && (local.x !== remote.x || local.y !== remote.y);
  const position = (item: Item) =>
    moved ? `X ${item.x.toLocaleString()} · Y ${item.y.toLocaleString()}` : "";
  const combine = element("#combine");
  const draft = element<HTMLTextAreaElement>("textarea", combine);
  const merge = element("#merge");
  element("#conflict-heading").textContent = title
    ? "Two board titles"
    : photo
      ? "Two versions of this photo"
      : drawing
        ? "Two versions of this drawing"
        : "Two versions of this note";
  for (const [side, item] of [
    ["local", local],
    ["remote", remote],
  ] as const) {
    const details = version(element(`#${side}`), item, styled, photos);
    element(`#${side}-position`).textContent = [position(item), details]
      .filter(Boolean)
      .join(" · ");
  }
  element("span", combine).textContent = styled
    ? "Combined note with this device’s style and position"
    : moved
      ? "Combined note at this device’s position"
      : "Combined note";
  combine.hidden = true;
  merge.hidden = title || !!drawing || !!photo;
  merge.textContent = "Combine";

  const use = (chosen: Item) => {
    state.resolve(remote, chosen);
    dialog.close();
    resolved();
  };
  element("#mine").onclick = () => use(local);
  element("#theirs").onclick = () => use(remote);
  merge.onclick = () => {
    if (!combine.hidden) {
      use({ ...local, text: draft.value });
      return;
    }
    draft.value =
      local.text === remote.text
        ? local.text
        : [local.text, remote.text].filter(Boolean).join("\n");
    combine.hidden = false;
    merge.textContent = "Save combined";
    draft.focus();
  };
  dialog.oncancel = (event) => event.preventDefault();
  dialog.showModal();
  element("#conflict-heading").focus();
}
