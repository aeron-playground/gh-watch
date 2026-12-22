// Measures what a page makes a visitor download, and finds requests to other websites.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { gzipSync } from "node:zlib";
import { filesIn, tags } from "./html.mjs";

const IMPORTS = /\bimport\s*\(\s*(["'`])([^"'`]+)\1|\b(?:import|from)\s*(["'`])([^"'`]+)\3/g;
const CSS_URLS = /url\(\s*(["']?)([^"')]+)\1\s*\)|@import\s+(["'])([^"']+)\3/g;
const LOADED_RELS = ["stylesheet", "preload", "modulepreload", "icon", "manifest"];

const isExternal = (url) => /^(https?:)?\/\//i.test(url);
const importsIn = (js) => [...js.matchAll(IMPORTS)].map((m) => m[2] ?? m[4]);
const loadedLater = (js) => [...js.matchAll(IMPORTS)].flatMap((m) => m[2] ?? []); // import("...")
const loadedWith = (js) => [...js.matchAll(IMPORTS)].flatMap((m) => m[4] ?? []); // import ... from "..."
const urlsIn = (css) => [...css.matchAll(CSS_URLS)].map((m) => m[2] ?? m[4]);
const inlineScripts = (html) =>
  [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join("\n");
const inlineStyles = (html) =>
  [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");

// What a page asks for: its own scripts and styles, and a way to follow the imports of its scripts.
function open(distDir, page) {
  const html = readFileSync(join(distDir, page), "utf8");
  const text = (file) => readFileSync(join(distDir, file), "utf8");

  // The site is served under a base folder, so "/gh-watch/_astro/a.js" is "_astro/a.js" in dist.
  const toFile = (url, from) => {
    const path = url.replace(/[?#].*$/, "");
    const file = path.startsWith("/") ? path.split("/").slice(2).join("/") : posix.join(dirname(from), path);
    return existsSync(join(distDir, file)) ? file : null;
  };

  const css = new Set();
  const scripts = importsIn(inlineScripts(html)).map((url) => toFile(url, page));
  for (const { name, attrs } of tags(html)) {
    if (name === "script" && attrs.src) scripts.push(toFile(attrs.src, page));
    if (name === "link" && attrs.rel === "modulepreload") scripts.push(toFile(attrs.href, page));
    if (name === "link" && attrs.rel === "stylesheet") css.add(toFile(attrs.href, page));
  }
  css.delete(null);

  const next = (file, which) => which(text(file)).map((url) => toFile(url, file)).filter(Boolean);
  function reach(from, which) { // every file you get to by these imports
    const seen = new Set(), queue = from.filter(Boolean);
    while (queue.length) {
      const file = queue.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      queue.push(...next(file, which));
    }
    return [...seen];
  }
  const size = (files) => files.reduce((sum, file) => sum + gzipSync(readFileSync(join(distDir, file))).length, 0);
  return { scripts, css: [...css], next, reach, size };
}

// Every script a page can load.
export function scriptsOf(distDir, page) {
  const { scripts, reach } = open(distDir, page);
  return reach(scripts, importsIn);
}

export function pageWeight(distDir, page) {
  const { css, size } = open(distDir, page);
  return { html: size([page]), css: size(css), js: size(scriptsOf(distDir, page)) };
}

// start: the page's scripts, what they load first, and all that comes with it. total: everything a lesson can load.
export function lessonWeight(distDir, page) {
  const { scripts, css, next, reach, size } = open(distDir, page);
  const first = reach(scripts, loadedWith).flatMap((file) => next(file, loadedLater));
  return { html: size([page]), css: size(css), start: size(reach([...scripts, ...first], loadedWith)), total: size(scriptsOf(distDir, page)) };
}

// What the browser fetches by itself for one tag. A plain <a href> is not in here.
function loadedBy({ name, attrs }) {
  const urls = urlsIn(attrs.style ?? "");
  if (name === "link" && (attrs.rel ?? "").split(/\s+/).some((r) => LOADED_RELS.includes(r))) urls.push(attrs.href);
  if (["script", "img", "iframe", "source", "video", "audio"].includes(name)) urls.push(attrs.src);
  if (attrs.srcset) urls.push(...attrs.srcset.split(",").map((s) => s.trim().split(/\s+/)[0]));
  return urls.filter(Boolean);
}

export function externalRequests(distDir) {
  const found = new Set();
  const add = (file, urls) => urls.filter(isExternal).forEach((url) => found.add(`${file} -> ${url}`));
  for (const file of filesIn(distDir, ".html", ".css", ".js")) {
    const text = readFileSync(join(distDir, file), "utf8");
    if (file.endsWith(".css")) add(file, urlsIn(text));
    else if (file.endsWith(".js")) add(file, importsIn(text));
    else {
      for (const tag of tags(text)) add(file, loadedBy(tag));
      add(file, urlsIn(inlineStyles(text)));
      add(file, importsIn(inlineScripts(text)));
    }
  }
  return [...found];
}
