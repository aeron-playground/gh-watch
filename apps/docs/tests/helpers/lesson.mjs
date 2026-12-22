// Checks that hold for every lesson.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@gh-watch/git-sim/later";
import { GIT, parseLine } from "@gh-watch/git-sim/start";
import { at, head, laptop, own, within } from "../../src/learn/lessons/checks.ts";
import { named, next, now, offPath, ownInputs, play, put, restart, stepOf } from "../../src/learn/runner.ts";

export const showMe = (p) => { for (const i of ownInputs(p)) put(p, i); };
export const afterText = (p) => { const s = stepOf(p); return named(typeof s.after === "string" ? s.after : s.after(now(p)), now(p).branch); };
export const nth = (lesson, id) => lesson.steps.findIndex((s) => s.id === id);

// steps: how many. early: a step number where some sentences read differently than at step 1.
export function everyLesson(lesson, { steps, early }) {
  test(`the lesson has ${steps} steps in ${lesson.chapters.length} chapters, in order`, () => {
    assert.equal(lesson.steps.length, steps);
    assert.deepEqual([...new Set(lesson.steps.map((s) => s.chapter))], lesson.chapters.map((_, i) => i));
    assert.deepEqual(lesson.steps.map((s) => s.chapter), lesson.steps.map((s) => s.chapter).sort((a, b) => a - b));
    assert.equal(new Set(lesson.steps.map((s) => s.id)).size, steps);
  });

  test("each goal is false before its command and true after", () => {
    const p = play(lesson);
    lesson.steps.forEach((s, i) => {
      assert.equal(p.step, i);
      assert.equal(offPath(p), null, `${s.id} begins off the path`);
      assert.equal(p.won, null, `${s.id} begins won`);
      const inputs = ownInputs(p);
      inputs.forEach((input, k) => {
        const r = put(p, input), last = k === inputs.length - 1;
        assert.equal(r.code !== 0, last && !!(s.refused || s.stops), `${s.id}: ${r.lines.map((l) => l.spans.map((x) => x.text).join("")).join("\n")}`);
        assert.equal(p.won !== null, last, `${s.id} after input ${k + 1}`);
      });
      assert.equal(next(p), "ok", s.id);
    });
  });

  test("play begins every step the same way as walking there", () => {
    const p = play(lesson);
    for (let i = 0; i < steps; i++) {
      assert.deepEqual(now(play(lesson, i)).v, now(p).v, lesson.steps[i].id);
      showMe(p);
      next(p);
    }
  });

  // A sentence can depend on the state, so it is read in two states.
  const says = ({ say }) => (typeof say === "string" ? [say] : [play(lesson, early), play(lesson, 0)].map((p) => say(now(p))));
  const texts = (s) => [s.title, s.text, s.drag?.say ?? "", ...s.needs.flatMap(says), ...(typeof s.after === "string" ? [s.after] : [String(s.after)])];

  test("every sentence the coach can say is whole, and short", () => {
    for (const s of lesson.steps) {
      for (const t of [s.text, ...s.needs.flatMap(says), ...(typeof s.after === "string" ? [s.after] : [])]) {
        const plain = t.replace(/<code>.*?<\/code>/g, "code").replace(/<[^>]+>/g, "");
        assert.match(plain, /[.?!:]$/, `${s.id}: ${t}`);
        for (const sentence of plain.split(/(?<=[.?!:])\s+/)) assert.ok(sentence.split(" ").length <= 22, `${s.id}: ${sentence}`);
      }
    }
  });

  test("the text only names commands the simulator knows", () => {
    const known = (line) => { const q = parseLine(named(line, "fix-typo")); assert.ok(!("err" in q), line);
      for (const { words } of q.parts) assert.ok(words[0] === "gh" ? ["repo", "pr"].includes(words[1]) : words[0] === "git" ? words[1] === "clone" || words[1] in GIT : words[0] === "cd", line); };
    for (const s of lesson.steps) {
      if (s.command) known(s.command);
      for (const t of texts(s)) for (const [, c] of t.matchAll(/<code>((?:git|gh|cd) [^<]+)<\/code>/g)) known(c);
    }
  });

  test("the words under a command are the command", () => {
    for (const s of lesson.steps) {
      if (!s.command) { assert.equal(s.parts, undefined, s.id); continue; }
      assert.equal(s.parts.map(([w]) => w).join(" "), s.command, s.id);
      for (const [w, means] of s.parts) assert.ok(means.length > 5 && means.length < 90, `${s.id}: ${w}`);
    }
  });
}

// After a rebase, the card must point at the old copy that is really on the board.
export function oldCopies(lesson, id) {
  test("the card says where the old copies are", () => {
    const p = play(lesson, nth(lesson, id));
    showMe(p);
    const n = now(p), label = `origin/${n.branch}`, old = at(laptop(n), label);
    assert.doesNotMatch(afterText(p), /faded/, "they only fade when no branch has them");
    assert.ok(afterText(p).includes(`<code>${label}</code>`), afterText(p));
    assert.deepEqual([within(n, old, head(n)), own(n).includes(old), laptop(n).commits.find((c) => c.id === old).mine], [false, false, true]);
    put(p, "git push --force-with-lease");
    assert.doesNotMatch(afterText(p), /is the old copy|are the old copies|still has/, "a learner who runs ahead has replaced them");
  });
}

// A usual wrong turn at a step, and what the coach must talk about. won: the step was done before the wrong turn.
export function wrongTurn(lesson, [id, lines, says, won]) {
  test(`wrong turn at ${id}: ${lines.map((l) => (typeof l === "string" ? l : "an edit")).at(-1)}`, () => {
    const p = play(lesson, nth(lesson, id)), { refused } = stepOf(p);
    for (const l of lines) put(p, typeof l === "function" ? l(now(p)) : typeof l === "string" ? named(l, now(p).branch) : l);
    if (!refused && !won) assert.equal(p.won, null, "a wrong turn must not win");
    assert.match(offPath(p) ?? "", says);
    restart(p);
    showMe(p);
    assert.notEqual(p.won, null, "Restart and Show me win the step");
    assert.equal(next(p), "ok");
  });
}

const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const [FROM, TO] = (process.env.SEEDS ?? "1-12").split("-").map(Number); // SEEDS=1-300 for a long local run

// lines: what a lost, curious or careless learner might send at any time. readmes: texts they might write.
export function neverStuck(lesson, lines, readmes) {
  const last = lesson.steps.length - 1, went = { ok: 0, "put-back": 0, replayed: 0 };
  for (let seed = FROM; seed <= TO; seed++) {
    test(`random input never gets anyone stuck, seed ${seed}`, () => {
      const roll = dice(seed), some = (list) => list[Math.floor(roll() * list.length)], p = play(lesson);
      const mess = () => { for (let i = 0; i < 15; i++) put(p, roll() < 0.12 ? { type: "edit", path: "README.md", text: some(readmes) } : named(some(lines), now(p).branch)); };
      for (let i = 0; i <= last; i++) {
        assert.equal(p.step, i);
        mess();
        restart(p);
        assert.equal(offPath(p), null, `${stepOf(p).id}: off the path right after Restart`);
        if (p.won === null) showMe(p);
        assert.notEqual(p.won, null, `${stepOf(p).id}: Restart and Show me did not win`);
        if (roll() < 0.5) mess();
        if (i === last) break; // no step after the last one
        went[next(p)]++;
        assert.equal(offPath(p), null, `${stepOf(p).id}: begins off the path`);
      }
    });
  }
  test("the random input above went on by itself, and was put back too", () => assert.ok(went.ok > 0 && went["put-back"] > 0, JSON.stringify(went)));
}
