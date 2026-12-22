// What each step's Show me changes on the board. "under": the part under the graph, so the files or the pull request. Null: nothing.
export const PLACES: Record<string, Record<string, string | null>> = {
  "first-contribution": {
    fork: "fork", clone: "laptop", cd: null, upstream: "original", branch: "laptop", typo: "laptop under", look: null, stage: "laptop under", commit: "laptop",
    push: "fork", pr: "original under", review: "laptop", "push-again": "original under", fetch: "laptop", rebase: "laptop", rejected: "fork", lease: "original under",
    merged: "laptop", pull: "laptop", "push-main": "fork", cleanup: "laptop",
  },
  conflicts: {
    open: "original under", faster: "laptop", rebase: "laptop under", where: null, choose: "laptop under", add: "laptop under", continue: "laptop", force: "original under",
    again: "laptop", merge: "laptop under", abort: "laptop under", "once-more": "laptop under", write: "laptop under", "add-2": "laptop under", save: "laptop", push: "original under",
  },
};
