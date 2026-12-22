// The arrow keys inside a graph.
// Each graph is one stop for Tab. The arrow keys go from one thing in it to the next.
export function createSteps(root: HTMLElement): { refresh(): void } {
  const things = (graph: Element) => [...graph.querySelectorAll<HTMLElement>("button")];
  function only(graph: Element, el: HTMLElement): void {
    for (const x of things(graph)) if (x !== el && x.tabIndex === 0) x.tabIndex = -1;
    el.tabIndex = 0;
  }
  root.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement, graph = el.closest(".ginner");
    if (graph) only(graph, el);
  });
  root.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement, graph = el.closest(".ginner");
    if (!graph) return;
    const spots = new Map(things(graph).map((x) => [x, x.getBoundingClientRect()]));
    const row = [...spots.keys()].sort((a, b) => spots.get(a)!.left - spots.get(b)!.left || spots.get(a)!.top - spots.get(b)!.top);
    const i = row.indexOf(el), side = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? row.length - 1 : side ? i + side : null;
    if (to === null) return;
    e.preventDefault();
    row[to]?.focus();
  });
  return {
    refresh() {
      for (const graph of root.querySelectorAll(".ginner")) {
        if (graph.querySelector('button[tabindex="0"]')) continue;
        const el = graph.querySelector<HTMLElement>(".tag.head, .tag.det") ?? graph.querySelector<HTMLElement>("button");
        if (el) el.tabIndex = 0;
      }
    },
  };
}
