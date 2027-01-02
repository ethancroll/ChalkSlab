import { type Item, TITLE } from "../model";
import { boardCanvas } from "./canvas";
import { reviewConflict } from "./conflicts";
import { BoardPhotos } from "./photos";
import { BoardState } from "./state";
import { type Connection, connect } from "./sync";
import { element } from "./ui";

export function board(id: string) {
  document.body.classList.add("workspace");
  element("#board-heading").hidden = false;
  element("#board").hidden = false;
  const title = element<HTMLInputElement>("#title");
  const status = element("#status");
  const hint = element("#hint");
  const state = new BoardState();
  const photos = new BoardPhotos(id, showStatus);
  let connection: Connection = "online";
  let refresh: (() => void) | undefined;

  function warn(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = true;
  }

  function showStatus() {
    if (state.unsaved || photos.preparing) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
    status.dataset.state = connection;
    if (connection === "missing") status.textContent = "Board not found";
    else if (photos.preparing) status.textContent = "Adding photos…";
    else if (connection === "offline")
      status.textContent = state.unsaved ? "Unsaved · retrying" : "Offline · retrying";
    else if (state.conflicts.size) status.textContent = "Review edits";
    else if (photos.failed) status.textContent = "Unsaved · retrying";
    else status.textContent = state.unsaved ? "Saving…" : "Saved";
  }

  function edit(item: Item) {
    state.edit(item);
    showStatus();
  }

  function render() {
    showStatus();
    const name = state.items.get(TITLE);
    if (!name) {
      hint.hidden = false;
      hint.textContent =
        connection === "missing"
          ? "Board not found. Return to ChalkSlab to see your boards."
          : "Can’t reach this board. Retrying…";
      return;
    }

    document.title = `${name.text} · ChalkSlab`;
    if (title.value !== name.text) title.value = name.text;
    if (!refresh) {
      title.disabled = false;
      element("#tools").hidden = false;
      refresh = boardCanvas(state.items, edit, photos);
    } else {
      refresh();
    }
    reviewConflict(state, render, photos);
  }

  title.oninput = () => {
    const name = state.items.get(TITLE);
    if (name && title.value.trim()) edit({ ...name, text: title.value });
  };
  title.onblur = () => {
    const name = state.items.get(TITLE);
    if (!name) return;
    title.value = title.value.trim() || name.text;
    if (title.value !== name.text) edit({ ...name, text: title.value });
  };
  title.onkeydown = (event) => {
    if (!event.isComposing && (event.key === "Enter" || event.key === "Escape")) title.blur();
  };

  const sync = connect(id, state, photos, (status) => {
    connection = status;
    render();
  });

  element(".brand").onclick = async (event) => {
    if ((!state.unsaved && !photos.preparing) || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    await photos.preparing;
    await photos.retry();
    await sync();
    // A poll already in progress may predate the last keystrokes.
    if (state.unsaved && connection === "online" && !state.conflicts.size) await sync();
    if (state.conflicts.size) return;
    if (state.unsaved) {
      // Mobile browsers may skip beforeunload on navigation.
      if (!window.confirm("Some changes haven’t saved. Leave this board and lose those changes?"))
        return;
      window.removeEventListener("beforeunload", warn);
    }
    location.assign("/");
  };
}
