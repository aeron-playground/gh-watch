import { test } from "node:test";
import { execFileSync } from "node:child_process";
import * as sim from "./sim.mjs";
import { SEED } from "./seed.mjs";
import { openReal } from "./real.mjs";
import { realAct, realGh } from "./github.mjs";
import { compare, realState, simState } from "./state.mjs";

// A script input: a command line, an action, or a function of the world that returns one.
export const edit = (path, text) => ({ type: "edit", path, text });
export const rm = (path) => ({ type: "edit", path, text: null });
export const sub = (path, from, to) => (w) => {
  const now = w.repos[w.me].work.files[path];
  if (now === undefined || !now.includes(from)) throw new Error(`script error: "${from}" is not in ${path}`);
  return edit(path, now.replace(from, to));
};
// Resolves every conflict in a file by keeping one side, or both.
export const take = (path, side) => (w) => edit(path, sim.pickSide(w.repos[w.me].work.files[path], side));
// The scripts copy git 2.56's words. Another git still gets its state and exit codes checked.
export const textChecked = (version) => /^git version 2\.56(\.|$)/.test(version);
const GIT = execFileSync("git", ["--version"], { encoding: "utf8" }).trim();
const CHECK_TEXT = textChecked(GIT);
if (!CHECK_TEXT) console.warn(`parity: ${GIT} is not git 2.56, so only state and exit codes are compared`);

// Compare state and exit code for this input, but not the text.
export const stateOnly = (input) => ({ stateOnly: input });

function settle(raw, world) {
  let input = raw, quiet = false;
  for (;;) {
    if (typeof input === "function") input = input(world);
    else if (input && input.stateOnly !== undefined) { quiet = true; input = input.stateOnly; }
    else return { input, quiet };
  }
}

function runSim(world, input) {
  if (typeof input !== "string") return sim.act(world, input);
  if (!sim.exec) throw new Error("no exec yet");
  return sim.exec(world, input);
}

const linesOf = (result, kind) => result.lines.filter((l) => l.kind === kind).map((l) => l.spans.map((s) => s.text).join("")).join("\n");
const trimEnd = (s) => s.replace(/\n+$/, "");
// Git's stderr, without the hints the simulator does not print.
const cleanErr = (s) => trimEnd(s.split("\n").filter((l) => l !== "hint:" && !l.startsWith("hint: "))
  .map((l) => l.slice(l.lastIndexOf("\r") + 1)) // a "\r" means the line was overwritten
  .join("\n"));

function sameText(where, name, ours, theirs) {
  if (ours === theirs) return;
  throw new Error(`${where}: ${name} differs\n--- simulator\n${ours}\n--- real git\n${theirs}`);
}

// Git prints the real temp folders. The simulator has made-up ones, and GitHub's addresses.
const paths = (real) => (s) => s.replaceAll(`file://${real.home}/gh/`, "https://github.com/").replaceAll(`${real.home}/gh/`, "https://github.com/")
  .replaceAll(real.dir, "/home/you/lumen").replaceAll(real.home, "/home/you")
  .replace(/^bash: line \d+: /gm, "bash: "); // an interactive bash names no line number
// The simulator's home is /home/you. On the real side it is a temp folder.
const realLine = (real, line) => line.replaceAll("/home/you", real.home);
// Commands only the simulator has: the real side skips them.
const SIM_ONLY = new Set(["clear", "help"]);
// The simulator prints GNU coreutils' words, so another coreutils is compared on state only.
const GNU = (() => { try { return execFileSync("mkdir", ["--version"], { encoding: "utf8" }).includes("GNU coreutils"); } catch { return false; } })();
const COREUTILS = new Set(["cat", "touch", "rm", "mkdir"]);
// The loosest text level of the commands in a line.
function levelOf(line) {
  const p = sim.parseLine(line);
  const level = (words) => (!GNU && COREUTILS.has(words[0]) ? "ours" : sim.TEXT_LEVEL_OF(words));
  const levels = "err" in p ? ["exact"] : p.parts.map((part) => level(part.words));
  return levels.includes("ours") ? "ours" : levels.includes("shape") ? "shape" : "exact";
}

// Runs one input on both sides and compares exit code, state and text.
export function step(world, real, raw, where, opts = {}) {
  const { input, quiet } = settle(raw, world);
  const at = `${where} ${JSON.stringify(input)}`;
  const result = runSim(world, input);
  if (result.err === "sim.crash") throw new Error(`${at}: the simulator crashed`);
  if (result.err && result.err.startsWith("sim.")) return false; // the simulator refused it
  if (typeof input !== "string" && input.type !== "edit") {
    if (result.code === 0) realAct(real, input, world); // an action GitHub refused changes nothing on the real side
    compare(simState(world), realState(real), at);
    return true;
  }
  if (typeof input !== "string") {
    const now = world.repos[world.me].work.files[input.path];
    real.edit(input.path, now === undefined ? null : now);
    compare(simState(world), realState(real), at);
    return true;
  }
  const parsed = sim.parseLine(input);
  if (!("err" in parsed) && parsed.parts.length && parsed.parts.every((p) => SIM_ONLY.has(p.words[0]))) {
    compare(simState(world), realState(real), at);
    return true;
  }
  // A gh line: the real side does the same with plain git, and only the state is compared.
  if (!("err" in parsed) && parsed.parts.some((p) => p.words[0] === "gh")) {
    if (parsed.parts.length > 1) throw new Error(`${at}: script error: put a gh line on its own`);
    if (result.code === 0) realGh(real, input, world);
    compare(simState(world), realState(real), at);
    return true;
  }
  const git = real.run(realLine(real, input), world.clock);
  if (result.code !== git.code) {
    throw new Error(`${at}: exit code differs\n--- simulator ${result.code}\n${linesOf(result, "err")}\n--- real git ${git.code}\n${git.err}`);
  }
  compare(simState(world), realState(real), at);
  const level = levelOf(input);
  if (quiet || opts.text === false || level === "ours" || !CHECK_TEXT) return true;
  const here = paths(real);
  // Shape: GitHub's own "remote:" lines are the simulator's alone, since bare repos never print them.
  const ours = (s) => (level === "shape" ? s.split("\n").filter((l) => !l.startsWith("remote: ")).join("\n") : s);
  sameText(at, "stdout", trimEnd(ours(linesOf(result, "out"))), trimEnd(here(git.out)));
  sameText(at, "stderr", trimEnd(ours(linesOf(result, "err"))), cleanErr(here(git.err)));
  return true;
}

// PARITY_SHOW=1 prints only real git's words at each step, a tool for writing the engine.
function show(name, inputs, scenario) {
  const real = openReal(scenario), world = sim.createWorld(scenario); // the simulator runs alongside, for what gh keeps
  let clock = 1797552000 + 60 * (scenario.seed.length - 1);
  console.log(`\n######## ${name}`);
  try {
    for (const raw of inputs) {
      clock += 60;
      const fake = { me: "x", clock, repos: { x: { work: { files: realState(real).files } } } };
      let input;
      try { input = settle(raw, fake).input; } catch (e) { console.log(`(skipped an input: ${e.message})`); continue; }
      const said = runSim(world, input);
      if (typeof input !== "string" && input.type !== "edit") {
        if (said.code === 0) realAct(real, input, world);
        console.log(`~ ${input.type} by ${input.by}${said.code ? ` [refused: ${said.err}]` : ""}`);
        continue;
      }
      if (typeof input !== "string") { real.edit(input.path, input.text); console.log(`~ edit ${input.path}`); continue; }
      if (/^\s*gh\s/.test(input)) {
        if (said.code === 0) realGh(real, input, world);
        console.log(`$ ${input}   [pretend gh: exit ${said.code}${said.code === 0 ? ", done with plain git" : ""}]`);
        continue;
      }
      const r = real.run(realLine(real, input), clock), here = paths(real);
      r.out = here(r.out); r.err = here(r.err);
      const op = realState(real).op;
      console.log(`$ ${input}   [exit ${r.code}]${op ? ` [in the middle of: ${op}]` : ""}`);
      if (r.out) console.log(r.out.replace(/\n$/, "").split("\n").map((l) => "  out| " + l).join("\n"));
      if (r.err) console.log(r.err.replace(/\n$/, "").split("\n").map((l) => "  err| " + l.replaceAll("\r", "<CR>")).join("\n"));
    }
  } finally { real.close(); }
}

// One test: the same inputs in the simulator and in a real repository, compared after every input.
export function parity(name, inputs, opts = {}) {
  if (process.env.PARITY_SHOW) { if (name.includes(process.env.PARITY_SHOW) || process.env.PARITY_SHOW === "1") show(name, inputs, opts.scenario ?? SEED); return; }
  test(name, () => {
    const scenario = opts.scenario ?? SEED;
    const world = sim.createWorld(scenario);
    const real = openReal(scenario);
    try {
      compare(simState(world), realState(real), `${name}: start`);
      inputs.forEach((raw, i) => {
        const where = `${name}: step ${i + 1}`;
        if (!step(world, real, raw, where, opts) && opts.noRefusals) throw new Error(`${where}: the simulator refused ${JSON.stringify(raw)}`);
      });
    } finally { real.close(); }
  });
}

// Simulator only: runs the inputs and returns the world.
export function world(inputs, scenario = SEED) {
  const w = sim.createWorld(scenario);
  for (const raw of inputs) runSim(w, settle(raw, w).input);
  return w;
}
