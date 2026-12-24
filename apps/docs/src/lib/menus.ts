// The guide and the git book share one site, but each shows only its own menu.
import { defineRouteMiddleware, type StarlightRouteData } from "@astrojs/starlight/route-data";

type Entry = StarlightRouteData["sidebar"][number];
const links = (entries: Entry[]): string[] => entries.flatMap((e) => (e.type === "link" ? [e.href] : links(e.entries)));

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const route = (locals as unknown as { starlightRoute: StarlightRouteData }).starlightRoute;
  const [guide, book, also] = route.sidebar, mine = url.pathname.includes("/learn/git/") ? book : guide;
  if (mine?.type !== "group" || also?.type !== "group") throw new Error("the side menu needs the guide, the book, and the other links");
  const pages = links(mine.entries);
  route.sidebar = [...mine.entries, { ...also, entries: also.entries.filter((e) => e.type === "link" && !pages.includes(e.href)) }];
  for (const way of ["prev", "next"] as const) if (!pages.includes(route.pagination[way]?.href ?? "")) route.pagination[way] = undefined;
});
