import { type Item, TITLE } from "../model";
import type { BoardState } from "./state";
import { element } from "./ui";

export function reviewConflict(state: BoardState, resolved: () => void) {
  const dialog = element<HTMLDialogElement>("#conflict");
  const remote = state.conflicts.values().next().value;
  if (!remote || dialog.open) return;
  const local = state.items.get(remote.id);
  if (!local) return;

  const title = local.id === TITLE;
  const combine = element("#combine");
  const draft = element<HTMLTextAreaElement>("textarea", combine);
  const merge = element("#merge");
  element("#conflict-heading").textContent = title
    ? "Two board titles"
    : "Two versions of this note";
  element("#local").textContent = local.text || "(Deleted)";
  element("#remote").textContent = remote.text || "(Deleted)";
  combine.hidden = true;
  merge.hidden = title;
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
    draft.value = [local.text, remote.text].filter(Boolean).join("\n");
    combine.hidden = false;
    merge.textContent = "Save combined";
    draft.focus();
  };
  dialog.oncancel = (event) => event.preventDefault();
  dialog.showModal();
  element("#conflict-heading").focus();
}
