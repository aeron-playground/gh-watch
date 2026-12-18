// Every error code the simulator can return. "sim." codes are limits of the simulator, the rest are git's own errors.
export const ERR = {
  "sim.crash": 1,
  "sim.bad-action": 1,
  "sim.bad-path": 1,
  "sim.path-is-folder": 1,
  "sim.file-too-big": 1,
  "sim.too-many-files": 1,
  "sim.no-such-file": 1,
} as const;

export type ErrCode = keyof typeof ERR;
