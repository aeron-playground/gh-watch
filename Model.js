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

var MAX_TITLE = 200
var MAX_LOGIN = 39
var ETAG_RE = /^(W\/)?"[^"\r\n]{1,200}"$/
var API_REPO_RE = /^https:\/\/api\.github\.com\/repos\/([^\/]+)\/([^\/]+)$/

// Cuts control chars and newlines so one item always stays one line.
function sanitizeText(value, maxLen) {
  if (value === null || value === undefined) return ""
  var s = String(value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim()
  if (s.length > maxLen) s = s.slice(0, maxLen - 1) + "\u2026"
  return s
}

function validEtag(s) {
  return ETAG_RE.test(String(s || ""))
}

// Parses `gh api -i` or `curl -i` output; gh mixes LF and CRLF line ends.
function parseHttpResponse(raw, maxBytes) {
  var text = String(raw || "")
  if (text.trim() === "") return { ok: false, error: "no-response" }
  if (text.length > maxBytes) return { ok: false, error: "too-large" }

  while (true) {
    var status = /^HTTP\/[0-9.]+ (\d{3})/.exec(text)
    if (!status) return { ok: false, error: "bad-format" }
    var split = /\r?\n\r?\n/.exec(text)
    var head = split ? text.slice(0, split.index) : text
    var rest = split ? text.slice(split.index + split[0].length) : ""
    var code = parseInt(status[1], 10)
    if (code >= 100 && code < 200 && /^HTTP\//.test(rest)) { text = rest; continue }

    var headers = {}
    var lines = head.split(/\r?\n/)
    for (var i = 1; i < lines.length; i++) {
      var colon = lines[i].indexOf(":")
      if (colon > 0) headers[lines[i].slice(0, colon).trim().toLowerCase()] = lines[i].slice(colon + 1).trim()
    }
    var body = null
    if (rest.trim() !== "") {
      try { body = JSON.parse(rest) } catch (e) { body = null }
    }
    return { ok: true, status: code, headers: headers, body: body, bodyText: rest }
  }
}

function pollIntervalMs(headers, prevMs) {
  var raw = headers ? headers["x-poll-interval"] : undefined
  if (raw !== undefined && /^\d+$/.test(String(raw)) && parseInt(raw, 10) > 0) return parseInt(raw, 10) * 1000
  return prevMs > 0 ? prevMs : 60000
}

function isRateLimited(status, headers, bodyText) {
  var h = headers || {}
  if (status === 429) return true
  if (status !== 403) return false
  return h["retry-after"] !== undefined || h["x-ratelimit-remaining"] === "0" || /rate limit/i.test(String(bodyText || ""))
}

function nextPause(status, headers, bodyText, prevBackoffMs, nowMs) {
  if (!isRateLimited(status, headers, bodyText)) return null
  var h = headers || {}
  var retry = parseInt(h["retry-after"], 10)
  if (!isNaN(retry) && retry >= 0) return { pausedUntilMs: nowMs + retry * 1000, backoffMs: prevBackoffMs || 0 }
  var reset = parseInt(h["x-ratelimit-reset"], 10)
  if (h["x-ratelimit-remaining"] === "0" && !isNaN(reset)) return { pausedUntilMs: reset * 1000, backoffMs: prevBackoffMs || 0 }
  var backoff = prevBackoffMs > 0 ? Math.min(prevBackoffMs * 2, 1800000) : 60000
  return { pausedUntilMs: nowMs + backoff, backoffMs: backoff }
}

function rateBucket(b) {
  if (!b || typeof b !== "object") return null
  var limit = Number(b.limit), remaining = Number(b.remaining), used = Number(b.used), reset = Number(b.reset)
  if ([limit, remaining, used, reset].some(isNaN)) return null
  return { limit: limit, remaining: remaining, used: used, resetMs: reset * 1000 }
}

function parseRateLimit(body) {
  var res = body && body.resources
  var core = rateBucket(res && res.core)
  var search = rateBucket(res && res.search)
  if (!core || !search) return null
  return { core: core, search: search }
}

function parseTime(s) {
  var ms = Date.parse(String(s || ""))
  return isNaN(ms) ? null : ms
}

// Search items -> small bounded records; links are rebuilt, never copied from the response.
function normalizeItems(body, max) {
  var out = []
  var items = body && body.items
  if (!items || typeof items.length !== "number") return out
  for (var i = 0; i < items.length && out.length < max; i++) {
    var it = items[i] || {}
    var repo = API_REPO_RE.exec(String(it.repository_url || ""))
    if (!repo || !validUser(repo[1]) || !validRepo(repo[2])) continue
    var number = Number(it.number)
    var created = parseTime(it.created_at)
    var updated = parseTime(it.updated_at)
    if (!(number > 0) || Math.floor(number) !== number || created === null || updated === null) continue
    var isPr = !!it.pull_request
    var merged = isPr ? parseTime(it.pull_request.merged_at) : null
    var fullName = repo[1] + "/" + repo[2]
    out.push({
      url: "https://github.com/" + fullName + (isPr ? "/pull/" : "/issues/") + number,
      repo: fullName,
      number: number,
      isPr: isPr,
      title: sanitizeText(it.title, MAX_TITLE),
      author: sanitizeText(it.user && it.user.login, MAX_LOGIN) || "ghost",
      createdMs: created,
      updatedMs: updated,
      mergedMs: merged
    })
  }
  return out
}
