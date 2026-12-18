// Every error code the simulator can return. "sim." codes are limits of the simulator, the rest are git's own errors.
export const ERR = {
  "sim.crash": 1,
  "sim.bad-action": 1,
  "sim.bad-path": 1,
  "sim.path-is-folder": 1,
  "sim.file-too-big": 1,
  "sim.too-many-files": 1,
  "sim.no-such-file": 1,
  "sim.unknown-command": 1,
  "sim.not-yet": 1,
  "sim.unknown-flag": 1,
  "sim.unclosed-quote": 1,
  "sim.curly-quotes": 1,
  "sim.not-supported": 1,
  "sim.too-long": 1,
  "git.unknown-command": 1,
  "git.flag-needs-value": 1,
  "add.no-match": 1,
  "restore.no-paths": 1,
  "restore.no-match": 1,
  "restore.unmerged": 1,
} as const;

export type ErrCode = keyof typeof ERR;
