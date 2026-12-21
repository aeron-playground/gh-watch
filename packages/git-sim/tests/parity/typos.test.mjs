import { parity } from "../helpers/parity.mjs";

parity("a mistyped command gets git's nearest command", ["git stauts", "git comit -m x", "git swtich main", "git lgo", "git brnach", "git chekout main",
  "git rebse main", "git mrege fix", "git sttus", "git cherrypick fix", "git resotre .", "git frobnicate"]);
