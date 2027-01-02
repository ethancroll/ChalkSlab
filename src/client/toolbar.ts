import {
  colors,
  type Drawing,
  defaultNoteStyle,
  type Item,
  maxFontSize,
  minFontSize,
  type NoteStyle,
  type Stroke,
  widths,
} from "../model";
import { dismissibleMenu, element } from "./ui";

export type Tool = "select" | "pan" | "text" | "eraser" | Drawing["kind"];
type StrokeChange = { color: Stroke["color"] } | { width: Stroke["width"] };
export type StyleChange = StrokeChange | { fontSize: number };

export function toolbar(change: (tool: Tool) => void, restyle: (style: StyleChange) => void) {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-tool]");
  const stroke = element("#stroke");
  const photoActions = element("#photo-actions");
  const picker = element<HTMLDetailsElement>("#color-picker");
  const closePicker = dismissibleMenu(picker);
  const currentColor = element("summary", picker);
  const colorName = element("span", currentColor);
  const palette = element("#colors");
  const weights = element("#widths");
  const textSizes = element("#text-sizes");
  const sizeLabel = element("#font-size");
  const smaller = element<HTMLButtonElement>("#smaller");
  const larger = element<HTMLButtonElement>("#larger");
  let tool: Tool = "select";
  const brush: Stroke = { color: "ink", width: 2 };
  let textSize = defaultNoteStyle.fontSize;

  function select(next: Tool) {
    tool = next;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === next));
    }
    change(tool);
    showSelection();
  }
  for (const button of buttons) button.onclick = () => select(button.dataset.tool as Tool);

  function option(group: HTMLElement, label: string, patch: StrokeChange) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.onclick = () => {
      if (tool === "select") restyle(patch);
      else {
        Object.assign(brush, patch);
        showSelection();
      }
      if ("color" in patch) closePicker();
    };
    group.append(button);
    return button;
  }
  const swatches = colors.map((color) => {
    const button = option(palette, color.charAt(0).toUpperCase() + color.slice(1), { color });
    button.style.setProperty("--swatch", `var(--${color})`);
    return button;
  });
  const strokes = widths.map((width) => {
    const button = option(weights, `Stroke width ${width}`, { width });
    button.style.setProperty("--weight", `${width}px`);
    return button;
  });
  smaller.onclick = () => restyle({ fontSize: Math.max(minFontSize, textSize - 2) });
  larger.onclick = () => restyle({ fontSize: Math.min(maxFontSize, textSize + 2) });

  function showSelection(item?: Item) {
    photoActions.hidden = tool !== "select" || !item?.photo;
    let style: Stroke | NoteStyle | undefined;
    if (tool === "select") {
      if (item && !item.photo) style = item.drawing ?? item.noteStyle ?? defaultNoteStyle;
    } else if (tool !== "pan" && tool !== "text" && tool !== "eraser") {
      style = brush;
    }
    stroke.hidden = !style;
    if (!style) {
      picker.open = false;
      return;
    }
    for (const [i, button] of swatches.entries()) {
      const selected = colors[i] === style.color;
      button.setAttribute("aria-pressed", String(selected));
      if (selected) {
        currentColor.style.setProperty("--swatch", `var(--${style.color})`);
        currentColor.setAttribute("aria-label", `Color, ${button.title}`);
        colorName.textContent = button.title;
      }
    }
    weights.hidden = "fontSize" in style;
    textSizes.hidden = "width" in style;
    if ("fontSize" in style) {
      textSize = style.fontSize;
      sizeLabel.textContent = String(textSize);
      smaller.disabled = textSize <= minFontSize;
      larger.disabled = textSize >= maxFontSize;
    } else {
      for (const [i, button] of strokes.entries()) {
        button.setAttribute("aria-pressed", String(widths[i] === style.width));
      }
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
        ? { kind, ...brush, points: [] }
        : { kind, ...brush, end: { x: 0, y: 0 } };
    },
  };
}
