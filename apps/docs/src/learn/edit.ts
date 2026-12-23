// A small window to write any text into a file.
import type { Result } from "@gh-watch/git-sim/start";
import { build } from "./dom.ts";

export interface Edit { open(path: string, text: string): void }
// save: changes the file. saved: the window closed, and the file has the new text.
interface Page { save(path: string, text: string): Result; saved(): void }

export function createEdit(root: HTMLElement, page: Page): Edit {
  const box = build(`<dialog class="ask edit" aria-labelledby="edit"><form method="dialog"><h2 id="edit"></h2><p class="old">You wrote this before and did not save it. <button type="button">Show the file instead</button></p><p class="gone">The file changed since then, so your old words are gone.</p>` +
    `<textarea aria-labelledby="edit" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea><p class="no" role="alert"></p><div><button value="save">Save</button><button value="">Cancel</button></div></form></dialog>`) as HTMLDialogElement;
  const title = box.querySelector("h2")!, area = box.querySelector("textarea")!, old = box.querySelector<HTMLElement>(".old")!, gone = box.querySelector<HTMLElement>(".gone")!, no = box.querySelector<HTMLElement>(".no")!;
  const KEY = `gh-watch:edit:${document.body.dataset.lesson}`; // kept in this tab only, so a reload loses no words
  let drafts = new Map<string, { of: string; text: string }>(); // what was not saved, and for which text of the file
  try { drafts = new Map(JSON.parse(sessionStorage.getItem(KEY) ?? "[]")); } catch { /* the browser keeps nothing */ }
  let path = "", file = "", start = ""; // start: the file's text the way the text field gives it back
  root.append(box);

  function tallness(text: string): number {
    area.value = text;
    return area.scrollHeight;
  }
  // Puts a text in the field, with the cursor at the first conflict.
  function show(text: string): void {
    area.value = text;
    keep();
    const at = Math.max(0, area.value.search(/^<{7} /m)), before = area.value.slice(0, at);
    area.style.height = "0"; // so its scroll height is that of the words alone, with wrapped lines
    const above = tallness(before) - tallness("");
    area.style.height = "";
    area.value = text;
    area.focus();
    area.setSelectionRange(at, at);
    area.scrollTop = above;
  }
  // Remembers the words in the field, or forgets them when they are the file's own.
  function keep(): void {
    if (area.value === start) drafts.delete(path);
    else drafts.set(path, { of: file, text: area.value });
    try { sessionStorage.setItem(KEY, JSON.stringify([...drafts])); } catch { /* the words stay until a reload */ }
  }
  // True when the window can close.
  function save(): boolean {
    const text = area.value && !area.value.endsWith("\n") ? `${area.value}\n` : area.value;
    const r = area.value === start || text === file ? null : page.save(path, text);
    no.textContent = r?.code ? r.lines.map((l) => l.spans.map((s) => s.text).join("")).join(" ") : "";
    if (!r?.code) start = area.value;
    keep();
    return !r?.code;
  }

  old.querySelector("button")!.addEventListener("click", () => { old.hidden = true; show(file); });
  area.addEventListener("input", keep);
  area.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); box.querySelector<HTMLButtonElement>('[value="save"]')!.click(); }
  });
  box.querySelector("form")!.addEventListener("submit", (e) => { if ((e.submitter as HTMLButtonElement).value && !save()) e.preventDefault(); });
  box.addEventListener("close", () => {
    if (box.returnValue) page.saved();
    else root.querySelector<HTMLElement>("[data-edit]")?.focus();
  });
  return {
    open(to, text) {
      const draft = drafts.get(to), again = draft?.of === text;
      path = to;
      file = area.value = text;
      start = area.value;
      title.textContent = to;
      no.textContent = box.returnValue = "";
      old.hidden = !again;
      gone.hidden = !draft || again;
      box.showModal();
      show(again ? draft!.text : text);
    },
  };
}
