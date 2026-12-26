#!/usr/bin/env python3
"""SD-QG code checks for a pull request.

This is the CODE half of the SD-QG review SOP: the rules a script can check
exactly, every time. It never reads PR text to lower anything (A2), uses only
read-only git commands (A6), and takes every SHA from git or the PR event (A6).

What it does, in order:
  1. Reads the pinned diff from git (base...head).
  2. Picks the tier (light, standard or full) with sop/tier-router.yaml (T1, T2).
  3. Runs every code check and prints one line per rule ID: PASS, FAIL, BLOCKED,
     REVIEW (handed to the AI reviewer), N/A or INFO, with the evidence.
  4. Escalates to full on any security hit or dependency change (T5).
  5. Writes a summary for the AI reviewer: the tier, the modules to load, every
     JUDGMENT and MIXED rule that applies, and the T3 N/A rows (sdqg-summary.md,
     sdqg-result.json).
  6. Exits 1 if any check is FAIL or BLOCKED, so the PR check goes red.

Run it locally:
  python3 tools/sdqg/sdqg_check.py --base origin/main --head HEAD --prior none

In GitHub Actions it reads the pull_request event (--event) and the results of
the earlier workflow steps (--results-dir).
"""
from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
ROUTER_FILE = HERE / "sop" / "tier-router.yaml"
MANIFEST_FILE = HERE / "sop" / "manifest.yaml"
RULES_FILE = HERE / "rules.json"

FAIL, BLOCKED, REVIEW, PASS, NA, INFO = "FAIL", "BLOCKED", "REVIEW", "PASS", "N/A", "INFO"
ORDER = {FAIL: 0, BLOCKED: 1, REVIEW: 2, PASS: 3, NA: 4, INFO: 5}
MAX_EVIDENCE = 25  # lines of evidence printed per check; the rest are counted


class RouterError(Exception):
    """A router input could not be computed. T6: use full."""


# ---------------------------------------------------------------------------
# git (read-only commands only: diff, rev-parse, merge-base, show, grep, archive, apply --check)
# ---------------------------------------------------------------------------
def git(repo: Path, *args: str, binary: bool = False, check: bool = True):
    proc = subprocess.run(["git", "-c", "core.quotePath=false", *args], cwd=repo,
                          capture_output=True)
    if check and proc.returncode != 0:
        raise RouterError(f"git {args[0]} failed: {proc.stderr.decode(errors='replace').strip()[:200]}")
    return proc.stdout if binary else proc.stdout.decode("utf-8", errors="replace")


def git_show(repo: Path, rev: str, path: str) -> str | None:
    proc = subprocess.run(["git", "show", f"{rev}:{path}"], cwd=repo, capture_output=True)
    return proc.stdout.decode("utf-8", errors="replace") if proc.returncode == 0 else None


# ---------------------------------------------------------------------------
# The diff
# ---------------------------------------------------------------------------
@dataclass
class Change:
    path: str                      # new path (old path for a deletion)
    status: str                    # A, M, D, R, C, T
    old_path: str | None = None    # set for renames and copies
    added: int = 0
    removed: int = 0
    binary: bool = False
    added_lines: list = field(default_factory=list)    # [(line_no, text)]
    removed_lines: list = field(default_factory=list)  # [text]
    # The path as git wrote it, decoded with surrogateescape so a name that is not
    # valid UTF-8 round-trips to the same bytes in the --literal-pathspecs call.
    # `path` and `old_path` are the display form (bad bytes shown as U+FFFD).
    spec: str | None = None
    old_spec: str | None = None


@dataclass
class Diff:
    base: str
    head: str
    merge_base: str
    changes: list
    patch: bytes
    errors: list = field(default_factory=list)  # router inputs that could not be computed (T6)
    unscanned: list = field(default_factory=list)  # lines the scanners could not see: BLOCKED, never a pass
    playwright: set = field(default_factory=set)  # files at head that import @playwright/test (C3)

    @property
    def paths(self):
        out = []
        for c in self.changes:
            out.append(c.path)
            if c.old_path:
                out.append(c.old_path)
        return out

    @property
    def added_total(self):
        return sum(c.added for c in self.changes)

    @property
    def removed_total(self):
        return sum(c.removed for c in self.changes)


HUNK = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")


DIFF_OPTS = ("--no-color", "--no-ext-diff", "--no-textconv", "--text", "-M")


def collect_diff(repo: Path, base: str, head: str) -> Diff:
    """Read the PR's diff from git.

    --text and --no-textconv: a .gitattributes line such as "*.tsx -diff", or a
    NUL byte in a file, would otherwise turn a file "binary" and hide every
    added line from the scanners. Each file's patch is read on its own, by
    pathspec, so a path with a space, a quote or a tab cannot be misread out of
    a "+++ b/..." header. Lines are split on "\n" only: str.splitlines() also
    splits on form feeds and other separators a PR can plant.
    """
    base_sha = git(repo, "rev-parse", "--verify", base + "^{commit}").strip()
    head_sha = git(repo, "rev-parse", "--verify", head + "^{commit}").strip()
    mb = git(repo, "merge-base", base_sha, head_sha).strip()
    errors: list[str] = []

    changes: dict[str, Change] = {}  # keyed by the raw (surrogateescape) path
    raw = lambda b: b.decode("utf-8", "surrogateescape")
    shown = lambda r: r.encode("utf-8", "surrogateescape").decode("utf-8", "replace")
    tokens = [raw(t) for t in git(repo, "diff", *DIFF_OPTS, "--name-status", "-z", mb, head_sha,
                                  binary=True).split(b"\0")]
    i = 0
    while i < len(tokens) and tokens[i]:
        status = tokens[i]
        letter = status[0]
        if letter in "RC":
            old, new = tokens[i + 1], tokens[i + 2]
            changes[new] = Change(path=shown(new), status=letter, old_path=shown(old), spec=new, old_spec=old)
            i += 3
        else:
            changes[tokens[i + 1]] = Change(path=shown(tokens[i + 1]), status=letter, spec=tokens[i + 1])
            i += 2

    num = [raw(t) for t in git(repo, "diff", *DIFF_OPTS, "--numstat", "-z", mb, head_sha,
                               binary=True).split(b"\0")]
    i = 0
    while i < len(num) and num[i]:
        added, removed, rest = num[i].split("\t", 2)
        if rest == "":  # rename: paths follow as two tokens
            path = num[i + 2]
            i += 3
        else:
            path = rest
            i += 1
        ch = changes.get(path)
        if ch is None:
            errors.append(f"numstat path not in name-status: {shown(path)!r}")
            continue
        if added == "-":  # cannot happen with --text; kept so a git change fails closed
            ch.binary = True
            errors.append(f"binary file, line counts cannot be computed: {shown(path)!r}")
        else:
            ch.added, ch.removed = int(added), int(removed)

    for ch in changes.values():
        specs = [ch.old_spec, ch.spec] if ch.old_spec else [ch.spec]
        text = git(repo, "--literal-pathspecs", "diff", *DIFF_OPTS, "-U0", mb, head_sha, "--", *specs)
        in_hunk, new_no = False, 0
        for line in text.split("\n"):
            if line.startswith("diff --git "):
                # A new patch section, for example the creation half of a symlink
                # replaced by a file. Content lines always start with +, -, space or
                # backslash, so this can only be a header.
                in_hunk = False
                continue
            m = HUNK.match(line)
            if m:
                in_hunk, new_no = True, int(m.group(1))
                continue
            if not in_hunk:
                continue  # the header: diff --git, index, ---, +++
            if line.startswith("+"):
                ch.added_lines.append((new_no, line[1:]))
                new_no += 1
            elif line.startswith("-"):
                ch.removed_lines.append(line[1:])
        if len(ch.added_lines) != ch.added or len(ch.removed_lines) != ch.removed:
            errors.append(f"line count mismatch for {ch.path!r}: numstat +{ch.added}/-{ch.removed}, "
                          f"patch +{len(ch.added_lines)}/-{len(ch.removed_lines)}")

    # Files that import Playwright, at head or at the merge base (a PR that removes the
    # import or deletes the test still touched a browser test).
    playwright: set[str] = set()
    for rev in (head_sha, mb):
        proc = subprocess.run(["git", "-c", "core.quotePath=false", "grep", "-z", "-l", "-F", "@playwright/test", rev],
                              cwd=repo, capture_output=True)
        if proc.returncode not in (0, 1):
            errors.append(f"git grep for Playwright tests failed at {rev[:12]}")
            continue
        for tok in proc.stdout.split(b"\0"):
            if tok and b":" in tok:
                playwright.add(shown(raw(tok.split(b":", 1)[1])))

    # The patch that is hashed (B3) and applied (B4) is git's own, binary files as binary.
    patch = git(repo, "diff", "--no-color", "--no-ext-diff", "--no-textconv", "-M", "--binary", "--full-index",
                mb, head_sha, binary=True)
    return Diff(base=base_sha, head=head_sha, merge_base=mb, changes=list(changes.values()), patch=patch,
                errors=errors, unscanned=list(errors), playwright=playwright)


# ---------------------------------------------------------------------------
# Globs (** = any depth, case-insensitive). A pattern that matches a folder
# matches everything inside it, the stricter reading (T6).
# ---------------------------------------------------------------------------
_GLOB_CACHE: dict[str, re.Pattern] = {}


def glob_regex(glob: str) -> re.Pattern:
    if glob not in _GLOB_CACHE:
        out, i = "", 0
        while i < len(glob):
            if glob.startswith("**/", i):
                out += "(?:.*/)?"
                i += 3
            elif glob.startswith("**", i):
                out += ".*"
                i += 2
            elif glob[i] == "*":
                out += "[^/]*"
                i += 1
            elif glob[i] == "?":
                out += "[^/]"
                i += 1
            else:
                out += re.escape(glob[i])
                i += 1
        _GLOB_CACHE[glob] = re.compile(out + r"\Z", re.IGNORECASE)
    return _GLOB_CACHE[glob]


def path_matches(path: str, glob: str) -> bool:
    rx = glob_regex(glob)
    parts = path.split("/")
    return any(rx.match("/".join(parts[:n])) for n in range(len(parts), 0, -1))


def any_glob(path: str, globs) -> str | None:
    for g in globs:
        if path_matches(path, g):
            return g
    return None


def ext(path: str) -> str:
    return path.rsplit(".", 1)[-1].lower() if "." in path.rsplit("/", 1)[-1] else ""


def is_doc(path):
    return ext(path) in ("md", "txt", "rst")


def is_style(path):
    return ext(path) in ("css", "scss")


def is_code(path):
    # tier-router: added_text_regex applies to CODE files only (not *.md/*.txt/*.css/*.scss)
    return ext(path) not in ("md", "txt", "css", "scss")


def is_test(path):
    return (path_matches(path, "tests/**") or path_matches(path, "**/*.test.*")
            or path_matches(path, "**/test_*.py"))


UI_GLOBS = ["app/**", "src/components/**", "**/*.tsx", "**/*.jsx", "**/*.html",
            "**/dashboard/**", "**/Desk*", "**/api/**"]
BOT_TEXT_GLOBS = ["**/bot/**", "**/*discord*"]
MCP_GLOBS = ["**/mcp/**"]
SHARED_CONTROL_GLOBS = ["src/components/**", "**/combo-field*", "**/bus-selector*", "**/*picker*",
                        "app/defect-log/page.tsx", "app/down-sheet/_components/*"]


def is_ui(path):
    return any_glob(path, UI_GLOBS) is not None


# ---------------------------------------------------------------------------
# Router (tier-router.yaml)
# ---------------------------------------------------------------------------
@dataclass
class Route:
    tier: str
    fired: list
    light_misses: list
    triggers: list
    modules: list
    escalations: list = field(default_factory=list)


def load_yaml(path: Path):
    with open(path, encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _reqs(request) -> set:
    """The requests this run answers. Labels add to the base request and never
    replace it, so a label can only make the review stricter (A2, T4)."""
    return {request} if isinstance(request, str) else set(request)


def show_request(request) -> str:
    return request if isinstance(request, str) else ", ".join(sorted(request))


def compute_tier(diff: Diff | None, cfg: dict, repo: str, request, prior: str, escalate: bool):
    reqs = _reqs(request)
    fired, misses = [], []
    if diff is None:
        return "full", ["on_error: the diff could not be read (T6)"], ["diff unavailable"]
    full = cfg["full_if"]
    for e in diff.errors:
        fired.append(f"on_error: {e} (T6)")
    if prior == "unknown":
        fired.append("on_error: earlier runs on this PR could not be read, so T7 cannot be checked (T6)")
    for path in diff.paths:
        g = any_glob(path, full["risk_paths"])
        if g:
            fired.append(f"full_if.risk_paths: {g} <- {path}")
    regexes = [re.compile(r, re.IGNORECASE) for r in full["added_text_regex"]]
    hits = 0
    for c in diff.changes:
        if not is_code(c.path):
            continue
        for no, text in c.added_lines:
            for rx in regexes:
                if rx.search(text):
                    hits += 1
                    if hits <= MAX_EVIDENCE:
                        fired.append(f"full_if.added_text_regex: /{rx.pattern}/ at {c.path}:{no}")
                    break
    if hits > MAX_EVIDENCE:
        fired.append(f"full_if.added_text_regex: {hits - MAX_EVIDENCE} more hits not listed")
    changed = diff.added_total + diff.removed_total
    if changed > full["size"]["changed_lines_over"]:
        fired.append(f"full_if.size.changed_lines_over: {changed} > {full['size']['changed_lines_over']}")
    if len(diff.changes) > full["size"]["files_over"]:
        fired.append(f"full_if.size.files_over: {len(diff.changes)} > {full['size']['files_over']}")
    if full["status"].get("any_deleted_or_renamed_source"):
        for c in diff.changes:
            if c.status in ("D", "R") and not is_doc(c.old_path or c.path):
                fired.append(f"full_if.status.any_deleted_or_renamed_source: {c.status} {c.old_path or c.path}")
    for q in sorted(reqs & set(full.get("request_in", []))):
        fired.append(f"full_if.request_in: {q} (T8)")
    for rule in (full.get("repo_rules") or {}).get(repo, []) or []:
        for p in diff.paths:
            g = any_glob(p, rule.get("risk_paths_any_of", []))
            if g:
                fired.append(f"full_if.repo_rules.{repo}: {g} <- {p}")
    if escalate:
        fired.append("full_if.escalation_from_review: escalation label on the PR (T4)")
    if fired:
        return "full", fired, misses

    light = cfg["light_only_if"]
    if changed > light["changed_lines_at_most"]:
        misses.append(f"changed lines {changed} > {light['changed_lines_at_most']}")
    if len(diff.changes) > light["files_at_most"]:
        misses.append(f"files {len(diff.changes)} > {light['files_at_most']}")
    classes = light["classes"]
    comment_rx = re.compile(classes["comment_only_code"]["line_must_match"])
    for c in diff.changes:
        for p in [c.path] + ([c.old_path] if c.old_path else []):
            docs = classes["docs_plain"]
            if any_glob(p, docs["globs"]) and not any_glob(p, docs["except"]):
                continue
            if any_glob(p, classes["styles"]["globs"]):
                continue
            if any_glob(p, classes["comment_only_code"]["globs"]):
                lines = [t for _, t in c.added_lines] + c.removed_lines
                if all(comment_rx.match(t) for t in lines) and not c.binary:
                    continue
                misses.append(f"{p}: code with non-comment lines")
                continue
            misses.append(f"{p}: not plain docs, styles or comment-only code")
    if light.get("no_prior_fail_on_this_pr") and prior == "fail":
        misses.append("an earlier run on this PR failed (T7)")
    for q in sorted(reqs - set(light["request_in"])):
        misses.append(f"request {q} not in {light['request_in']}")
    return ("standard" if misses else "light"), fired, misses


# e2e and Playwright test files: tier-router.yaml lists "e2e or Playwright test run" as a C3
# trigger. A file that imports @playwright/test counts too, wherever it lives.
E2E_GLOBS = ["**/e2e/**", "**/*.e2e.*", "**/playwright/**", "**/playwright.config.*", "**/*.pw.*"]


def compute_triggers(diff: Diff | None, cfg: dict, tier: str, repo: str, request, prior: str):
    reqs = _reqs(request)
    trig = cfg["triggers"]
    paths = diff.paths if diff else []
    fired = []
    known = {"J-layout", "C3-browser-guard", "H10-doc-claims", "D3-tradenificent", "L-regate",
             "M-deploy-gate", "P-github-review", "repo-learnings"}
    j = [p for p in paths if any_glob(p, trig["J-layout"]["globs"])]
    if j:
        fired.append(("J-layout", f"UI files changed: {', '.join(j[:5])}"))
    sw = [p for p in paths if path_matches(p, "**/sw.js")]
    e2e = [p for p in paths if any_glob(p, E2E_GLOBS) or (diff and p in diff.playwright)]
    if j or sw or e2e or tier == "full":
        why = ("J-layout loaded" if j else "**/sw.js changed" if sw else
               f"e2e or Playwright test changed: {', '.join(e2e[:5])}" if e2e else "tier == full")
        fired.append(("C3-browser-guard", why))
    docs = [p for p in paths if any_glob(p, trig["H10-doc-claims"]["globs"])]
    if docs or tier == "full":
        fired.append(("H10-doc-claims", f"docs changed: {', '.join(docs[:5])}" if docs else "tier == full"))
    if repo == "tradenificent" or tier == "full":
        fired.append(("D3-tradenificent", "repo == tradenificent" if repo == "tradenificent" else "tier == full"))
    if "regate" in reqs or prior in ("fail", "pass", "unknown"):
        fired.append(("L-regate", "request == regate" if "regate" in reqs else
                      "earlier runs on this PR could not be read (T6)" if prior == "unknown" else "earlier run on this PR"))
    dep = sorted(reqs & {"deploy", "last_gate"})
    if dep:
        fired.append(("M-deploy-gate", f"request == {dep[0]}"))
    rev = sorted(reqs & {"routine_pr", "direct_push"})
    if rev:
        fired.append(("P-github-review", f"request == {rev[0]}"))
    for name in trig:
        if name not in known:  # an unknown trigger in the YAML: load it (stricter, T6)
            fired.append((name, "unknown trigger in tier-router.yaml, loaded to be safe"))
    return fired


def compute_modules(manifest: dict, cfg: dict, tier: str, triggers, repo: str):
    tiers = manifest["tiers"]
    mods = list(tiers["light"]["modules"])
    if tier in ("standard", "full"):
        mods += tiers["standard"]["modules_add_to_light"]
    trigger_files = list(manifest["triggers"].keys())
    if tier == "full":
        mods += trigger_files
    for name, _ in triggers:
        f = f"trigger/{name}.md"
        if f in trigger_files and f not in mods:
            mods.append(f)
    learn = cfg["triggers"]["repo-learnings"].get(repo)
    if learn and learn != "none":
        mods.append(learn)
    return mods


def route(diff, cfg, manifest, repo, request, prior, escalate):
    tier, fired, misses = compute_tier(diff, cfg, repo, request, prior, escalate)
    triggers = compute_triggers(diff, cfg, tier, repo, request, prior)
    modules = compute_modules(manifest, cfg, tier, triggers, repo)
    return Route(tier=tier, fired=fired, light_misses=misses, triggers=triggers, modules=modules)


def escalate_to_full(r: Route, diff, cfg, manifest, repo, request, prior, reasons):
    """T5: security hits and dependency changes force full. Never goes down (T4)."""
    if not reasons:
        return r
    r.escalations = reasons
    if r.tier != "full":
        r.tier = "full"
        r.triggers = compute_triggers(diff, cfg, "full", repo, request, prior)
        r.modules = compute_modules(manifest, cfg, "full", r.triggers, repo)
    return r


# ---------------------------------------------------------------------------
# Check results
# ---------------------------------------------------------------------------
@dataclass
class Result:
    rules: list
    status: str
    title: str
    evidence: list = field(default_factory=list)
    escalate: bool = False  # T5

    def line(self):
        return f"{'/'.join(self.rules)} {self.status} {self.title}"


def cap(lines, limit=MAX_EVIDENCE):
    if len(lines) <= limit:
        return lines
    return lines[:limit] + [f"... and {len(lines) - limit} more"]


def added(diff: Diff, pred=lambda p: True):
    for c in diff.changes:
        if pred(c.path):
            for no, text in c.added_lines:
                yield c, no, text


def fingerprint(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()[:12]


# --- B3 identity -------------------------------------------------------------
CLAIM = re.compile(r"patch[ _-]?sha-?256\W{0,5}([0-9a-f]{64})", re.IGNORECASE)


def check_identity(diff: Diff, pr_body: str):
    sha = hashlib.sha256(diff.patch).hexdigest()
    ev = [f"head {diff.head}", f"base {diff.base}", f"merge base {diff.merge_base}",
          f"{len(diff.changes)} files, +{diff.added_total}/-{diff.removed_total}", f"patch sha256 {sha}"]
    m = CLAIM.search(pr_body or "")
    if m and m.group(1).lower() != sha:
        return Result(["B3"], FAIL, "identity: claimed patch SHA-256 does not match the diff",
                      ev + [f"claimed {m.group(1).lower()}"]), sha
    note = "matches the claimed SHA-256" if m else "no SHA-256 claimed in the PR body; recorded"
    return Result(["B3", "A6.9"], PASS, f"head pinned and patch hashed ({note})", ev), sha


# --- B4 apply check ------------------------------------------------------------
def _export(repo: Path, rev: str, dest: Path):
    data = git(repo, "archive", "--format=tar", rev, binary=True)
    tar_path = dest.parent / (dest.name + ".tar")
    tar_path.write_bytes(data)
    dest.mkdir(parents=True)
    with tarfile.open(tar_path) as tf:
        tf.extractall(dest, filter="data")


def check_apply(repo: Path, diff: Diff, base_tip: str):
    ev, ok = [], True
    base_tip = git(repo, "rev-parse", "--verify", (base_tip or diff.base) + "^{commit}").strip()
    targets = [("merge base", diff.merge_base)]
    if base_tip and base_tip != diff.merge_base:
        targets.append(("base branch tip", base_tip))
    if not diff.patch:
        return Result(["B4"], NA, "empty patch, nothing to apply")
    with tempfile.TemporaryDirectory() as td:
        patch_file = Path(td) / "pr.patch"
        patch_file.write_bytes(diff.patch)
        for label, rev in targets:
            dest = Path(td) / f"export_{rev[:12]}"
            _export(repo, rev, dest)
            env = dict(os.environ, GIT_CEILING_DIRECTORIES=td)
            proc = subprocess.run(["git", "apply", "--check", str(patch_file)], cwd=dest, capture_output=True, env=env)
            if proc.returncode == 0:
                ev.append(f"applies cleanly on {label} {rev[:12]}")
            else:
                ok = False
                ev.append(f"does NOT apply on {label} {rev[:12]}: {proc.stderr.decode(errors='replace').strip()[:300]}")
    return Result(["B4", "C1"], PASS if ok else BLOCKED,
                  "patch applies on the stated base" if ok else "patch does not apply (rebase needed)", ev)


# --- PM2 / SEC5 secrets ----------------------------------------------------------
SECRET_PATTERNS = [
    ("aws-access-key", r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    ("github-token", r"\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}"),
    ("stripe-live-key", r"\b[rs]k_live_[0-9A-Za-z]{16,}"),
    ("anthropic-key", r"\bsk-ant-[A-Za-z0-9_-]{20,}"),
    ("openai-key", r"\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}"),
    ("slack-token", r"\bxox[abposr]-[A-Za-z0-9-]{10,}"),
    ("google-api-key", r"\bAIza[0-9A-Za-z_-]{35}\b"),
    ("private-key-block", r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----"),
    ("supabase-secret-key", r"\bsb_secret_[A-Za-z0-9_-]{20,}"),
    ("jwt", r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
]
SECRET_RX = [(n, re.compile(p)) for n, p in SECRET_PATTERNS]
# PM2's fallback when gitleaks is not run: key/token/password/secret/sk_/eyJ.
# "key" alone is narrowed to compound forms, or every React key= would be listed.
KEYWORD_RX = re.compile(r"api[_-]?key|secret[_-]?key|private[_-]?key|access[_-]?key|token|password|secret|sk_|eyJ",
                        re.IGNORECASE)
ENV_FILE = re.compile(r"(^|/)\.env(\.[^/]*)?$", re.IGNORECASE)
ENV_EXAMPLE = re.compile(r"\.(example|sample|template)$", re.IGNORECASE)


def redact(text: str) -> str:
    """Evidence can carry PR text (a tsc message, a log tail). Never print a key-shaped value."""
    for name, rx in SECRET_RX:
        text = rx.sub(f"[redacted {name}]", text)
    return text


def for_log(text: str) -> str:
    # "::" at the start of a log line is a workflow command; evidence must never issue one.
    return redact(text).replace("::", ": :").replace("\r", " ")


def for_md(text: str) -> str:
    t = redact(text).replace("`", "'").replace("\r", " ").replace("\n", " ")
    return f"`{t}`" if t else ""


def check_secrets(diff: Diff):
    fails, review = [], []
    for c, no, text in added(diff):
        for name, rx in SECRET_RX:
            m = rx.search(text)
            if m:
                fails.append(f"{c.path}:{no} rule {name} fingerprint {fingerprint(m.group(0))} (value not printed)")
                break
        else:
            if KEYWORD_RX.search(text):
                review.append(f"{c.path}:{no} keyword hit")
    for c in diff.changes:
        if c.status in ("A", "R", "C") and ENV_FILE.search(c.path):
            (review if ENV_EXAMPLE.search(c.path) else fails).append(f"{c.path}: .env file added to the repo")
    out = []
    if fails:
        out.append(Result(["PM2", "SEC5", "E4"], FAIL,
                          "live-looking credential in a changed line (Critical until shown to be a fixture or revoked)",
                          cap(fails), escalate=True))
    else:
        out.append(Result(["PM2", "SEC5"], PASS, "no high-confidence secret in added lines",
                          ["patterns: " + ", ".join(n for n, _ in SECRET_PATTERNS)]))
    if review:
        out.append(Result(["PM2"], REVIEW, f"{len(review)} keyword hits for the AI to read (file:line only)",
                          cap(review)))
    return out


# --- F2 security patterns --------------------------------------------------------
SEC_PATTERNS = [
    ("SEC2", "eval", r"(?<![.\w])eval\s*\("),
    ("SEC2", "new Function", r"\bnew\s+Function\s*\("),
    ("SEC2", "exec/spawn", r"(?<![.\w])(?:execSync|execFile|exec|spawnSync|spawn)\s*\(|child_process"),
    ("SEC3", "innerHTML", r"\binnerHTML\b|\bouterHTML\b"),
    ("SEC3", "dangerouslySetInnerHTML", r"dangerouslySetInnerHTML"),
    ("SEC3", "document.write", r"document\.write"),
    ("SEC3", "javascript: URL", r"""['"`]\s*javascript:"""),
    ("SEC3", "postMessage", r"\bpostMessage\s*\("),
    ("SEC6", "wildcard CORS", r"Access-Control-Allow-Origin['\"]?\s*[:,]\s*['\"]\*"),
    ("SEC7", "Math.random", r"\bMath\.random\s*\("),
    ("SEC7", "TLS verification off", r"rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED"),
    ("SEC10", "curl or wget piped to a shell", r"\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b"),
]
SEC_RX = [(rid, name, re.compile(p)) for rid, name, p in SEC_PATTERNS]


def check_security_patterns(diff: Diff):
    hits: dict[str, list] = {}
    for c, no, text in added(diff, is_code):
        for rid, name, rx in SEC_RX:
            if rx.search(text):
                hits.setdefault(rid, []).append(f"{c.path}:{no} {name}")
    if not hits:
        return [Result(["F2", "SEC2", "SEC3", "SEC6", "SEC7"], PASS,
                       "no injection, DOM, CORS, crypto or pipe-to-shell pattern in added code")]
    out = []
    for rid in sorted(hits):
        out.append(Result([rid, "F2", "E4"], REVIEW,
                          f"{len(hits[rid])} plausible hits (never fail alone, E4); SEC item touched, so tier goes to full (T5)",
                          cap(hits[rid]), escalate=True))
    return out


# --- SEC10 / SEC11 / H10 workflows ------------------------------------------------
# Triggers that run with the base repo's token and secrets while a PR's code is near.
RISKY_TRIGGERS = {"pull_request_target", "workflow_run"}
PR_CODE_REF = re.compile(r"github\.event\.pull_request\.(?:head|merge_commit_sha)|github\.head_ref|refs/pull/"
                         r"|\bpull/\$\{\{|\bgh\s+pr\s+checkout\b|github\.event\.workflow_run\.head")
# A PR's number on its own is how a labeler or a comment bot names the PR, which
# is safe. With a checkout or fetch in the same workflow it can fetch the PR's code.
PR_NUMBER_REF = re.compile(r"github\.event\.(?:pull_request\.)?number|github\.event\.workflow_run\.pull_requests")
FETCHES_CODE = re.compile(r"actions/checkout@|\bgit\s+(?:fetch|checkout|pull)\b")
SECRETS_USE = re.compile(r"\$\{\{[^}]*\bsecrets\b|\bsecrets\s*:\s*inherit\b")


def _permission_blocks(doc):
    if "permissions" in doc:
        yield "top level", doc["permissions"]
    jobs = doc.get("jobs")
    for name, job in (jobs.items() if isinstance(jobs, dict) else []):
        if isinstance(job, dict) and "permissions" in job:
            yield f"job {name}", job["permissions"]


def _runs_on(doc):
    jobs = doc.get("jobs")
    for name, job in (jobs.items() if isinstance(jobs, dict) else []):
        if isinstance(job, dict) and "runs-on" in job:
            yield name, job["runs-on"]


BASE_REF = re.compile(r"^\$\{\{\s*github\.(?:event\.pull_request\.base\.(?:sha|ref)|sha|base_ref)\s*\}\}$")


# gh commands that only label, comment on or read a PR's page, never its code.
GH_SAFE = re.compile(r"\bgh\s+(?:pr\s+(?:edit|comment|view)|issue|label)\b")


def _no_other_way_in(doc, text: str) -> bool:
    """For a workflow with no checkout or fetch: True only when nothing else in it
    can bring the PR's code in. No other action, reusable workflow, container or
    service is used, and no run line calls git, curl, wget or a gh command other
    than labelling or commenting, by bare name or by path (/usr/bin/git). This is
    a list of known ways in, not a proof, so the result is REVIEW, never PASS."""
    if re.search(r"(?<![\w.-])(?:git|curl|wget\w*)\b", text):
        return False
    if any(not GH_SAFE.match(text, m.start()) for m in re.finditer(r"(?<![\w.-])gh\b", text)):
        return False
    jobs = doc.get("jobs")
    if not isinstance(jobs, dict):
        return False
    for job in jobs.values():
        if not isinstance(job, dict) or any(k in job for k in ("uses", "container", "services")):
            return False
        steps = job.get("steps", [])
        if not isinstance(steps, list):
            return False
        for step in steps:
            if not isinstance(step, dict):
                return False
            uses = step.get("uses")
            if uses is None:
                continue
            if not str(uses).startswith("actions/checkout@"):
                return False
            args = step.get("with") or {}
            if not isinstance(args, dict):
                return False
            for key, val in args.items():
                key, val = str(key).lower(), str(val).strip()   # input names ignore case
                if key == "ref" and not BASE_REF.match(val):
                    return False
                if key == "repository" and not re.fullmatch(r"\$\{\{\s*github\.repository\s*\}\}", val):
                    return False
    return True


def check_workflows(repo: Path, diff: Diff, public: bool):
    wf = [c for c in diff.changes if c.status != "D" and path_matches(c.path, ".github/workflows/*")
          and ext(c.path) in ("yml", "yaml")]
    if not wf:
        return [Result(["SEC10", "SEC11"], NA, "no workflow file changed")]
    fails, review, info, sec_review = [], [], [], []
    for c in wf:
        text = git_show(repo, diff.head, c.path) or ""
        try:
            doc = yaml.safe_load(text)
        except yaml.YAMLError as e:
            fails.append(f"{c.path}: workflow does not parse as YAML, so its triggers cannot be checked ({str(e)[:80]})")
            continue
        if not isinstance(doc, dict):
            fails.append(f"{c.path}: workflow is not a mapping, so its triggers cannot be checked")
            continue
        # YAML 1.1 reads a bare `on:` key as the boolean True.
        on = doc.get("on", doc.get(True))
        names = {on} if isinstance(on, str) else set(on) if isinstance(on, (list, dict)) else set()
        risky = sorted(n for n in names if n in RISKY_TRIGGERS)
        for trig in risky:
            if PR_CODE_REF.search(text):
                fails.append(f"{c.path}: {trig} with a checkout or ref of the PR's code (SEC10)")
            elif PR_NUMBER_REF.search(text):
                # Any checkout or fetch beside the number FAILs, even one pinned to the
                # base: no list of safe steps can prove a shell line never fetches the PR.
                if FETCHES_CODE.search(text) or not _no_other_way_in(doc, text):
                    fails.append(f"{c.path}: {trig} uses the PR's number and has a step that could bring in the "
                                 "PR's code (a checkout, git, curl, gh, a container or another action) (SEC10)")
                else:
                    sec_review.append(f"{c.path}: {trig} uses the PR's number with no checkout; the AI confirms "
                                  "it never runs the PR's code (SEC10)")
            if SECRETS_USE.search(text):
                fails.append(f"{c.path}: secrets used on {trig}, so they can reach fork code (SEC11)")
        for where, perms in _permission_blocks(doc):
            if isinstance(perms, str) and perms.strip().lower() == "write-all":
                fails.append(f"{c.path}: permissions: write-all at {where} (SEC11)")
        if public:
            for job, runs_on in _runs_on(doc):
                if "self-hosted" in json.dumps(runs_on):
                    fails.append(f"{c.path}: self-hosted runner for job {job} on a public repo (SEC11)")
        for no, line in c.added_lines:
            if re.search(r"runs-on\s*:.*ubuntu-latest", line):
                review.append(f"{c.path}:{no} ubuntu-latest can drift from pinned tools (H10, K20E-F2)")
        unpinned = len(re.findall(r"(?m)^\s*-?\s*uses\s*:\s*[^\s@]+@(?![0-9a-f]{40}\b)", text))
        if unpinned:
            info.append(f"{c.path}: {unpinned} actions pinned by tag, not SHA (O5: pin-only advice is noise, not raised)")
    out = []
    if fails:
        out.append(Result(["SEC10", "SEC11"], FAIL, "unsafe workflow trigger or permissions", fails, escalate=True))
    else:
        out.append(Result(["SEC10", "SEC11"], PASS, "changed workflows: no pull_request_target misuse, write-all or self-hosted runner",
                          [c.path for c in wf]))
    if sec_review:
        out.append(Result(["SEC10"], REVIEW, "a risky trigger names the PR but brings in none of its code", sec_review,
                          escalate=True))
    if review:
        out.append(Result(["H10"], REVIEW, "workflow runner drift for the AI to judge", review))
    if info:
        out.append(Result(["O5"], INFO, "not raised as findings", info))
    return out


# --- PM1 / PM3 / PM4 ---------------------------------------------------------------
WRITE_METHOD = re.compile(r"""['"]?\bmethod['"]?\s*:\s*['"`](POST|PUT|PATCH|DELETE)|\bsendBeacon\s*\("""
                          r"""|\baxios\s*\.\s*(?:post|put|patch|delete)\s*\(""", re.IGNORECASE)
DB_WRITE = re.compile(r"""\.\s*(insert|update|upsert|delete|rpc)\s*\(|\[\s*['"`](insert|update|upsert|delete|rpc)['"`]\s*\]\s*\(""")
# A database call: supabase, .rpc(, a createClient( (supabase-js and its SSR helpers),
# .from("table") with a string table name, or .from(anything) chained to a query.
# Array.from( is not one, and neither is a mention inside a comment.
DB_CONTEXT = re.compile(r"""(?<!Array)\.from\(\s*['"`]|\bsupabase\b|\.rpc\(|\bcreate(?:Browser|Server)?Client\s*\("""
                        r"""|(?<!Array)\.from\([^()]*\)\s*\.\s*(?:insert|update|upsert|delete|select)\(""", re.IGNORECASE)


def _code_only(text: str) -> str:
    """The line with its comments blanked out, so a comment cannot add context."""
    out = list(text)
    for a, b in _comment_spans(text):
        out[a:b] = " " * (b - a)
    return "".join(out)
TRADE_WORDS = re.compile(r"\b(buy|sell|short|go long|enter now|guarantee)", re.IGNORECASE)


# A / after one of these (or after return) starts a regex literal, not a division.
# A / right after * is the */ that closes a comment begun on an earlier line.
REGEX_BEFORE = ("", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "~", "^")


VALUE_WORD = re.compile(r"(?:(?<![\w.$])(?:return|typeof|case|void|delete|throw|yield|await|in|of|instanceof|new)"
                        r"|=>)\s*$")


def _value_pos(before: str) -> bool:
    """A value (a regex or a string) can start here. After i++ or i-- a / is a
    division, so it is not one."""
    if re.search(r"(?:\+\+|--)\s*$", before):
        return False
    return before.rstrip()[-1:] in REGEX_BEFORE or bool(VALUE_WORD.search(before))


def _comment_spans(text: str):
    """Where this one line holds a comment, as (start, end) spans. See _scan."""
    return _scan(text)[0]


def _scan(text: str, in_block: bool = False):
    """One line's comment spans, its plain string-literal spans, and whether it
    ends inside an open /* block. Comments are found outside string literals: a //
    or /* inside '...', "..." or `...` (a URL, '*/*') is not a comment, and a /*
    that closes on the line ends its span there. in_block says the line before it,
    an added line just above, left a /* open. A line that starts with a bare * and
    is not known to be in a block reads as code, as in tier-router.yaml: in a diff
    it may be the inside of a block comment or a continued expression, and the
    code cannot tell which, so the stricter reading wins.

    A string span is kept only where the quote opens where a value goes (after =,
    (, : and the like) and closes on the line, so the apostrophe in JSX text such
    as Don't never makes the code after it read as a string."""
    spans, strings, i, n, quote, q_start, q_ok = [], [], 0, len(text), None, 0, False
    unsure = False   # a / the scan could not read as a regex or a division
    unsure_at = None  # where; a comment that starts after it is not trusted
    if in_block:
        close = text.find("*/")
        if close < 0:
            return [(0, n)], [], True
        spans.append((0, close + 2))
        i = close + 2
    while i < n:
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                if q_ok:
                    strings.append((q_start, i + 1))
                quote = None
        elif ch in "'\"`":
            # Only '...' and "..." count as strings: a `...` template runs code in ${}.
            quote, q_start = ch, i
            q_ok = ch != "`" and _value_pos(text[:i])
        elif ch == "/" and text[i + 1:i + 2] not in ("/", "*", ">") and text[i - 1:i] != "*" and _value_pos(text[:i]):
            # A regex literal such as /a\/*/ or /[//]/ holds no comment. The skip gives
            # up, and the / reads as a plain character, if it would cross a quote or
            # runs off the line: a guess that is wrong must never swallow a quote and
            # turn string text into a fake comment over real code.
            j, in_class, crossed = i + 1, False, False
            while j < n and (text[j] != "/" or in_class):
                if text[j] == "\\":
                    j += 1
                elif text[j] == "[":
                    in_class = True
                elif text[j] == "]":
                    in_class = False
                elif text[j] in "'\"`" and not in_class:
                    crossed = True
                j += 1
            # A quote inside the regex (/"/, /["']/g) is fine when the regex then
            # clearly ends: flags, then , ) . ; or the end of the line.
            if j < n and (not crossed or re.match(r"[dgimsuvy]*\s*(?:[,).;]|$)", text[j + 1:])):
                i = j + 1
                continue
            if unsure_at is None:
                unsure_at = i
            unsure = True
        elif text.startswith("//", i) and text[i - 1:i] != ":":
            # The // of https:// in JSX text is not a comment.
            spans.append((i, n))
            break
        elif text.startswith("/*", i):
            close = text.find("*/", i + 2)
            spans.append((i, n if close < 0 else close + 2))
            if close < 0:
                if unsure_at is not None:
                    return [sp for sp in spans if sp[0] < unsure_at], [], False
                return spans, [], True
            i = close + 2
            continue
        elif text.startswith("<!--", i):
            close = text.find("-->", i + 4)
            spans.append((i, n if close < 0 else close + 3))
            if close < 0:
                break
            i = close + 3
            continue
        i += 1
    # A string span hides a write call, so it is kept only where the whole line
    # read cleanly: every quote closed and no / left in doubt.
    # JSX text can hold a lone quote that pairs with a real one, so a line with a
    # tag keeps no string spans either.
    clean = not unsure and quote is None and not re.search(r"</?[A-Za-z]", text)
    if unsure_at is not None:
        # Past a / the scan could not read, quotes may be out of step, so a // or
        # /* there may sit inside a string: it reads as code, the stricter way.
        spans = [sp for sp in spans if sp[0] < unsure_at]
    return spans, (strings if clean else []), False


def _file_scans(c):
    """(line number, text, comment spans, string spans) for each added line of one
    change, so a block comment that spans added lines reads as one."""
    lines = c.added_lines
    out, carry = [], False
    for k, (no, text) in enumerate(lines):
        comments, strings, open_ = _scan(text, in_block=carry)
        out.append((no, text, comments, strings))
        # A /* carries over only in the usual shape: the opener line starts with /*,
        # each next added line (no gap) starts with *, and one of them ends with */.
        # A /* in a template string or JSX text never does, so code stays code.
        if open_ and (carry or re.match(r"\s*/\*", text)):
            carry = False
            for no2, text2 in lines[k + 1:]:
                if no2 != no + 1 or not re.match(r"\s*\*", text2):
                    break
                if re.search(r"\*/\s*$", text2):
                    carry = True
                    break
                no = no2
        else:
            carry = False
    return out


def _server_only(text):
    """True when the file opens with import "server-only": only comments, blank
    lines, "use ..." directives and other imports may come before it, so the same
    words inside a template string or JSX text never count."""
    carry = False
    for line in text.split("\n"):
        comments, _, carry_next = _scan(line, in_block=carry)
        code = _blank(line, comments).strip()
        carry = carry_next
        if not code:
            continue
        if re.fullmatch(r"""import\s+['"]server-only['"]\s*;?""", code):
            return True
        if not re.match(r"""(?:import\b|['"]use [a-z ]+['"]\s*;?$)""", code) or "`" in code:
            return False
    return False


def _blank(text, spans):
    out = list(text)
    for a, b in spans:
        out[a:b] = " " * (b - a)
    return "".join(out)


# A receiver declared as one of these is not a database client, so its .delete(
# or .update( is REVIEW even in a file that also queries the database.
NOT_DB = re.compile(r"\b(?:const|let|var)\s+(\w+)\s*(?::[^=]*)?=\s*new\s+"
                    r"(?:Set|Map|WeakSet|WeakMap|URLSearchParams|Headers|FormData)\b")


def _back(src, j):
    """Index just after the last non-space character before j (0 if none)."""
    while j > 0 and src[j - 1].isspace():
        j -= 1
    return j


def _bare_receiver(src, j):
    """The name a write at src[j] is called on, when it is a plain variable: not a
    property (a.items, a ?. items, a.\nitems), not a call or index result. Else None."""
    end = _back(src, j)
    start = end
    while start > 0 and (src[start - 1].isalnum() or src[start - 1] in "_$\\"):
        start -= 1
    if start == end:
        return None
    if src[_back(src, start) - 1:_back(src, start)] in (".", ")", "]", "?"):
        return None
    return src[start:end]


def _local_collections(ref_src, raw):
    """Names declared once as new Set, Map and the like and used only as that
    collection. The declaration must stand in code with every comment and string
    blanked (carried across lines), so a comment or string cannot make one, and
    every other mention must be a property or method use (name.x, name?.x): an
    inner const, a destructure, a parameter or a reassignment loses the exemption.
    A file with eval, new Function or \\u escapes gets none: it can rebind a name."""
    if re.search(r"\beval\s*\(|\bFunction\s*\(|\\u", ref_src):
        return set()
    carry, lines = False, []
    for line in raw.split("\n"):
        comments, strings, carry = _scan(line, in_block=carry)
        lines.append(_blank(line, comments + strings))
    decl_src = "\n".join(lines)
    names = set()
    for name in set(NOT_DB.findall(decl_src)):
        if len(re.findall(rf"(?<![\w$])(?:const|let|var)\s+{name}(?![\w$])", decl_src)) != 1:
            continue
        if len([m for m in NOT_DB.finditer(ref_src) if m.group(1) == name]) != 1:
            continue
        if re.search(rf"\b(?:window|globalThis|self|global)\s*(?:\.|\[)\s*['\"`]?{name}\b", ref_src):
            continue
        ok = True
        for m in re.finditer(rf"(?<![\w$]){name}(?![\w$])", ref_src):
            k = _back(ref_src, m.start())
            if ref_src[k - 1:k] == "." or re.search(r"(?<![\w$])(?:const|let|var)$", ref_src[max(0, k - 6):k]):
                continue   # a property of something else, or the declaration itself
            if not re.match(r"\s*\??\.\s*[A-Za-z_$]", ref_src[m.end():m.end() + 200]):
                ok = False
                break
        if ok:
            names.add(name)
    return names


def _write_hits(diff, pred, repo=None):
    """A hit inside a comment or a plain string literal is REVIEW. Any hit in code
    decides the line, so a real call with a comment after it still counts. A
    database-named call (.insert(, .delete() fails in a file whose added code names
    the database (a client held in a variable is common, so the whole file counts,
    not one statement), unless its receiver is declared in the file as a Set, Map
    or the like."""
    fails, review = [], []
    for c in diff.changes:
        if not pred(c.path):
            continue
        scans = _file_scans(c)
        code = "\n".join(_blank(text, comments) for _, text, comments, _ in scans)
        head = (git_show(repo, diff.head, c.path) or "") if repo is not None else ""
        # The head file counts too: a changed line such as .update(row) may continue
        # a supabase.from("t") chain that sits on an unchanged line above it.
        # Head comments are blanked one line at a time, never carried, so the inside
        # of a multi-line block still counts: the stricter reading.
        head_code = "\n".join(_code_only(line) for line in head.split("\n"))
        has_db = bool(DB_CONTEXT.search(code)) or bool(DB_CONTEXT.search(head_code))
        # Code for reading receivers: comments blanked, strings kept, so nothing that
        # could be code is hidden. The head file already holds the added lines.
        ref_src = head_code if head else code
        not_db = _local_collections(ref_src, head or "\n".join(t for _, t, _, _ in scans))
        # Where each line starts in ref_src (by head line number, or by added-line order).
        starts, pos = [], 0
        for line in ref_src.split("\n"):
            starts.append(pos)
            pos += len(line) + 1
        row = (lambda k, no: no - 1) if head else (lambda k, no: k)
        # A write split over lines (.delete\n( or .\ndelete() is found in the joined code.
        split_hits = {}
        added_starts, pos = [], 0
        for _, t, cm, _ in scans:
            added_starts.append(pos)
            pos += len(t) + 1
        for m in DB_WRITE.finditer(code):
            if "\n" in m.group(0):
                k = max(i for i, st in enumerate(added_starts) if st <= m.start())
                split_hits.setdefault(k, []).append(m.start() - added_starts[k])
        for k, (no, text, comments, strings) in enumerate(scans):
            # A method hit is placed at its colon, so a quoted key ("method": "POST")
            # still reads as code while the same words inside a string do not.
            at = lambda m: m.start() + max(m.group(0).find(":"), 0)
            in_code = lambda m: not any(a <= at(m) < b for a, b in comments + strings)
            methods = list(WRITE_METHOD.finditer(text))
            writes = list(DB_WRITE.finditer(text))
            cols = [m.start() for m in writes if in_code(m)] + split_hits.get(k, [])
            if any(in_code(m) for m in methods):
                fails.append(f"{c.path}:{no} write method in a request")
            elif cols:
                r = row(k, no)
                base = starts[r] if 0 <= r < len(starts) else None
                db = has_db and (base is None or not all(_bare_receiver(ref_src, base + col) in not_db for col in cols))
                (fails if db else review).append(
                    f"{c.path}:{no} {'database write call' if db else 'call named like a write (for example Set.delete); read it'}")
            elif methods or writes:
                review.append(f"{c.path}:{no} write method or call named in a comment or string; the AI confirms it is not code")
    return fails, review


def check_pm1(diff: Diff, repo=None):
    ui = [c.path for c in diff.changes if is_ui(c.path)]
    if not ui:
        return [Result(["PM1"], NA, "no UI, dashboard or /api file changed (T12)")]
    fails, review = _write_hits(diff, is_ui, repo)
    out = [Result(["PM1"], FAIL if fails else PASS,
                  "new write calls in UI files" if fails else "no new write method or database write in changed UI lines",
                  cap(fails) + ["stubbed /api e2e with 0 non-GET is still owed by the AI or agent run"])]
    if review:
        out.append(Result(["PM1"], REVIEW, "write-like calls for the AI to read", cap(review)))
    return out


def check_pm3(diff: Diff, repo=None):
    mcp = [c.path for c in diff.changes if any_glob(c.path, MCP_GLOBS)]
    if not mcp:
        return [Result(["PM3", "D2.3"], NA, "no MCP file changed (T12)")]
    pred = lambda p: any_glob(p, MCP_GLOBS) is not None
    fails, review = _write_hits(diff, pred, repo)
    out = [Result(["PM3", "D2.3"], FAIL if fails else PASS,
                  "MCP code gained a mutating call" if fails else "no mutating call in added MCP lines",
                  cap(fails) + ["unknown-tool and missing-auth (503/401) behaviour is still owed by the AI"])]
    if review:
        out.append(Result(["PM3"], REVIEW, "write-like calls in MCP files for the AI to read", cap(review)))
    return out


def check_pm4(diff: Diff):
    pred = lambda p: is_ui(p) or any_glob(p, BOT_TEXT_GLOBS) is not None
    if not any(pred(c.path) for c in diff.changes):
        return [Result(["PM4"], NA, "no UI, bot or Discord text changed (T12)")]
    hits = [f"{c.path}:{no} '{m.group(1)}'" for c, no, text in added(diff, pred)
            if (m := TRADE_WORDS.search(text))]
    if not hits:
        return [Result(["PM4"], PASS, "no buy, sell, short, go long, enter now or guarantee in added UI or bot text")]
    return [Result(["PM4"], REVIEW, f"{len(hits)} hits; the AI reads each to see if it is a trade call", cap(hits))]


# --- PM6 / SEC10 dependencies -----------------------------------------------------
EXACT = re.compile(r"^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$")
DEP_KEYS = ("dependencies", "devDependencies", "optionalDependencies", "peerDependencies")


LOCKFILES = ("package-lock.json", "pnpm-lock.yaml", "yarn.lock", "npm-shrinkwrap.json")
# package.json fields that change what `npm ci` runs or resolves, besides the dependency lists.
INSTALL_FIELDS = ("scripts", "overrides", "resolutions", "pnpm", "workspaces", "packageManager", "bundleDependencies")
# requirements options that change where packages come from or pull in code from elsewhere.
REQ_BAD_OPTION = re.compile(r"^(?:-e\b|--editable\b|-i\b|--index-url\b|--extra-index-url\b|-f\b|--find-links\b"
                            r"|--trusted-host\b|--pre\b|--no-index\b)")


def check_deps(repo: Path, diff: Diff):
    pkgs = [c for c in diff.changes if path_matches(c.path, "**/package.json")]
    reqs = [c for c in diff.changes if path_matches(c.path, "**/requirements*.txt")]
    locks = [c for c in diff.changes if c.path.rsplit("/", 1)[-1] in LOCKFILES]
    if not pkgs and not reqs and not locks:
        return [Result(["PM6", "SEC10"], NA, "no dependency manifest or lockfile changed")]
    changed, fails = [], []
    for c in pkgs:
        def load(rev, path):
            raw = git_show(repo, rev, path)
            if raw is None:
                return {}
            try:
                data = json.loads(raw)
            except ValueError:
                fails.append(f"{path} at {rev[:12]} is not valid JSON")
                return {}
            return data if isinstance(data, dict) else {}
        before_doc = load(diff.merge_base, c.old_path or c.path) if c.status != "A" else {}
        after_doc = load(diff.head, c.path) if c.status != "D" else {}
        deps = lambda d: {(k, n): v for k in DEP_KEYS for n, v in (d.get(k) or {}).items()}
        before, after = deps(before_doc), deps(after_doc)
        for key, spec in after.items():
            if before.get(key) != spec:
                changed.append(f"{c.path}: {key[1]} {before.get(key, '(new)')} -> {spec}")
                if not (isinstance(spec, str) and EXACT.match(spec)):
                    fails.append(f"{c.path}: {key[1]} '{spec}' is not an exact pinned version")
        for key in before:
            if key not in after:
                changed.append(f"{c.path}: {key[1]} removed")
        for f in INSTALL_FIELDS:
            if before_doc.get(f) != after_doc.get(f):
                changed.append(f"{c.path}: '{f}' changed (it changes what npm ci runs or resolves)")
        lock_dir = c.path.rsplit("/", 1)[0] + "/" if "/" in c.path else ""
        if any(before.get(k) != after.get(k) for k in set(before) | set(after)):
            if not any(x.path in [lock_dir + n for n in LOCKFILES] for x in diff.changes):
                fails.append(f"{c.path}: dependencies changed but no lockfile beside it changed")
    for c in locks:
        changed.append(f"{c.path}: lockfile changed (+{c.added}/-{c.removed}); the AI checks what was resolved")
    for c in reqs:
        for no, text in c.added_lines:
            t = text.split("#", 1)[0].strip().rstrip("\\").strip()
            if not t or t.startswith("--hash="):
                continue
            if REQ_BAD_OPTION.match(t):
                fails.append(f"{c.path}:{no} '{t[:60]}' changes where packages come from")
            elif t.startswith(("-r", "--requirement", "-c", "--constraint")):
                changed.append(f"{c.path}:{no} includes another file: {t[:60]}")
            elif t.startswith("-"):
                changed.append(f"{c.path}:{no} pip option for the AI to read: {t[:60]}")
            elif "==" not in t or re.search(r"\s(?:@|git\+)|://", t):
                fails.append(f"{c.path}:{no} '{t[:60]}' is not pinned with == to an index release")
            else:
                changed.append(f"{c.path}:{no} {t}")
    return [Result(["PM6", "SEC10"], FAIL if fails else (REVIEW if changed else PASS),
                   "dependency pins" if fails else ("dependencies or install settings changed; maintainers and install scripts are for the AI"
                                                    if changed else "dependency manifests changed, no dependency changed"),
                   cap(fails + changed), escalate=bool(changed or fails))]


# --- D2.6 / L-049 / L-007 storage keys --------------------------------------------
KEY_RX = r"[\"'`]pace-[a-z0-9-]+-v[0-9]+[\"'`]"


def keys_at(repo: Path, rev: str) -> set:
    proc = subprocess.run(["git", "grep", "-h", "-o", "-E", KEY_RX, rev, "--", "app", "src"],
                          cwd=repo, capture_output=True)
    if proc.returncode not in (0, 1):
        raise RouterError("git grep for storage keys failed")
    return {line.strip().strip("\"'`") for line in proc.stdout.decode().splitlines() if line.strip()}


def check_storage_keys(repo: Path, diff: Diff):
    if not any(path_matches(c.path, "app/**") or path_matches(c.path, "src/**") for c in diff.changes):
        return [Result(["D2.6", "L-049", "L-007"], NA, "no app/ or src/ file changed")]
    before, after = keys_at(repo, diff.merge_base), keys_at(repo, diff.head)
    claude = git_show(repo, diff.head, "CLAUDE.md") or ""
    backup = git_show(repo, diff.head, "src/lib/storage/fleet-backup.ts") or ""
    out = []
    gone, renamed_ok = [], []
    for k in sorted(before - after):
        lines = [l for l in claude.splitlines() if k in l]
        if any("NO LONGER READ" in l for l in lines):
            renamed_ok.append(f"{k}: no longer in code and CLAUDE.md marks it NO LONGER READ")
        else:
            gone.append(f"{k}: was in app/src at the merge base, gone at head, and CLAUDE.md does not mark it NO LONGER READ")
    out.append(Result(["D2.6"], FAIL if gone else PASS,
                      "storage key removed or renamed (add keys, never rename)" if gone else "no storage key removed or renamed",
                      gone + renamed_ok))
    # A key can be renamed in one file while the old literal lives on in another,
    # so the tree-wide sets miss it. Within one file, an old key on a removed line
    # and a different key on an added line is a possible rename.
    key_rx = re.compile(KEY_RX)
    moved = []
    for c in diff.changes:
        if not (path_matches(c.path, "app/**") or path_matches(c.path, "src/**")):
            continue
        was = {m.group(0).strip("\"'`") for t in c.removed_lines for m in key_rx.finditer(t)}
        now = {m.group(0).strip("\"'`") for _, t in c.added_lines for m in key_rx.finditer(t)}
        for k in sorted(was - now):
            if now - was:
                moved.append(f"{c.path}: {k} left a line and {', '.join(sorted(now - was))} arrived; "
                             "the AI checks this is not a rename (add keys, never rename)")
    if moved:
        out.append(Result(["D2.6"], REVIEW, "possible storage key rename inside one file", cap(moved)))
    new = sorted(after - before)
    undocumented = [f"{k}: not listed in CLAUDE.md" for k in new if k not in claude]
    out.append(Result(["L-049"], FAIL if undocumented else PASS,
                      "new storage key missing from CLAUDE.md's key list" if undocumented else
                      (f"{len(new)} new storage keys, all listed in CLAUDE.md" if new else "no new storage key"),
                      undocumented))
    unexported = [f"{k}: not named in src/lib/storage/fleet-backup.ts" for k in new if k not in backup]
    if unexported:
        out.append(Result(["L-007"], REVIEW, "new keys the backup module does not name; the AI checks the export promise",
                          unexported))
    return out


# --- D2.5 bundle and SQL policies -----------------------------------------------------
JWT_RX = re.compile(rb"eyJ[A-Za-z0-9_-]{8,}\.([A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}")
ROLE_RX = re.compile(rb'"role"\s*:\s*"service_role"')


def _service_secret(data: bytes) -> str | None:
    """The build inlines env values, so the name may be gone and only the key is
    left. A Supabase secret key starts sb_secret_; a service-role JWT says so in
    its middle part. The anon JWT says "role":"anon" and passes."""
    if re.search(rb"service_role", data, re.IGNORECASE):
        return "service_role named"
    if re.search(rb"sb_secret_[A-Za-z0-9_-]{8,}", data):
        return "sb_secret_ key"
    for m in JWT_RX.finditer(data):
        part = m.group(1)
        try:
            body = base64.urlsafe_b64decode(part + b"=" * (-len(part) % 4))
        except (ValueError, binascii.Error):
            continue
        if ROLE_RX.search(body):
            return "JWT with role service_role"
    return None


SECRET_ENV = re.compile(r"""(?:\b(?:process|import\.meta)\.env(?:\.|\[\s*['"`])|\benv\s*\(\s*['"`])"""
                        r"([A-Z0-9_]*(?:SERVICE_ROLE|SECRET_KEY)[A-Z0-9_]*)\b")
SECRET_DESTRUCTURE = re.compile(r"\{([^}]*)\}\s*=\s*(?:process|import\.meta)\.env\b")
SECRET_NAME = re.compile(r"\b([A-Z0-9_]*(?:SERVICE_ROLE|SECRET_KEY)[A-Z0-9_]*)\b")
PUBLIC_ENV = ("NEXT_PUBLIC_", "VITE_", "EXPO_PUBLIC_", "REACT_APP_", "PUBLIC_")
SERVER_ONLY = ["app/api/**", "app/**/route.*", "pages/api/**", "src/pages/api/**", "src/app/api/**",
               "src/app/**/route.*"]


def check_service_env(diff: Diff, repo=None):
    """D2.5 at the source. CI builds without secrets, so a client read of the
    service-role key builds to undefined and the bundle check cannot see it."""
    fails, review = [], []
    for c in diff.changes:
        if not (path_matches(c.path, "app/**") or path_matches(c.path, "src/**")):
            continue
        lines = [(no, _code_only(text)) for no, text in c.added_lines]
        found = []
        for no, code in lines:
            found += [(no, m.group(1)) for m in SECRET_ENV.finditer(code)]
            for m in SECRET_DESTRUCTURE.finditer(code):
                found += [(no, n) for n in SECRET_NAME.findall(m.group(1))]
        # A destructure wrapped over several lines: const {\n KEY,\n} = process.env
        joined, starts, pos = "", [], 0
        for no, code in lines:
            starts.append((pos, no))
            joined += code + "\n"
            pos += len(code) + 1
        for m in SECRET_DESTRUCTURE.finditer(joined):
            for n in SECRET_NAME.finditer(m.group(1)):
                at = m.start(1) + n.start()
                found.append((max(no for p, no in starts if p <= at), n.group(1)))
        head = (git_show(repo, diff.head, c.path) or "") if repo is not None else ""
        if head:
            # An added name inside a destructure whose other lines are unchanged.
            added_nos = {no for no, _ in lines}
            for m in SECRET_DESTRUCTURE.finditer(head):
                for n in SECRET_NAME.finditer(m.group(1)):
                    no = head.count("\n", 0, m.start(1) + n.start()) + 1
                    if no in added_nos:
                        found.append((no, n.group(1)))
        if not found:
            continue
        server_only = _server_only(head if head else "\n".join(t for _, t in c.added_lines))
        for no, name in dict.fromkeys(found):   # every distinct name, in order
            if name.startswith(PUBLIC_ENV):
                fails.append(f"{c.path}:{no} {name}: a public env value is built into the browser bundle")
            elif any_glob(c.path, SERVER_ONLY):
                review.append(f"{c.path}:{no} {name} read in a server route; the AI confirms no client file imports it")
            elif server_only:
                review.append(f"{c.path}:{no} {name} read in a module that imports server-only; the AI confirms it")
            else:
                fails.append(f"{c.path}:{no} {name} read outside a server route, where client code can reach it")
    out = []
    if fails:
        out.append(Result(["D2.5"], FAIL, "service-role or secret key read where the browser can get it", cap(fails),
                          escalate=True))
    if review:
        out.append(Result(["D2.5"], REVIEW, "service-role or secret key read in a server route", cap(review),
                          escalate=True))
    return out


def check_bundle(bundle_dir: Path | None, required: bool):
    if bundle_dir is None:
        return [Result(["D2.5"], BLOCKED if required else NA,
                       "client bundle not built, so the service-role check did not run" if required else
                       "no bundle given (local run)")]
    if not bundle_dir.is_dir():
        return [Result(["D2.5"], BLOCKED, f"client bundle folder missing: {bundle_dir}")]
    files = [p for p in bundle_dir.rglob("*") if p.is_file()]
    if not files:
        return [Result(["D2.5"], BLOCKED, "client bundle folder is empty, so the build did not produce it")]
    hits, unread = [], []
    for p in sorted(files):
        try:
            data = p.read_bytes()
        except OSError as e:
            unread.append(f"could not read {p.relative_to(bundle_dir)}: {e.strerror}")
            continue
        why = _service_secret(data)
        if why:
            hits.append(f"{p.relative_to(bundle_dir)}: {why}")
    if unread and not hits:
        return [Result(["D2.5"], BLOCKED, "part of the client bundle could not be read, so the check is incomplete",
                       cap(unread))]
    return [Result(["D2.5"], FAIL if hits else PASS,
                   "service-role key or name found in the client bundle" if hits else
                   "no service-role key, secret key or service-role name in the client bundle",
                   cap(hits))]


def check_sql_policies(diff: Diff):
    sql = [c for c in diff.changes if ext(c.path) == "sql" or path_matches(c.path, "supabase/**")]
    if not sql:
        return []
    review = []
    for c in sql:
        # A removed line (a dropped WITH CHECK, a narrowed USING) or an ALTER POLICY
        # changes a policy whose CREATE line may not be in the diff, so the code
        # cannot judge it: the reviewer reads the whole policy at head.
        for t in c.removed_lines:
            if t.strip() and not t.strip().startswith("--"):
                review.append(f"{c.path}: line removed, the AI reads the full statement at head: {' '.join(t.split())[:120]}")
        # Matched across the joined lines, so "alter\n  policy" split over two lines counts.
        text = "\n".join(t for _, t in c.added_lines)
        for m in re.finditer(r"\b(?:alter|drop)\s+policy\b|\b(?:disable|no\s+force)\s+row\s+level\s+security\b", text, re.I):
            no = c.added_lines[text.count("\n", 0, m.start())][0]
            line_start = text.rfind("\n", 0, m.start()) + 1
            stmt = text[line_start:text.find(";", m.start()) + 1 or len(text)]
            entry = f"{c.path}:{no} policy or RLS changed: {' '.join(stmt.split())[:120]}"
            if entry not in review:
                review.append(entry)
        for stmt in re.findall(r"create\s+policy[\s\S]*?;", text, re.IGNORECASE):
            low = stmt.lower()
            needs_check = re.search(r"\bfor\s+(insert|update|all)\b", low) or not re.search(r"\bfor\s+(select|delete)\b", low)
            if needs_check and "with check" not in low:
                review.append(f"{c.path}: policy without WITH CHECK: {' '.join(stmt.split())[:120]}")
    return [Result(["D2.5"], REVIEW if review else PASS,
                   "SQL changes for the AI to check" if review else
                   "SQL only added lines; any added policy carries WITH CHECK", cap(review))]


# --- J2 / L-012 layout patterns ----------------------------------------------------------
UI_PATTERNS = [
    ("J2.1", "flex-wrap: wrap", re.compile(r"flex-wrap\s*:\s*wrap|\bflex-wrap\b(?!-)")),
    ("J2.10", "title= (open owner question: does this ban bind bus-tracker?)", re.compile(r"\btitle=")),
    ("J2.11", "overflow hidden, auto or scroll", re.compile(r"overflow(?:-[xy])?\s*:\s*(?:hidden|auto|scroll)|\boverflow-(?:[xy]-)?(?:hidden|auto|scroll)\b")),
    ("L-012", "bare outline:none", re.compile(r"outline\s*:\s*(?:none|0)\b|\boutline-none\b")),
]


def check_ui_patterns(diff: Diff, j_loaded: bool):
    if not j_loaded:
        return [Result(["J2.1", "J2.10", "J2.11", "L-012"], NA, "J not loaded (no UI file changed)")]
    pred = lambda p: ext(p) in ("css", "scss", "tsx", "jsx", "html")
    hits: dict[str, list] = {}
    for c, no, text in added(diff, pred):
        for rid, name, rx in UI_PATTERNS:
            if rx.search(text):
                hits.setdefault(rid, []).append(f"{c.path}:{no} {name}")
    if not hits:
        return [Result(["J2.1", "J2.10", "J2.11", "L-012"], PASS, "no layout pattern hits in added UI lines")]
    return [Result([rid] + (["L-027"] if rid == "J2.11" else []), REVIEW, f"{len(v)} hits for the AI to judge", cap(v))
            for rid, v in sorted(hits.items())]


# --- D2.7 / G-006 / L-009 Z literals in tests ------------------------------------------------
Z_LITERAL = re.compile(r"\d(?:\.\d+)?Z['\"`]")


def check_z_literals(diff: Diff):
    if not any(is_test(c.path) for c in diff.changes):
        return [Result(["D2.7", "G-006", "L-009"], NA, "no test file changed")]
    hits = [f"{c.path}:{no}" for c, no, text in added(diff, is_test) if Z_LITERAL.search(text)]
    return [Result(["D2.7", "G-006", "L-009"], REVIEW if hits else PASS,
                   f"{len(hits)} UTC 'Z' literals in added test lines; the AI opens each fixture" if hits else
                   "no UTC 'Z' literal in added test lines", cap(hits))]


# --- S8 service worker -------------------------------------------------------------------------
def check_sw(diff: Diff):
    sw = [c for c in diff.changes if path_matches(c.path, "**/sw.js")]
    if not sw:
        return []
    hits = [f"{c.path}:{no}" for c in sw for no, t in c.added_lines
            if re.search(r"\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*\{\s*\}\s*\)", t)]
    return [Result(["S8"], REVIEW, "service worker changed; swallowed catch found" if hits else
                   "service worker changed; the AI checks fail-closed install", hits)]


# --- S7b / T11 / L-070 shared controls --------------------------------------------------------------
def check_shared_controls(repo: Path, diff: Diff):
    shared = [c for c in diff.changes if c.status != "D" and any_glob(c.path, SHARED_CONTROL_GLOBS)
              and ext(c.path) in ("ts", "tsx", "js", "jsx")]
    if not shared:
        return [Result(["S7b", "T11", "L-070"], NA, "no shared control changed")]
    ev = []
    for c in shared:
        stem = c.path.rsplit("/", 1)[-1].rsplit(".", 1)[0]
        proc = subprocess.run(["git", "grep", "-l", "-E", rf"""from\s+['"][^'"]*/{re.escape(stem)}['"]""",
                               diff.head, "--", "app", "src"], cwd=repo, capture_output=True)
        users = [l.split(":", 1)[1] for l in proc.stdout.decode().splitlines() if ":" in l]
        users = [u for u in users if u != c.path]
        listed = ", ".join(users[:40]) + (f", and {len(users) - 40} more (the AI finds them with git grep)"
                                         if len(users) > 40 else "")
        ev.append(f"{c.path}: imported by {len(users)} files" + (": " + listed if users else ""))
    return [Result(["S7b", "T11", "L-070"], REVIEW,
                   "shared control changed; the AI drives the same trigger on every importer", ev)]


# --- C3 harness guard ----------------------------------------------------------------------------
def check_harness(repo: Path, diff: Diff):
    out = []
    for c in diff.changes:
        if c.status == "D" or ext(c.path) not in ("js", "mjs", "cjs", "ts"):
            continue
        text = git_show(repo, diff.head, c.path) or ""
        if re.search(r"""from\s+['"]@?playwright|require\(['"]@?playwright""", text) and "routeWebSocket" not in text:
            out.append(f"{c.path}: uses Playwright but never blocks WebSockets (routeWebSocket)")
    if not out:
        return []
    return [Result(["C3"], REVIEW, "harness guard without a WebSocket block (Minor)", out)]


# --- G2 inventory -----------------------------------------------------------------------------------
def check_g2_inventory(repo: Path, diff: Diff):
    ev = []
    for c in diff.changes:
        if c.status == "D" or ext(c.path) not in ("ts", "tsx", "js", "jsx", "mjs", "html"):
            continue
        text = git_show(repo, diff.head, c.path) or ""
        counts = {k: len(re.findall(p, text)) for k, p in (
            ("requestAnimationFrame", r"requestAnimationFrame\("), ("setInterval", r"setInterval\("),
            ("setTimeout", r"setTimeout\("), ("keydown", r"""['"]keydown['"]"""))}
        if any(counts.values()):
            ev.append(f"{c.path}: " + ", ".join(f"{k} {v}" for k, v in counts.items() if v))
    return [Result(["G2"], INFO, "timers and key listeners in changed files (one G2 row each)" if ev else
                   "no timers or key listeners in changed files", cap(ev))]


# --- D1 learnings hint ------------------------------------------------------------------------------
LEARNING_HINTS = {  # an inferred map; the SOP copy has no Applies-to globs yet (open owner item)
    "storage and backup (L-007, L-015, L-049)": ["**/storage/**", "**/*sync*", "CLAUDE.md"],
    "MCP (L-003, L-004, L-060 to L-065)": ["**/mcp/**"],
    "pickers (L-066 to L-070)": SHARED_CONTROL_GLOBS,
    "test guards (L-026, L-029, L-033, L-041, L-043, L-056, L-059)": ["tests/**"],
    "resume and release (L-048, L-050, L-052, L-053, L-055)": ["**/sw.js", "**/last-page*", "docs/PUBLISH_NEXT.md"],
    "docs numbers (L-026, L-034/L-071, L-054)": ["docs/**", "**/*.md"],
    "Defect Log (L-019, L-021, L-023, L-024, L-027, L-040, L-044, L-058)": ["app/defect-log/**", "**/defects/**"],
    "Down Sheet and heat (L-042, L-045, L-047, L-057)": ["app/down-sheet/**", "**/down-sheet/**", "**/heat*"],
}


def check_learnings(diff: Diff, repo_name: str):
    if repo_name != "bus-tracker":
        return [Result(["D1"], INFO, f"no learnings hint map for {repo_name}")]
    ev = []
    for group, globs in LEARNING_HINTS.items():
        hit = [p for p in diff.paths if any_glob(p, globs)]
        if hit:
            ev.append(f"{group}: {', '.join(sorted(set(hit))[:4])}")
    return [Result(["D1", "B7"], INFO, "learnings to cite first (hint only; every bus-tracker learning stays loaded)",
                   ev or ["no hint matched; the AI still checks every learning"])]


# --- B1W walkthrough / P1 docs-only ------------------------------------------------------------------
BOUNDARY = ["**/storage/**", "**/*sync*", "**/mcp/**", "**/auth/**", "**/api/**", "**/cloud/**", "supabase/**"]


def check_walkthrough_and_docs(diff: Diff):
    src = [c.path for c in diff.changes if not is_doc(c.path) and not is_test(c.path)]
    boundary = [p for p in diff.paths if any_glob(p, BOUNDARY)]
    out = [Result(["B1W"], INFO, "walkthrough required" if (len(src) >= 2 or boundary) else "walkthrough not required",
                  [f"{len(src)} non-test source files"] + ([f"boundary crossed: {', '.join(boundary[:4])}"] if boundary else []))]
    if diff.changes and all(is_doc(c.path) for c in diff.changes):
        out.append(Result(["P1"], INFO, "docs-only PR: silent unless an H10 doc-claim row applies"))
    return out


# --- results from earlier workflow steps (A3, E2, S6) -------------------------------------------------
TSC_LINE = re.compile(r"^(?P<file>[^\s(][^(]*)\((?P<line>\d+),\d+\): error (?P<code>TS\d+): (?P<msg>.*)$")
TSC_GLOBAL = re.compile(r"^error (?P<code>TS\d+): (?P<msg>.*)$")  # config errors carry no file or line


def parse_tsc(text: str):
    errs = []
    for line in text.split("\n"):
        line = line.strip()
        m = TSC_LINE.match(line)
        if m:
            errs.append((m.group("file").replace("\\", "/"), int(m.group("line")), m.group("code"), m.group("msg")))
        elif (g := TSC_GLOBAL.match(line)):
            errs.append(("(no file)", 0, g.group("code"), g.group("msg")))
    return errs


def read_exit(results: Path, name: str):
    f = results / f"{name}.exit"
    if not f.exists():
        return None
    try:
        return int(f.read_text().strip() or "1")
    except ValueError:
        return 1


def check_step_results(diff: Diff, results: Path | None):
    if results is None:
        return [Result(["A3", "E2", "S6"], NA, "no step results given (local run); lint, tsc and second-time-zone tests not checked")]
    out = []
    steps = [
        ("install", ["A3"], "dependency install (npm ci)", FAIL),
        ("lint", ["A3", "E2"], "repo lint (npm run lint)", FAIL),
        ("build", ["A3"], "production build (npm run build)", FAIL),
        ("tests-chicago", ["S6", "E2", "G3.7"], "repo tests under TZ=America/Chicago", FAIL),
        ("checker-deps", ["E2m"], "hash-checked install of the checker's test dependency", BLOCKED),
        ("checker-tests", ["E2m"], "the checker's own unit tests", BLOCKED),
    ]
    for name, rules, label, bad in steps:
        code = read_exit(results, name)
        if code is None:
            out.append(Result(rules, BLOCKED, f"{label}: did not run (critical check not run)"))
        elif code != 0:
            tail = (results / f"{name}.log").read_text(errors="replace").split("\n")[-15:] if (results / f"{name}.log").exists() else []
            out.append(Result(rules, bad, f"{label}: exit {code}", tail))
        else:
            out.append(Result(rules, PASS, f"{label}: exit 0"))
    head_f, base_f = results / "tsc-head.log", results / "tsc-base.log"
    if not head_f.exists() or not base_f.exists():
        out.append(Result(["E2", "E3"], BLOCKED, "tsc on head and base did not both run"))
        return out
    head_errs, base_errs = parse_tsc(head_f.read_text(errors="replace")), parse_tsc(base_f.read_text(errors="replace"))
    # tsc exits 0 with no errors and 1 or 2 with errors it reported. Anything else, or a
    # non-zero exit with nothing parsed, means tsc itself did not run properly.
    for side, errs in (("head", head_errs), ("base", base_errs)):
        code = read_exit(results, f"tsc-{side}")
        if code is None or code not in (0, 1, 2) or (code != 0 and not errs) or (code == 0 and errs):
            tail = (results / f"tsc-{side}.log").read_text(errors="replace").split("\n")[-10:]
            out.append(Result(["E2", "E3"], BLOCKED,
                              f"tsc on {side} did not run properly (exit {code}, {len(errs)} errors parsed)", tail))
            return out
    added_at = {(c.path, no) for c in diff.changes for no, _ in c.added_lines}
    pool: dict[tuple, int] = {}
    for f, _, code, msg in base_errs:
        pool[(f, code, msg)] = pool.get((f, code, msg), 0) + 1
    new = []
    # An error on a line the PR added is new even when the base had the same error
    # elsewhere in the file: the PR may have fixed that one and written this one.
    # Errors on unchanged lines are matched to the base by file, code and message, so
    # an old error that only moved because lines were inserted above it stays baseline.
    for e in head_errs:
        k = (e[0], e[2], e[3])
        if (e[0], e[1]) in added_at:
            new.append(e)
        elif pool.get(k, 0) > 0:
            pool[k] -= 1
        else:
            new.append(e)
    changed_files = {c.path for c in diff.changes}
    in_diff = [e for e in new if (e[0], e[1]) in added_at]
    outside = [e for e in new if (e[0], e[1]) not in added_at]
    ev = [f"baseline (ignored, E3): {len(base_errs)} errors at the merge base, {len(head_errs)} at head"]
    ev += [f"new in changed lines: {f}:{l} {c} {m[:120]}" for f, l, c, m in in_diff]
    ev += [f"new outside the diff{' (changed file)' if f in changed_files else ''}: {f}:{l} {c} {m[:120]}"
           for f, l, c, m in outside]
    if new:
        out.append(Result(["E2", "E3", "E4"], REVIEW,
                          f"tsc: {len(in_diff)} new type errors in changed lines, {len(outside)} new elsewhere "
                          "(this repo has no type CI, so these are scanner hits for triage, not an automatic FAIL)", cap(ev)))
    else:
        out.append(Result(["E2", "E3"], PASS, "tsc: no new type errors versus the merge base", ev))
    return out


# ---------------------------------------------------------------------------
# Prior runs on this PR (T7 and the L trigger), read-only Actions API
# ---------------------------------------------------------------------------
def prior_runs(event: dict) -> str:
    """Return none, pass, fail or unknown for earlier runs of this workflow on older heads of this PR."""
    token, api = os.environ.get("GITHUB_TOKEN"), os.environ.get("GITHUB_API_URL", "https://api.github.com")
    wf_ref = os.environ.get("GITHUB_WORKFLOW_REF", "")
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    pr = event.get("pull_request") or {}
    if not (token and wf_ref and repo and pr):
        return "unknown"
    wf_file = wf_ref.split("@", 1)[0].rsplit("/", 1)[-1]
    head = pr.get("head") or {}
    url = (f"{api}/repos/{repo}/actions/workflows/{wf_file}/runs?event=pull_request&per_page=100"
           f"&branch={urllib.request.quote(head.get('ref', ''))}")
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}",
                                               "Accept": "application/vnd.github+json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.load(resp)
    except Exception:
        return "unknown"
    head_repo = (head.get("repo") or {}).get("full_name")
    number = pr.get("number")
    state, unsure = "none", False
    for run in data.get("workflow_runs", []):
        if run.get("head_sha") == head.get("sha") or run.get("status") != "completed":
            continue
        if head_repo and (run.get("head_repository") or {}).get("full_name") != head_repo:
            continue
        prs = [p.get("number") for p in run.get("pull_requests") or []]
        if prs and number not in prs:
            continue  # a run for another PR from the same branch
        if not prs:
            # GitHub leaves this empty for some runs (forks, closed PRs). It might be
            # this PR's, so a failure here makes the answer unknown, not none (T6).
            unsure = unsure or run.get("conclusion") == "failure"
            continue
        if run.get("conclusion") == "failure":
            return "fail"
        if run.get("conclusion") == "success":
            state = "pass"
    return "unknown" if unsure else state


# ---------------------------------------------------------------------------
# Summary for the AI reviewer
# ---------------------------------------------------------------------------
NA_ROW_IDS = (["H0", "H-A", "H-B", "H-C", "H-D", "H-E", "H-F", "H-G", "H-H", "H-J", "H10"] +
              [f"S{i}" for i in range(1, 12)] + ["S7b"] + [f"K{i}" for i in range(1, 14)])
UNRUN_SCANNERS = ["semgrep (p/default, p/typescript, p/secrets, p/github-actions)", "gitleaks", "trufflehog",
                  "osv-scanner", "zizmor", "shellcheck", "bandit", "htmlhint", "mypy/pyright"]


def build_summary(route: Route, results: list, rules: list, diff: Diff | None, patch_sha: str, repo: str, request: str):
    loaded = set(route.modules)
    by_id = {r["id"]: r for r in rules}
    fired = {n for n, _ in route.triggers}
    # L and M are loaded at full for reference, but their steps (re-checking prior
    # findings, a deploy run) only apply when their trigger fired.
    inactive = {m for m in loaded if ("L-regate" in m and "L-regate" not in fired)
                or ("M-deploy-gate" in m and "M-deploy-gate" not in fired)}
    todo = [r for r in rules if r["module"] in loaded and r["module"] not in inactive
            and (r["bucket"] in ("JUDGMENT", "MIXED") or (r["bucket"] == "CODE" and r["built"] != "Y"))]
    na_rows = [f"{rid}: N/A, not loaded (router: tier={route.tier}, module {by_id[rid]['module']} not loaded); "
               "confirmed from diff: <AI to fill>" for rid in NA_ROW_IDS if rid in by_id and by_id[rid]["module"] not in loaded]
    worst = min((ORDER[r.status] for r in results), default=ORDER[PASS])
    code_verdict = {0: FAIL, 1: BLOCKED}.get(worst, "PASS (code half only)")
    scope = (f"Reviewed patch `{patch_sha}` ({len(diff.changes)} files, +{diff.added_total}/-{diff.removed_total}) "
             f"on base `{diff.merge_base}`." if diff else "Diff could not be read.")
    md = [f"# SD-QG code checks: {code_verdict}", "",
          f"**Tier:** {route.tier} · **Request:** {show_request(request)} · **Repo:** {repo}", "",
          "This is the code half of the SD-QG gate. It cannot PASS a PR by itself: every JUDGMENT and MIXED rule "
          "listed below still needs the AI reviewer (A3: untested is not passed).", "",
          "## Code results", "", "| Rule | Result | What the code saw |", "| --- | --- | --- |"]
    for r in sorted(results, key=lambda r: ORDER[r.status]):
        md.append(f"| {'/'.join(r.rules)} | {r.status} | {redact(r.title).replace('|', '/')} |")
    md += ["", "<details><summary>Evidence</summary>", ""]
    for r in sorted(results, key=lambda r: ORDER[r.status]):
        if r.evidence:
            md.append(f"**{r.line()}**")
            md += [f"- {for_md(e)}" for e in r.evidence]
            md.append("")
    md += ["</details>", "", "## Tier (T1)", ""]
    md += [f"- fired: {for_md(f)}" for f in route.fired[:40]] or ["- nothing in full_if fired"]
    md += [f"- not light because: {for_md(m)}" for m in route.light_misses[:20]]
    md += [f"- escalated to full (T5): {for_md(e)}" for e in route.escalations]
    md += [f"- trigger: {n} ({for_md(why)})" for n, why in route.triggers]
    md += ["", "Modules to load, in order: " + ", ".join(f"`{m}`" for m in route.modules), ""]
    if inactive:
        md += ["Loaded for reference only, no steps to do (trigger did not fire): " +
               ", ".join(f"`{m}`" for m in sorted(inactive)), ""]
    md += [
           f"## For the AI reviewer: {len(todo)} rules to do at this tier", ""]
    for mod in route.modules:
        rows = [r for r in todo if r["module"] == mod]
        if rows:
            md.append(f"<details><summary>{mod} ({len(rows)})</summary>\n")
            md += [f"- **{r['id']}** ({'CODE, not built yet: check by hand' if r['bucket'] == 'CODE' else r['bucket']}): "
                   f"{r['reason']}" for r in rows]
            md.append("\n</details>")
    md += ["", "## T3 N/A rows (modules not loaded)", ""] + ([f"- {x}" for x in na_rows] or ["- none: every H, S and K module is loaded"])
    md += ["", "## Scope line (O2)", "", scope + " Not covered: scanners not run: " + ", ".join(UNRUN_SCANNERS) +
           "; browser, layout and device checks; every JUDGMENT rule above.", ""]
    footer = {
        "verdict": code_verdict, "tier": route.tier, "modules": route.modules,
        "patch_sha256": patch_sha, "head": diff.head if diff else None, "base": diff.merge_base if diff else None,
        "static_scan": {r.line(): r.status for r in results if set(r.rules) & {"E2", "E3", "E4", "SEC2", "SEC3", "SEC5", "SEC6", "SEC7"}},
        "premerge_checks": {pm: next((r.status for r in results if pm in r.rules), "not run") for pm in
                            ("PM1", "PM2", "PM3", "PM4", "PM5", "PM6")},
        "scope_not_covered": UNRUN_SCANNERS,
        "results": [{"rules": r.rules, "status": r.status, "title": redact(r.title),
                     "evidence": [redact(e) for e in r.evidence]} for r in results],
        "ai_todo": [r["id"] for r in todo], "na_rows": na_rows,
    }
    footer["premerge_checks"]["PM5"] = "owed by the AI or agent run (needs a stubbed browser run)"
    return "\n".join(md) + "\n", footer, code_verdict


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
REPO_NAMES = {"bus-tracker": "bus-tracker", "keydenza": "KEYDENZA", "tradenificent": "tradenificent"}
LABEL_REQUEST = [("sdqg:deploy", "deploy"), ("sdqg:last-gate", "last_gate"), ("sdqg:regate", "regate")]


def run(args) -> int:
    repo_dir = Path(args.repo_dir).resolve()
    cfg, manifest = load_yaml(ROUTER_FILE), load_yaml(MANIFEST_FILE)
    rules = json.loads(RULES_FILE.read_text(encoding="utf-8"))["rules"]

    event = json.loads(Path(args.event).read_text(encoding="utf-8")) if args.event else {}
    pr = event.get("pull_request") or {}
    base = args.base or (pr.get("base") or {}).get("sha")
    head = args.head or (pr.get("head") or {}).get("sha")
    base_tip = (pr.get("base") or {}).get("sha") or base
    labels = [l.get("name", "") for l in pr.get("labels", [])] + (args.label or [])
    body = pr.get("body") or ""
    repo_name = args.repo or REPO_NAMES.get(((event.get("repository") or {}).get("name") or repo_dir.name).lower(), "other")
    public = (not (event.get("repository") or {}).get("private", True)) if event else args.public
    # Labels add requests to the base one and never replace it, so a label can only
    # raise the bar (A2, T4): sdqg:regate keeps P-github-review and adds L-regate.
    request = frozenset({args.request or "routine_pr"} | {req for lab, req in LABEL_REQUEST if lab in labels})
    escalate = "sdqg:escalate-full" in labels
    prior = args.prior or (prior_runs(event) if event else "unknown")

    results: list[Result] = []
    if args.checker_from_pr:
        results.append(Result(["A2", "B3"], REVIEW,
                              "this run used the checker from the PR itself, because the base branch has none yet; "
                              "a PR can change its own gate, so the reviewer reads tools/sdqg in the diff"))
    try:
        diff = collect_diff(repo_dir, base, head)
    except RouterError as e:
        diff = None
        results.append(Result(["T6", "B3"], BLOCKED, f"diff could not be read: {e}"))
    r = route(diff, cfg, manifest, repo_name, request, prior, escalate)
    patch_sha = ""
    if diff is not None:
        idr, patch_sha = check_identity(diff, body)
        results.append(idr)
        if diff.unscanned:
            results.append(Result(["T6", "E2m"], BLOCKED,
                                  "part of the diff could not be read line by line, so the scanners did not see it",
                                  cap(diff.unscanned)))
        j_loaded = any("J-layout" in m for m in r.modules)
        gate = [c.path for c in diff.changes if any(path_matches(p, g) for p in (c.path, c.old_path or c.path)
                                                     for g in (".github/workflows/sdqg.yml", "tools/sdqg/**"))]
        if gate and not args.checker_from_pr:
            results.append(Result(["A2", "B3"], REVIEW,
                                  "this PR changes the gate itself; the checker came from the base branch, but the "
                                  "workflow that ran it came from the PR, so a code owner reads this part of the diff",
                                  cap(gate)))
        checks = [
            lambda: [check_apply(repo_dir, diff, base_tip)],
            lambda: check_secrets(diff),
            lambda: check_security_patterns(diff),
            lambda: check_workflows(repo_dir, diff, public),
            lambda: check_pm1(diff, repo_dir), lambda: check_pm3(diff, repo_dir), lambda: check_pm4(diff),
            lambda: check_deps(repo_dir, diff),
            lambda: check_storage_keys(repo_dir, diff),
            lambda: check_bundle(Path(args.bundle_dir) if args.bundle_dir else None, bool(args.results_dir)),
            lambda: check_service_env(diff, repo_dir),
            lambda: check_sql_policies(diff),
            lambda: check_ui_patterns(diff, j_loaded),
            lambda: check_z_literals(diff), lambda: check_sw(diff),
            lambda: check_shared_controls(repo_dir, diff), lambda: check_harness(repo_dir, diff),
            lambda: check_g2_inventory(repo_dir, diff), lambda: check_learnings(diff, repo_name),
            lambda: check_walkthrough_and_docs(diff),
            lambda: check_step_results(diff, Path(args.results_dir) if args.results_dir else None),
        ]
        for chk in checks:
            try:
                results.extend(chk())
            except Exception as e:  # a check that crashes must not pass silently (E2)
                results.append(Result(["E2m"], BLOCKED, f"a check could not run: {type(e).__name__}: {e}"))
        reasons = [r_.line() for r_ in results if r_.escalate]
        r = escalate_to_full(r, diff, cfg, manifest, repo_name, request, prior, reasons)
        if not j_loaded and any("J-layout" in m for m in r.modules):  # escalation loaded J: run its code part now
            results = [x for x in results if not (x.status == NA and "J2.1" in x.rules)]
            try:
                results.extend(check_ui_patterns(diff, True))
            except Exception as e:
                results.append(Result(["E2m"], BLOCKED, f"a check could not run: {type(e).__name__}: {e}"))
    results.insert(0, Result(["T1", "T2"], INFO, f"tier {r.tier}", r.fired[:10] + r.light_misses[:5]))

    md, footer, verdict = build_summary(r, results, rules, diff, patch_sha, repo_name, request)
    for res in sorted(results, key=lambda x: ORDER[x.status]):
        print(for_log(res.line()))
        for e in res.evidence[:MAX_EVIDENCE]:
            print(f"    {for_log(e)}")
    print(f"\nTIER {r.tier} | modules {len(r.modules)} | AI rules to do {len(footer['ai_todo'])} | code verdict {verdict}")
    out = Path(args.out_dir) if args.out_dir else None
    if out:
        out.mkdir(parents=True, exist_ok=True)
        (out / "sdqg-summary.md").write_text(md, encoding="utf-8")
        (out / "sdqg-result.json").write_text(json.dumps(footer, indent=1) + "\n", encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as fh:
            fh.write(md)
    return 1 if verdict in (FAIL, BLOCKED) else 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--repo-dir", default=".")
    ap.add_argument("--event", help="path to the GitHub event JSON (pull_request)")
    ap.add_argument("--base", help="base commit (default: from the event)")
    ap.add_argument("--head", help="head commit (default: from the event)")
    ap.add_argument("--repo", help="router repo name: bus-tracker, KEYDENZA, tradenificent or other")
    ap.add_argument("--request", choices=["gate", "regate", "deploy", "last_gate", "routine_pr", "direct_push"])
    ap.add_argument("--label", action="append", help="add a PR label (for local runs)")
    ap.add_argument("--prior", choices=["none", "pass", "fail", "unknown"], help="earlier runs on this PR")
    ap.add_argument("--public", action="store_true", help="repo is public (local runs)")
    ap.add_argument("--results-dir", help="folder with *.exit, *.log and tsc logs from earlier workflow steps")
    ap.add_argument("--bundle-dir", help="built client bundle to scan for service-role names")
    ap.add_argument("--out-dir", help="where to write sdqg-summary.md and sdqg-result.json")
    ap.add_argument("--checker-from-pr", action="store_true",
                    help="this checker came from the PR itself (the base branch has none yet)")
    args = ap.parse_args(argv)
    if not args.event and not (args.base and args.head):
        ap.error("give --event, or --base and --head")
    return run(args)


if __name__ == "__main__":
    sys.exit(main())
