export function element<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element ${selector}`);
  return node;
}

export function themeMenu() {
  const menu = element<HTMLDetailsElement>("#theme");
  const media = matchMedia("(prefers-color-scheme: dark)");
  const options = menu.querySelectorAll<HTMLInputElement>("input");
  const set = () => {
    const mode = element<HTMLInputElement>("input:checked", menu).value;
    document.documentElement.dataset.theme =
      mode === "system" ? (media.matches ? "dark" : "light") : mode;
    window.dispatchEvent(new Event("themechange"));
  };
  const saved = localStorage.getItem("theme");
  const choice = Array.from(options).find((item) => item.value === saved);
  (choice ?? element<HTMLInputElement>("input", menu)).checked = true;
  set();
  media.addEventListener("change", set);
  menu.onchange = () => {
    localStorage.setItem("theme", element<HTMLInputElement>("input:checked", menu).value);
    set();
    menu.open = false;
  };
  document.addEventListener("pointerdown", (event) => {
    if (!menu.contains(event.target as Node)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") menu.open = false;
  });
}
