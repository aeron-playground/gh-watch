// Serves ./dist under /gh-watch/, like GitHub Pages does. Usage: node serve.mjs [port]
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
const port = Number(process.argv[2] ?? 4391);

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = path.startsWith("/gh-watch/") ? join(DIST, normalize(path.slice("/gh-watch".length))) : "";
  if (file.endsWith("/")) file += "index.html";
  const found = file && statSync(file, { throwIfNoEntry: false })?.isFile();
  res.writeHead(found ? 200 : 404, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  if (found) createReadStream(file).pipe(res);
  else res.end("not found");
}).listen(port, "127.0.0.1", () => console.log(`serving on http://127.0.0.1:${port}/gh-watch/`));
