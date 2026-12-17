// The real program: connects the terminal, the network and gh to main().
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { systemTransport } from "@gh-watch/github";
import { main } from "./main.ts";

// Token variables are removed, so gh reports its own stored login instead of echoing them back.
function runGh(args: string[]): Promise<{ code: number; stdout: string }> {
  const env = Object.assign({}, process.env);
  delete env.GH_TOKEN;
  delete env.GITHUB_TOKEN;
  return new Promise((resolve) => {
    execFile("gh", args, { env, timeout: 10000, windowsHide: true, encoding: "utf8", maxBuffer: 65536 }, (err, stdout) => {
      resolve(err ? { code: typeof err.code === "number" ? err.code : 127, stdout: "" } : { code: 0, stdout });
    });
  });
}

main({
  argv: process.argv.slice(2),
  env: process.env,
  platform: process.platform,
  home: homedir(),
  isTTY: process.stdout.isTTY === true,
  stdout: (text) => { process.stdout.write(text); },
  stderr: (text) => { process.stderr.write(text); },
  transport: systemTransport(),
  runGh
}).then(
  (code) => { process.exitCode = code; },
  (e) => { process.stderr.write("gh-watch: " + (e instanceof Error ? e.message : "unexpected error") + "\n"); process.exitCode = 1; }
);
