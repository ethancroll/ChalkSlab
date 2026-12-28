import { colors, type Drawing, type Stroke, widths } from "../model";
import { element } from "./ui";

export type Tool = "select" | "pan" | "text" | "eraser" | Drawing["kind"];

export function toolbar(change: (tool: Tool) => void) {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-tool]");
  const stroke = element("#stroke");
  const edges = element("#edges");
  let tool: Tool = "select";
  let color: Stroke["color"] = "ink";
  let width: Stroke["width"] = 2;
  let handDrawn = false;

  function select(next: Tool) {
    tool = next;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === next));
    }
    edges.hidden = next !== "line" && next !== "arrow" && next !== "rectangle";
    stroke.hidden = edges.hidden && next !== "pen";
    change(tool);
  }
  for (const button of buttons) button.onclick = () => select(button.dataset.tool as Tool);

  function option(group: HTMLElement, label: string, choose: () => void) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(!group.childElementCount));
    button.onclick = () => {
      for (const other of group.children)
        other.setAttribute("aria-pressed", String(other === button));
      choose();
    };
    group.append(button);
    return button;
  }
  for (const ink of colors) {
    const button = option(element("#colors"), ink[0]?.toUpperCase() + ink.slice(1), () => {
      color = ink;
    });
    button.style.setProperty("--swatch", `var(--${ink})`);
  }
  for (const size of widths) {
    const button = option(element("#widths"), `Stroke width ${size}`, () => {
      width = size;
    });
    button.style.setProperty("--weight", `${size}px`);
  }
  for (const button of edges.querySelectorAll("button")) {
    button.onclick = () => {
      handDrawn = button.id === "hand-drawn";
      for (const other of edges.children)
        other.setAttribute("aria-pressed", String(other === button));
    };
  }

  return {
    select,
    get tool() {
      return tool;
    },
    drawing(kind: Drawing["kind"]): Drawing {
      return kind === "pen"
        ? { kind, color, width, points: [] }
        : { kind, color, width, handDrawn, end: { x: 0, y: 0 } };
    },
  };
}
