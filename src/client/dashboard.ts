import type { BoardSummary } from "../model";
import { element } from "./ui";

const edited = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function boardRow(board: BoardSummary) {
  const template = element<HTMLTemplateElement>("#board-row");
  const row = template.content.cloneNode(true) as DocumentFragment;
  element<HTMLAnchorElement>("a", row).href = `/boards/${board.id}`;
  element("h2", row).textContent = board.title;
  element("p", row).textContent = board.preview?.trim().replace(/\n+/g, " · ") ?? "";
  const time = element<HTMLTimeElement>("time", row);
  time.dateTime = new Date(board.updatedAt).toISOString();
  time.textContent = edited.format(board.updatedAt);
  time.setAttribute("aria-label", `Edited ${time.textContent}`);
  return row;
}

export function dashboard() {
  const library = element("#dashboard");
  library.hidden = false;
  const create = element<HTMLButtonElement>("#new-board");
  const error = element("#error");
  const fail = (message: string) => {
    error.textContent = message;
    error.hidden = false;
  };

  create.onclick = async () => {
    create.disabled = true;
    try {
      const response = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error();
      const { id } = await response.json();
      location.assign(`/boards/${id}`);
    } catch {
      create.disabled = false;
      fail("Couldn’t create a board. Check your connection and try again.");
    }
  };

  // A trip back from a board can restore the dashboard from the page cache.
  window.addEventListener("pageshow", async () => {
    create.disabled = false;
    error.hidden = true;
    try {
      const response = await fetch("/api/boards");
      if (!response.ok) throw new Error();
      const boards: BoardSummary[] = await response.json();
      const empty = boards.length === 0;
      library.classList.toggle("empty", empty);
      element("#welcome").hidden = !empty;
      element("h1", library).textContent = empty ? "No boards yet" : "Recent boards";
      element("#boards").replaceChildren(...boards.map(boardRow));
    } catch {
      fail("Couldn’t load boards. Check your connection and reload the page.");
    }
  });
}
