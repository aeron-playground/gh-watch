// Reads pages of the built site for the tests.
import { readFileSync } from "node:fs";

export const dist = (path) => new URL("../dist/" + path, import.meta.url);
export const read = (path) => readFileSync(dist(path), "utf8");

// The words a visitor sees, without tags, scripts or styles.
export const visibleText = (html) => html
  .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, "")
  .replace(/<wbr>/g, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, " ").trim();

export const element = (html, tag) => new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "i").exec(html)?.[0] ?? "";
