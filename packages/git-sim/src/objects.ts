import { sha1 } from "./sha1.ts";

export interface Person { name: string; email: string }
export type Who = Person & { time: number };
export type TreeEntry = { mode: "100644" | "40000"; name: string; id: string };
export type Blob = { type: "blob"; text: string };
export type Tree = { type: "tree"; entries: TreeEntry[] };
export type Commit = { type: "commit"; tree: string; parents: string[]; author: Who; committer: Who; message: string };
export type GitObject = Blob | Tree | Commit;
export type Store = Record<string, GitObject>;

const encoder = new TextEncoder();

function join(parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

// Git's id of an object: the hash of "<type> <size>", a zero byte, then the body.
function idOf(type: string, body: Uint8Array): string {
  return sha1(join([encoder.encode(`${type} ${body.length}\0`), body]));
}

const nibble = (c: number) => (c <= 57 ? c - 48 : c - 87); // "0"-"9" and "a"-"f"

function rawId(id: string): Uint8Array {
  const raw = new Uint8Array(20);
  for (let i = 0; i < 20; i++) raw[i] = (nibble(id.charCodeAt(i * 2)) << 4) | nibble(id.charCodeAt(i * 2 + 1));
  return raw;
}

function bytesOrder(a: string, b: string): number {
  const x = encoder.encode(a), y = encoder.encode(b);
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

// Git sorts by UTF-8 bytes, which sort like code points.
export function byteOrder(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i), y = b.charCodeAt(i);
    if (x === y) continue;
    return x < 0xd800 && y < 0xd800 ? x - y : bytesOrder(a, b); // below the surrogates a UTF-16 unit is its code point
  }
  return a.length - b.length;
}

// The id a file's text would get, without storing it.
export function blobId(text: string): string {
  return idOf("blob", encoder.encode(text));
}

const added = new WeakMap<Store, string[]>(); // objects are only ever added, so caches can catch up from this list

// The ids put into this store since it was loaded, oldest first.
export const addedIds = (store: Store): readonly string[] => added.get(store) ?? [];

function keep(store: Store, id: string, obj: Store[string]): void {
  store[id] = obj;
  const list = added.get(store);
  if (list) list.push(id); else added.set(store, [id]);
}

export function putBlob(store: Store, text: string): string {
  const id = idOf("blob", encoder.encode(text));
  if (!Object.hasOwn(store, id)) keep(store, id, { type: "blob", text });
  return id;
}

// The id of a tree with nothing in it.
export const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

const heads = new Map<string, Uint8Array>(); // "100644 name\0" as bytes, since the same names come back in every tree
const headOf = (mode: string, name: string) => {
  const key = `${mode} ${name}\0`;
  let bytes = heads.get(key);
  if (!bytes) heads.set(key, (bytes = encoder.encode(key)));
  return bytes;
};

// Takes path -> blob id, makes a tree for every folder, and returns the top tree's id.
export function putTree(store: Store, files: Record<string, string>): string {
  const entries: TreeEntry[] = [];
  const folders = new Map<string, Record<string, string>>();
  for (const path of Object.keys(files)) {
    const cut = path.indexOf("/");
    if (cut < 0) { entries.push({ mode: "100644", name: path, id: files[path] }); continue; }
    const name = path.slice(0, cut);
    if (!folders.has(name)) folders.set(name, Object.create(null));
    folders.get(name)![path.slice(cut + 1)] = files[path];
  }
  for (const [name, inside] of folders) entries.push({ mode: "40000", name, id: putTree(store, inside) });
  // Git sorts a folder as if its name ended with a slash.
  const key = (e: TreeEntry) => (e.mode === "40000" ? e.name + "/" : e.name);
  entries.sort((a, b) => byteOrder(key(a), key(b)));
  const id = idOf("tree", join(entries.flatMap((e) => [headOf(e.mode, e.name), rawId(e.id)])));
  if (!Object.hasOwn(store, id)) keep(store, id, { type: "tree", entries });
  return id;
}

const stamp = (w: Who) => `${w.name} <${w.email}> ${w.time} +0000`;

export function putCommit(store: Store, c: Omit<Commit, "type">): string {
  const body = `tree ${c.tree}\n` + c.parents.map((p) => `parent ${p}\n`).join("") +
    `author ${stamp(c.author)}\ncommitter ${stamp(c.committer)}\n\n${c.message}`;
  const id = idOf("commit", encoder.encode(body));
  if (!Object.hasOwn(store, id)) {
    keep(store, id, { type: "commit", tree: c.tree, parents: [...c.parents], author: { ...c.author }, committer: { ...c.committer }, message: c.message });
  }
  return id;
}

const flat = new WeakMap<Store, Map<string, Readonly<Record<string, string>>>>();

// path -> blob id for a whole tree. The result is frozen: a tree never changes, so it is cached.
export function flatten(store: Store, tree: string): Readonly<Record<string, string>> {
  let cache = flat.get(store);
  if (!cache) flat.set(store, (cache = new Map()));
  const hit = cache.get(tree);
  if (hit) return hit;
  const node = Object.hasOwn(store, tree) ? store[tree] : undefined;
  if (!node || node.type !== "tree") throw new Error(`not a tree: ${tree}`);
  const out: Record<string, string> = Object.create(null);
  for (const e of node.entries) {
    if (e.mode === "100644") { out[e.name] = e.id; continue; }
    const inside = flatten(store, e.id);
    for (const path of Object.keys(inside)) out[`${e.name}/${path}`] = inside[path];
  }
  cache.set(tree, Object.freeze(out));
  return out;
}

export function commitAt(store: Store, id: string): Commit {
  const node = Object.hasOwn(store, id) ? store[id] : undefined;
  if (!node || node.type !== "commit") throw new Error(`not a commit: ${id}`);
  return node;
}

export function filesAt(store: Store, commit: string): Readonly<Record<string, string>> {
  return flatten(store, commitAt(store, commit).tree);
}

export function blobText(store: Store, id: string): string {
  const node = Object.hasOwn(store, id) ? store[id] : undefined;
  if (!node || node.type !== "blob") throw new Error(`not a blob: ${id}`);
  return node.text;
}
