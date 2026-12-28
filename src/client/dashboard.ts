import type { BoardSummary } from "../model";
import { element } from "./ui";

function card(board: BoardSummary) {
  const template = element<HTMLTemplateElement>("#card");
  const link = element<HTMLAnchorElement>(
    "a",
    template.content.cloneNode(true) as DocumentFragment,
  );
  link.href = `/boards/${board.id}`;
  element("h2", link).textContent = board.title;
  element(".dotted span", link).textContent = board.preview;
  const date = new Date(board.updatedAt);
  const time = element<HTMLTimeElement>("time", link);
  time.dateTime = date.toISOString();
  time.textContent = `Edited ${date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
  return link;
}

export function dashboard() {
  element("#dashboard").hidden = false;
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
      element("#welcome").hidden = boards.length > 0;
      element("#boards").replaceChildren(...boards.map(card));
    } catch {
      fail("Couldn’t load boards. Check your connection and reload the page.");
    }
  });
}
