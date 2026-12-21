import { parity, rm, take } from "../helpers/parity.mjs";
import { typo, clash } from "../helpers/steps.mjs";

parity("a mistyped command gets git's nearest command", ["git stauts", "git comit -m x", "git swtich main", "git lgo", "git brnach", "git chekout main",
  "git rebse main", "git mrege fix", "git sttus", "git cherrypick fix", "git resotre .", "git frobnicate"], { noRefusals: true });
parity("a commit message without quotes: each extra word is a file name to git", ["git commit -m Fix the typo", typo, "git commit -a -m x nope", "git commit -am x README.md",
  "git commit -m x README.md nope", "git add .", "git commit --amend -m x nope", rm("docs/setup.md"), "git add -A", "git commit -m x nope docs/setup.md", "git commit -m Fix -- nope"], { noRefusals: true });
parity("a commit with file names during a merge", [...clash, "git merge fix", "git commit -m Fix the typo", take("README.md", "theirs"), "git add .", "git commit -m x README.md"], { noRefusals: true });
