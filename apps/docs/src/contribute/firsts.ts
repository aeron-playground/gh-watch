// The first change of each of the 61 people who were new in Git 2.98, by what it repaired. Sorted by hand on December 24, 2026.
import type { Link } from "./picture.ts";

const commits = (lines: string): Link[] => lines.trim().split("\n").map((l) => {
  const [, id, title] = /^\s*(\w+) (.*)$/.exec(l)!;
  return [title, "https://github.com/git/git/commit/" + id];
});

export const FIRSTS = {
  bug: commits(`
    d8e458582219 refs/files: avoid packed-refs lock for root ref deletion
    700f7b74de75 commit-reach: parse commits in the given repository
    191740edaa4a upload-pack: swap wanted-ref/shallow-info responses
    9a13b3742b93 diff --no-index: fix -R with file/directory conflicts
    79ac6eff39af compat/winansi: fix die_lasterr() argument formatting
    38bdda17dd33 pull: avoid segfault when commit lookup fails
    4811dabed745 filter-branch: fix commit map init from state branch
    ff099c5dc980 blame: harden ignore-revs parser and tag peeling
    440b7035bbe0 cache-tree: do not die when the index is locked
    cc7510f3dbec bundle: do not free uninitialized memory on bad arguments
    b894a45c9d0c connected: negate alternate refs in deepening fetches too
    6b6d1d56eb21 read-cache: verify skipHash index by stat data
    6d714fe3a9f5 midx-write: skip writes with no object entries
    c967b353c0de graph: do not indent visual roots with columns to their right
    96909c142cfa submodule: use the submodule repository to abbreviate commits
    1cf98cb4d9e1 fsmonitor: check the untracked cache after a trivial response
    b20f82b0fbcf ref-filter: fix double free when an object is missing
    4011cc62422b for-each-ref: avoid segfault on --no-format
    70da19118caa ls-tree: do not quote %(path) with -z
    3c633b810d94 diff-lib: skip leading path check for fsmonitor-valid entries
    7961b8469331 cvsexportcommit: avoid shell in -W git calls
    2821a240d72d sequencer: clear saved HEAD OID when picking onto an unborn branch
    8edc0bdab7b9 remote-curl: honor --no-thin when pushing
    ad71f84572aa read-cache: do not trust a size change when conversion is active
    80221fed8014 reftable/writer: fsync table after writing its footer
    6664e53c7e0f tree-walk: preserve large entry path lengths
  `),
  test: commits(`
    6faaf59b8b97 t0450: use test_path_is_file and test_path_is_missing
    a552c0bd1bc4 t2403: modernize test for directory existence
    071f2e36bcba t5301: use test_path_is_file instead of test -f
    08defa7b62ac t0410: use rev-parse to get the subtree OID
    b2608c407680 t2104: avoid suppressing git's exit code
    0c133ce65494 t2030: modernize test path checks
    99ecb6ca8b32 oss-fuzz: set a gitdir in the commit-graph fuzzer
    2c78e78878bd t7104: use test_path_is_file instead of test -f
    708892cc3413 t5300: modernize test path checks in t5300
    0110f33aa8b0 t1402: test --no-allow-onelevel option precedence
    7d78739eeeaf t1017: add missing quotes
  `),
  manual: commits(`
    b2ab8fccc354 name-rev: update hash descriptions
    c5f8f607191c doc: remote: say that it only affects the local repository
    e638de60bca1 doc: remove unnecessary commas in git-add and git-rm documentation
    88e452fdd836 doc: gpg: say which date SSH key lifetimes are checked against
    6fdfaa5a204b doc: remote-helpers: option pushcert if-asked
    8ed0e812371e doc: describe promisor remote fetch order
    80d5592eee5f doc: update README file name in my first contribution
    1cba0fc1267f doc: fix typo in git-clone --no-tags description
    f51f68ee4566 ls-files: clarify what --error-unmatch matches
  `),
  prints: commits(`
    60e16b0387ae delta-islands: use Q_() for island count
    980e4de64134 fsck: use Q_() for the verbose connectivity message
    91ef176b8fb9 branch: strip refs/heads/ from the --set-upstream-to hint
    8f3d6ad89f41 checkout: use Q_() for messages with counts
    d1536ac3e22a builtin/reflog: say "would prune" for named refs with --dry-run
    652e0c0dba3a archive-zip: refactor 'path too long' error message to use Q_()
  `),
  tidy: commits(`
    528bb4f0195d config: add git_config_append_parameter()
    5e54624a8edf var: represent multi-valued variables with a string_list
    b36143daa163 prune-packed: remove USE_THE_REPOSITORY_VARIABLE
    3a48991ffb41 refs: drop unused \`peel_iterated_oid()\` declaration
  `),
  fresh: commits(`
    60a86bfc98d6 replay: allow callers to sign commits
    c1cdd3151e98 fast-import: allow 'from' to reference new commits and tags by oid
    de8036be8984 var: add GIT_HOSTNAME
  `),
  language: commits(`
    58dfe8f910d7 git-gui: update Japanese translation
    d70ff3e4c9bb l10n: pt_BR: translate remaining 'shallow' terms
  `),
};
