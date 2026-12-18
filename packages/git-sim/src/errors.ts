// Every error code the simulator can return, with the exit code it comes with.
// "sim." codes are limits of the simulator. The rest are git's own errors.
export const ERR = {
  "sim.crash": 70,
  "sim.bad-action": 2,
  "sim.bad-path": 2,
  "sim.path-is-folder": 2,
  "sim.file-too-big": 2,
  "sim.too-many-files": 2,
  "sim.no-such-file": 2,
  "sim.unknown-command": 2,
  "sim.not-yet": 2,
  "sim.unknown-flag": 2,
  "sim.unclosed-quote": 2,
  "sim.curly-quotes": 2,
  "sim.not-supported": 2,
  "sim.too-long": 2,
  "sim.no-editor": 2,
  "git.unknown-command": 1,
  "git.flag-needs-value": 129,
  "add.no-match": 128,
  "restore.no-paths": 128,
  "restore.no-match": 1,
  "restore.unmerged": 1,
  "commit.nothing": 1,
  "commit.amend-empty": 1,
  "commit.empty-message": 1,
  "commit.unmerged": 128,
} as const;

export type ErrCode = keyof typeof ERR;
