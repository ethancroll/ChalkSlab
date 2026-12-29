export function element<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element ${selector}`);
  return node;
}

export function dismissibleMenu(menu: HTMLDetailsElement) {
  const trigger = element("summary", menu);

  function close() {
    menu.open = false;
    trigger.focus();
  }

  function closeOutside(event: Event) {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  }
  document.addEventListener("pointerdown", closeOutside);
  document.addEventListener("focusin", closeOutside);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      event.stopPropagation();
      close();
    }
  });
  return close;
}

export function themeMenu() {
  const menu = element<HTMLDetailsElement>("#theme");
  const close = dismissibleMenu(menu);
  const media = matchMedia("(prefers-color-scheme: dark)");
  const choices = Array.from(menu.querySelectorAll<HTMLInputElement>("input"));

  function apply() {
    const mode = element<HTMLInputElement>("input:checked", menu).value;
    document.documentElement.dataset.theme =
      mode === "system" ? (media.matches ? "dark" : "light") : mode;
    window.dispatchEvent(new Event("themechange"));
  }

  function restore() {
    const saved = localStorage.getItem("theme");
    const choice =
      choices.find((option) => option.value === saved) ?? element<HTMLInputElement>("input", menu);
    choice.checked = true;
    apply();
  }

  restore();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) restore();
  });
  media.addEventListener("change", apply);
  menu.onchange = () => {
    localStorage.setItem("theme", element<HTMLInputElement>("input:checked", menu).value);
    apply();
  };

  // Arrow keys change the checked radio without leaving the menu.
  menu.onclick = (event) => {
    if (event.detail && event.target instanceof Element && event.target.closest("label")) close();
  };
  menu.onkeydown = (event) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      close();
    }
  };
}
