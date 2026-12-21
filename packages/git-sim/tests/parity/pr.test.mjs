import { parity } from "../helpers/parity.mjs";
import { CLONED } from "../helpers/seed.mjs";
import { c, typo } from "../helpers/steps.mjs";

parity("pr: checkout of your own PR and of one from the fork", ["git switch -c fix", typo, c("Fix a typo"), "git push -u origin fix", "gh pr create --fill",
  "git switch main", "gh pr checkout 1", "git status", "git switch main", "git branch -D fix", "gh pr checkout 1", "git status", "git branch -vv"], { scenario: CLONED, noRefusals: true });
