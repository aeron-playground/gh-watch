// Every link the pages share, so a moved page or repo changes in one place.
export const REPO_URL = "https://github.com/aeron-playground/gh-watch";
export const INSTALL_COMMAND =
  "omarchy plugin add https://github.com/aeron-playground/omarchy-github-watch --enable";

// The site lives under /gh-watch/, so a bare "/guide/" would be a 404.
export const page = (path: string): string => import.meta.env.BASE_URL.replace(/\/*$/, "/") + path;
