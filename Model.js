// Pure logic for the GitHub watch plugin: no QML, no I/O, so it also runs in node and other apps.

var MAX_TARGETS = 20
var USER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
var REPO_RE = /^[A-Za-z0-9._-]{1,100}$/
var COLUMNS = ["opened", "merged", "issues"]

function validUser(name) {
  return USER_RE.test(String(name || ""))
}

function validRepo(name) {
  var s = String(name || "")
  return REPO_RE.test(s) && s !== "." && s !== ".."
}

// "owner/repo" -> {owner, repo} or an error code.
function parseRepoPart(text) {
  var parts = text.split("/")
  if (parts.length !== 2) return { error: "format" }
  if (!validUser(parts[0])) return { error: "user" }
  if (!validRepo(parts[1])) return { error: "repo" }
  return { owner: parts[0], repo: parts[1] }
}

function parseTarget(text) {
  var s = String(text || "").replace(/\s+/g, " ").trim()
  if (s === "") return { ok: false, error: "empty" }

  if (s.charAt(0) === "@") {
    var m = /^@(\S+)(?: in (\S+))?$/.exec(s)
    if (!m) return { ok: false, error: "format" }
    if (!validUser(m[1])) return { ok: false, error: "user" }
    if (m[2] === undefined) {
      return { ok: true, target: { kind: "user", owner: "", repo: "", user: m[1], key: "@" + m[1].toLowerCase() } }
    }
    var inRepo = parseRepoPart(m[2])
    if (inRepo.error) return { ok: false, error: inRepo.error }
    return { ok: true, target: {
      kind: "user-in-repo", owner: inRepo.owner, repo: inRepo.repo, user: m[1],
      key: ("@" + m[1] + " in " + inRepo.owner + "/" + inRepo.repo).toLowerCase()
    } }
  }

  if (s.indexOf(" ") !== -1) return { ok: false, error: s.indexOf("/") !== -1 ? "repo" : "format" }
  var repo = parseRepoPart(s)
  if (repo.error) return { ok: false, error: repo.error }
  return { ok: true, target: {
    kind: "repo", owner: repo.owner, repo: repo.repo, user: "",
    key: (repo.owner + "/" + repo.repo).toLowerCase()
  } }
}

// The text form stored in settings, with the user's casing kept.
function targetText(target) {
  if (target.kind === "user") return "@" + target.user
  if (target.kind === "user-in-repo") return "@" + target.user + " in " + target.owner + "/" + target.repo
  return target.owner + "/" + target.repo
}

function addTarget(list, text) {
  var parsed = parseTarget(text)
  if (!parsed.ok) return parsed
  var current = list || []
  for (var i = 0; i < current.length; i++) {
    var existing = parseTarget(current[i])
    if (existing.ok && existing.target.key === parsed.target.key) return { ok: false, error: "duplicate" }
  }
  if (current.length >= MAX_TARGETS) return { ok: false, error: "limit" }
  return { ok: true, list: current.concat([targetText(parsed.target)]) }
}

function removeTarget(list, key) {
  var out = []
  var current = list || []
  for (var i = 0; i < current.length; i++) {
    var parsed = parseTarget(current[i])
    if (!parsed.ok || parsed.target.key !== key) out.push(current[i])
  }
  return out
}

function checkPath(target) {
  if (target.kind === "user") return "/users/" + target.user + "/events/public?per_page=1"
  return "/repos/" + target.owner + "/" + target.repo + "/events?per_page=1"
}

function searchQuery(target, column, sinceIso) {
  var terms = []
  if (target.kind !== "user") terms.push("repo:" + target.owner + "/" + target.repo)
  if (target.kind !== "repo") terms.push("author:" + target.user)
  terms.push("is:public")
  if (column === "issues") terms.push("is:issue", "created:>=" + sinceIso)
  else if (column === "merged") terms.push("is:pr", "is:merged", "merged:>=" + sinceIso)
  else terms.push("is:pr", "created:>=" + sinceIso)
  return terms.join(" ")
}

function searchPath(target, column, sinceIso) {
  var sort = column === "merged" ? "updated" : "created"
  return "/search/issues?q=" + encodeURIComponent(searchQuery(target, column, sinceIso)) +
    "&sort=" + sort + "&order=desc&per_page=100"
}

function targetUrl(target) {
  if (target.kind === "user") return "https://github.com/" + target.user
  var base = "https://github.com/" + target.owner + "/" + target.repo
  if (target.kind === "user-in-repo") return base + "/pulls?q=" + encodeURIComponent("author:" + target.user.toLowerCase())
  return base
}

function searchHtmlUrl(target, column, sinceIso) {
  return "https://github.com/search?q=" + encodeURIComponent(searchQuery(target, column, sinceIso)) + "&type=issues"
}
