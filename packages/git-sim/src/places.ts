import { LAPTOP, WORK_DIR, type Repo, type World } from "./world.ts";

export { urlOf } from "./world.ts";

const PART = "[A-Za-z0-9_.-]+";
const ADDRESS = new RegExp(`^(?:https://github\\.com/|git@github\\.com:)(${PART})/(${PART}?)(?:\\.git)?/?$`);

// The owner/name a GitHub address points to, or null when it is not one.
export function slugOf(address: string): string | null {
  const m = ADDRESS.exec(address);
  return m && m[2] ? `${m[1]}/${m[2]}` : null;
}

export const laptopOf = (w: World): Repo | undefined => w.repos[LAPTOP];
// Git commands work only inside the project folder on the laptop.
export const inProject = (w: World): boolean => laptopOf(w) !== undefined && w.cwd === WORK_DIR;
