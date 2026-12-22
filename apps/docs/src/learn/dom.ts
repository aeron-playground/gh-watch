// Small helpers that change the page only where the wanted HTML is different.
export const written = new WeakMap<Element, string>(); // what each element was last made from

// Changes an element's inside. True when there was something to change.
export function write(el: Element, html: string): boolean {
  if (written.get(el) === html) return false;
  written.set(el, html);
  el.innerHTML = html;
  return true;
}

export function build(html: string): HTMLElement {
  const made = document.createElement("template");
  made.innerHTML = html;
  return made.content.firstElementChild as HTMLElement;
}

// Makes an element look like the given HTML, and keeps the element itself.
export function become(el: HTMLElement, html: string): void {
  if (written.get(el) === html) return;
  written.set(el, html);
  const to = build(html), { tabIndex } = el;
  for (const a of [...el.attributes]) if (!to.hasAttribute(a.name) && a.name !== "style") el.removeAttribute(a.name);
  for (const a of to.attributes) el.setAttribute(a.name, a.value);
  el.tabIndex = tabIndex;
  if (el.innerHTML !== to.innerHTML) el.innerHTML = to.innerHTML;
}
