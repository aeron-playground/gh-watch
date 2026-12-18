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
const urlsIn = (css) => [...css.matchAll(CSS_URLS)].map((m) => m[2] ?? m[4]);
const inlineScripts = (html) =>
  [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join("\n");
const inlineStyles = (html) =>
  [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");

export function pageWeight(distDir, page) {
  const html = readFileSync(join(distDir, page), "utf8");
  const size = (file) => gzipSync(readFileSync(join(distDir, file))).length;

  // The site is served under a base folder, so "/gh-watch/_astro/a.js" is "_astro/a.js" in dist.
  const toFile = (url, from) => {
    const path = url.replace(/[?#].*$/, "");
    const file = path.startsWith("/") ? path.split("/").slice(2).join("/") : posix.join(dirname(from), path);
    return existsSync(join(distDir, file)) ? file : null;
  };

  const css = new Set();
  const js = new Set();
  const queue = importsIn(inlineScripts(html)).map((url) => toFile(url, page));
  for (const { name, attrs } of tags(html)) {
    if (name === "script" && attrs.src) queue.push(toFile(attrs.src, page));
    if (name === "link" && attrs.rel === "modulepreload") queue.push(toFile(attrs.href, page));
    if (name === "link" && attrs.rel === "stylesheet") css.add(toFile(attrs.href, page));
  }
  while (queue.length) {
    const file = queue.pop();
    if (!file || js.has(file)) continue;
    js.add(file);
    for (const url of importsIn(readFileSync(join(distDir, file), "utf8"))) queue.push(toFile(url, file));
  }
  css.delete(null);

  const total = (files) => [...files].reduce((sum, file) => sum + size(file), 0);
  return { html: size(page), css: total(css), js: total(js) };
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
