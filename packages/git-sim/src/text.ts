// Small text helpers that several commands share.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");

// Git's default date text, always in UTC here: "Fri Dec 18 00:02:00 2026 +0000".
export function dateText(time: number): string {
  const d = new Date(time * 1000);
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()} +0000`;
}

// What git does to a message given with -m: no spaces at line ends, no empty lines at the ends, no two empty lines in a row.
export function cleanMessage(raw: string): string {
  const out: string[] = [];
  for (const line of raw.split("\n").map((l) => l.replace(/[ \t\r\f\v]+$/, ""))) {
    if (line === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.length ? out.join("\n") + "\n" : "";
}

// What git does to a message that went through the editor: lines that start with # go away too.
export function cleanEdited(raw: string): string {
  return cleanMessage(raw.split("\n").filter((l) => !l.startsWith("#")).join("\n"));
}

// The subject: the first paragraph of the message on one line.
export function subjectOf(message: string): string {
  const lines = message.split("\n");
  let i = 0;
  while (i < lines.length && lines[i].trim() === "") i++;
  const first: string[] = [];
  for (; i < lines.length && lines[i].trim() !== ""; i++) first.push(lines[i].replace(/\s+$/, ""));
  return first.join(" ");
}

export const firstLine = (message: string) => message.split("\n")[0];
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
