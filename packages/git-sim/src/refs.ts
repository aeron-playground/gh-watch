import type { Repo } from "./world.ts";

export function headBranch(repo: Repo): string | null {
  return repo.head.startsWith("refs/heads/") ? repo.head.slice(11) : null;
}

export function headId(repo: Repo): string {
  return repo.head.startsWith("refs/") ? repo.refs[repo.head] : repo.head;
}
