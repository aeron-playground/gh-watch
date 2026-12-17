// Where the CLI keeps its watch list and its saved numbers.
import { isAbsolute, join, win32 } from "node:path";

export type Env = Record<string, string | undefined>;

interface Place {
  xdg: string;
  xdgFallback: string[];
  winVar: string;
  winFallback: string;
  file: string;
}

const CONFIG: Place = { xdg: "XDG_CONFIG_HOME", xdgFallback: [".config"], winVar: "APPDATA", winFallback: "Roaming", file: "config.json" };
const STATE: Place = { xdg: "XDG_STATE_HOME", xdgFallback: [".local", "state"], winVar: "LOCALAPPDATA", winFallback: "Local", file: "state.json" };

function pathFor(place: Place, env: Env, platform: string, home: string): string {
  if (platform === "win32") {
    return win32.join(env[place.winVar] || win32.join(home, "AppData", place.winFallback), "gh-watch", place.file);
  }
  // The XDG spec says a relative path in these variables must be ignored.
  const base = env[place.xdg];
  return join(base && isAbsolute(base) ? base : join(home, ...place.xdgFallback), "gh-watch", place.file);
}

export function configPath(env: Env, platform: string, home: string): string {
  return pathFor(CONFIG, env, platform, home);
}

export function statePath(env: Env, platform: string, home: string): string {
  return pathFor(STATE, env, platform, home);
}
