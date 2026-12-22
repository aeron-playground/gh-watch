// The only script in the page. It loads the lesson and the app when the browser is idle.
const LESSONS = { "first-contribution": () => import("./lessons/first-contribution.ts").then((m) => m.FIRST) };

const root = document.getElementById("learn")!;
async function load(): Promise<void> {
  const [app, lesson] = await Promise.all([import("./app.ts"), LESSONS[root.dataset.lesson as keyof typeof LESSONS]()]);
  await app.start(root, lesson);
}
if ("requestIdleCallback" in window) requestIdleCallback(() => void load(), { timeout: 1500 });
else setTimeout(() => void load(), 200);
