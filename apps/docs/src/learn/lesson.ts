// What a lesson is: plain data. The runner walks through it, and the page draws it.
import type { Action, Event, Scenario, View, World } from "@gh-watch/git-sim/start";
import type { Coach } from "./coach.ts";
import type { Disk, More, Store } from "./store.ts";

export type Input = string | Action; // a command line, or something that is not a command, like a file edit
export interface Ran { line: string; code: number; events: Event[] } // line is empty for an action
export interface Now { w: World; v: View; ran: Ran[]; branch: string } // ran: since the step began
export type Check = (n: Now) => boolean;
export interface Need { ok: Check; say: string | ((n: Now) => string) } // say: what the coach says when ok is false

export interface Step {
  id: string;
  chapter: number;
  title: string;
  text: string; // may use <b>, <code> and {branch}, the learner's own branch name
  command?: string;
  parts?: [string, string][]; // the command's words, and what each one means
  edit?: { path: string; from: string; to: string }; // a typo that one click fixes
  fix?: (n: Now) => (Action | string)[]; // what Show me does before the command, if there is one
  drag?: { say: string; what: string; onto: string }; // tokens as in moves.ts
  before?: (n: Now) => Action[]; // what other people do before the step begins
  needs: Need[]; // what must stay true for the step to make sense
  goal: Check;
  after: string | ((n: Now) => string);
  refused?: true; // the step's command is meant to fail
  stops?: true; // the step's command is meant to stop at a conflict
}

// What a page brings with it. Only the playground has more than a lesson.
export interface Course {
  lesson: Lesson;
  open?(disk: Disk, more: () => Promise<More>): Promise<Store>;
  coach?(root: HTMLElement, store: Store): Coach;
  acts?(store: Store, stop: () => void): Record<string, (el: HTMLElement) => void>; // stop: ends what is still being typed
}

export interface Lesson {
  id: string;
  version: number;
  title: string;
  chapters: string[];
  scenario: Scenario;
  setup?: Input[]; // work that is already done when the lesson begins
  steps: Step[];
  then?: { id: string; name: string }; // the lesson after this one
  scene?: string; // a scene of the playground: it has one step, and no goal
}
