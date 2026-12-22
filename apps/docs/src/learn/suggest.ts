// What the terminal offers while the learner types.

// The grey text: the step's command first, else the newest line from the history that fits.
export function suggest(text: string, command: string | undefined, history: string[]): string {
  const fits = (line: string) => line !== text && line.startsWith(text);
  if (!text) return "";
  return command && fits(command) ? command : (history.findLast(fits) ?? "");
}

// What Tab does with the names that fit the last word: list is what to show when it cannot go on.
export function tab(text: string, { start, options }: { start: number; options: string[] }): { text: string; list: string[] } {
  if (!options.length) return { text, list: [] };
  const before = text.slice(0, start);
  let shared = options[0];
  for (const o of options) while (!o.startsWith(shared)) shared = shared.slice(0, -1);
  if (options.length === 1) return { text: before + shared + (shared.endsWith("/") ? "" : " "), list: [] };
  return shared.length > text.length - start ? { text: before + shared, list: [] } : { text, list: options };
}
