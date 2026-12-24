// Shows one picture and one part of it at a time. Without this script the page shows all of them.
const main = document.querySelector<HTMLElement>(".guide")!, frame = main.querySelector<HTMLElement>(".show")!;
const pics = [...main.querySelectorAll<HTMLElement>(".pic")], stops = [...main.querySelectorAll<HTMLElement>(".tell")];
const one = <T extends HTMLElement>(sel: string) => main.querySelector<T>(sel)!;
const next = one<HTMLAnchorElement>(".next"), back = one<HTMLAnchorElement>(".back"), count = one(".count"), said = one(".said");
const other = { href: next.dataset.href!, text: next.dataset.text! }; // after the last part comes the other page
const picOf = (stop: HTMLElement) => stop.closest<HTMLElement>(".pic")!;
const find = (id: string) => stops.findIndex((s) => s.id === id || picOf(s).id === id);
const phone = matchMedia("(max-width: 760px)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
let now = Math.max(0, find(location.hash.slice(1)));

const hide = (el: HTMLElement, away: boolean) => (away ? el.setAttribute("hidden", "until-found") : el.removeAttribute("hidden"));

function draw() {
  const stop = stops[now], pic = picOf(stop), mine = stops.filter((s) => picOf(s) === pic), after = stops[now + 1];
  for (const p of pics) hide(p, p !== pic);
  for (const s of mine) hide(s, s !== stop);
  for (const a of main.querySelectorAll<HTMLAnchorElement>('.side a[href^="#"], .stage a[href^="#"]')) {
    if (a.hash === "#" + pic.id || a.hash === "#" + stop.id) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  }
  count.textContent = `Picture ${pics.indexOf(pic) + 1} of ${pics.length}, part ${mine.indexOf(stop) + 1} of ${mine.length}`;
  back.hidden = now === 0;
  back.href = "#" + (stops[now - 1] ?? stop).id;
  next.href = after ? "#" + after.id : other.href;
  next.querySelector("span")!.textContent = !after ? other.text : picOf(after) === pic ? `Next: ${after.dataset.name}` : `Picture ${pics.indexOf(picOf(after)) + 1}: ${picOf(after).dataset.name}`;
}

function go(i: number) {
  if (i < 0 || i >= stops.length || i === now) return;
  const turned = picOf(stops[i]) !== picOf(stops[now]), words = stops[i].querySelector<HTMLElement>(".words")!;
  now = i;
  draw();
  // The browser's Back button goes from picture to picture, not from part to part.
  history[turned ? "pushState" : "replaceState"](null, "", "#" + stops[now].id);
  said.textContent = (turned ? picOf(stops[now]).querySelector("h2")!.textContent + " " : "") + words.innerText;
  // On a phone the words stand below the picture, so they may be off the screen.
  if (turned ? frame.getBoundingClientRect().top < 0 : phone.matches) (turned ? frame : stops[now]).scrollIntoView({ block: turned ? "start" : "nearest", behavior: calm.matches || turned ? "auto" : "smooth" });
}

main.addEventListener("click", (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(find(a.hash.slice(1)));
});
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (e.key === "ArrowRight") go(now + 1);
  if (e.key === "ArrowLeft") go(now - 1);
});
addEventListener("popstate", () => { now = Math.max(0, find(location.hash.slice(1))); draw(); });

// A search in the page, or Back in some browsers, opens a hidden part. The rest of the page follows it there.
let found: HTMLElement | null = null;
main.addEventListener("beforematch", (e) => {
  const el = e.target as HTMLElement;
  found = el.matches(".tell") ? el : found ?? el.querySelector<HTMLElement>(".tell:not([hidden])"); // a picture keeps the part you left
  setTimeout(() => { if (found) go(stops.indexOf(found)); found = null; });
});

draw();
main.dataset.ready = "";
