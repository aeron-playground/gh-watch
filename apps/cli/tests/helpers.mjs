import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/main.ts";

// Fails the test if the code under test tries the network when it should not.
export const noNetwork = {
  fetch: async () => { throw new Error("unexpected request"); },
  now: () => 1797500000000,
  sleep: async () => {}
};

export function tempHome(t) {
  const home = mkdtempSync(join(tmpdir(), "gh-watch-cli-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

// Runs the CLI in a temp home and collects what it prints.
export async function cli(t, home, argv, opts = {}) {
  let out = "";
  let err = "";
  const ghCalls = [];
  const code = await main({
    argv,
    env: Object.assign({ XDG_CONFIG_HOME: join(home, "config"), XDG_STATE_HOME: join(home, "state") }, opts.env || {}),
    platform: opts.platform || "linux",
    home,
    isTTY: opts.isTTY || false,
    stdout: (s) => { out += s; },
    stderr: (s) => { err += s; },
    transport: opts.transport || noNetwork,
    runGh: async (args) => { ghCalls.push(args); return opts.gh ? opts.gh(args) : { code: 127, stdout: "" }; }
  });
  return { code, out, err, ghCalls };
}
