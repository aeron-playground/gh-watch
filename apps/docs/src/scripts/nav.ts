// The small-screen menu, and the live count on the logo.
const menu = document.querySelector<HTMLButtonElement>(".menu");
const links = document.getElementById("nav-links");
const badge = document.querySelector<HTMLElement>(".nbadge[data-live]");

function setOpen(open: boolean) {
  links?.classList.toggle("open", open);
  menu?.setAttribute("aria-expanded", String(open));
}

menu?.addEventListener("click", () => setOpen(menu.getAttribute("aria-expanded") !== "true"));
links?.addEventListener("click", () => setOpen(false));
document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest("nav")) setOpen(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || menu?.getAttribute("aria-expanded") !== "true") return;
  setOpen(false);
  menu.focus();
});

// The demo sends the text to show, so the logo and the bar icon never disagree.
window.addEventListener("ghw:badge", (e) => {
  if (!badge) return;
  const { text, pop } = (e as CustomEvent<{ text: string; pop: boolean }>).detail;
  // An empty badge keeps its last number while it fades out.
  if (text) badge.textContent = text;
  badge.classList.toggle("gone", text === "");
  badge.classList.remove("pop");
  if (!pop) return;
  void badge.offsetWidth;
  badge.classList.add("pop");
});
