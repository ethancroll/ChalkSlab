import { colors, type Drawing, type Stroke, widths } from "../model";
import { element } from "./ui";

export type Tool = "select" | "pan" | "text" | "eraser" | Drawing["kind"];

export function toolbar(change: (tool: Tool) => void, recolor: (color: Stroke["color"]) => void) {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-tool]");
  const stroke = element("#stroke");
  const palette = element("#colors");
  const weights = element("#widths");
  let tool: Tool = "select";
  let color: Stroke["color"] = "ink";
  let width: Stroke["width"] = 2;

  function select(next: Tool) {
    tool = next;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === next));
    }
    change(tool);
    showSelection();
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
  const swatches = colors.map((ink) => {
    const button = option(palette, ink.charAt(0).toUpperCase() + ink.slice(1), () => {
      if (tool === "select") recolor(ink);
      else color = ink;
    });
    button.style.setProperty("--swatch", `var(--${ink})`);
    return button;
  });
  for (const size of widths) {
    const button = option(weights, `Stroke width ${size}`, () => {
      width = size;
    });
    button.style.setProperty("--weight", `${size}px`);
  }

  function showSelection(drawing?: Drawing) {
    const rectangle = tool === "select" && drawing?.kind === "rectangle";
    stroke.hidden =
      !rectangle && (tool === "select" || tool === "pan" || tool === "text" || tool === "eraser");
    weights.hidden = rectangle;
    const current = rectangle ? drawing.color : color;
    for (const [i, button] of swatches.entries()) {
      button.setAttribute("aria-pressed", String(colors[i] === current));
    }
  }

  return {
    select,
    showSelection,
    get tool() {
      return tool;
    },
    drawing(kind: Drawing["kind"]): Drawing {
      return kind === "pen"
        ? { kind, color, width, points: [] }
        : { kind, color, width, end: { x: 0, y: 0 } };
    },
  };
}
