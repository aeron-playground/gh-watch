import { parity } from "../helpers/parity.mjs";
import { typo } from "../helpers/steps.mjs";

parity("shell: files made, changed, shown and removed", ["pwd", "echo hello > notes.txt", "echo again >> notes.txt", "cat notes.txt", "touch empty.txt", "mkdir web",
  "git status --short", "rm empty.txt", "rm -r web", "cat nope.txt", "cat src", "rm src", "mkdir src", "echo x > src", "echo x > new/x.txt", "touch new/y.txt",
  "mkdir -p web/css", "rm nope.txt", "rm -f nope.txt", "cat notes.txt nope.txt src/server.js", "git status --short"], { noRefusals: true });
parity("shell: cd and a chain that stops", [typo, "cd ..", "pwd", "git status", "cd lumen && git add . && git commit -m 'Fix a typo'", "cd nowhere", "pwd",
  "cd README.md", "cd a b", "git status; git log --oneline -1", "cd; pwd", "cd /home/you/lumen", "ls"], { noRefusals: true });
parity("shell: git work in one line", [`echo "# Lumen" > README.md && git add README.md && git commit -m "Fix the title" && git log --oneline -2`,
  "rm docs/setup.md && git status --short && git restore docs/setup.md", "rm -r src && git status --short; git restore src && git status --short"], { noRefusals: true });
parity("shell: an emptied folder stays until git puts files back", ["rm src/router.js src/server.js", "git status --short", "mkdir docs/more",
  "git restore src", "git status --short", "rm -r docs", "git restore docs"], { noRefusals: true });
