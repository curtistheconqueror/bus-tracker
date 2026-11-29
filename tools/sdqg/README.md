# SD-QG code checks

The SD-QG review SOP has two kinds of rule:

- **Code rules**, which a script can check exactly the same way every time:
  is there a live-looking key in the diff, did a storage key disappear, does
  the client bundle name the service role, did lint pass.
- **Judgment rules**, which need someone (a person or an AI reviewer) to read
  the change and decide: is this the right fix, does the layout hold at 390px,
  does the doc claim match what the code does.

This folder is the **code half**. It runs on every pull request as the
`SD-QG code checks` workflow (`.github/workflows/sdqg.yml`).

## What it does on a PR

1. **Reads the diff** between the PR's head and where it branched from main.
2. **Picks the review tier**, light, standard or full, using
   `sop/tier-router.yaml`. For example: a small change to a plain doc is light;
   anything that touches storage, auth, payments, workflows or more than 400
   lines is full.
3. **Runs every code check** and prints one line per rule ID:

   | Result | Meaning |
   | --- | --- |
   | `FAIL` | A hard rule was broken. The check goes red. |
   | `BLOCKED` | A check that has to run could not run. The check goes red. |
   | `REVIEW` | Something a script can spot but not judge. Handed to the reviewer. |
   | `PASS` | Checked, and fine. |
   | `N/A` | The rule does not apply to this diff. |
   | `INFO` | Notes for the reviewer, such as the tier and why. |

4. **Writes a summary** (the `SD-QG code checks` job's section of the run's
   Summary tab, and `sdqg-summary.md` in the `sdqg-summary-<head sha>` artifact) listing the tier, the SOP modules to load, and every
   judgment rule that still applies at that tier. That list is the AI
   reviewer's to-do list. Read it only from those two places: the `gates` job
   runs the PR's code, so anything shown under it is the PR's to write.

A green run means only that the code half found nothing. **It is never a pass
on its own**, and the workflow never approves or merges anything.

## Why there are two jobs

A PR's own code runs during `npm ci`, lint, build and the tests, and that code
could edit the checker or its results. So:

- **gates** runs the PR's lint, build, tests and type check and saves only the
  exit codes and logs. Those results are as trustworthy as the PR's own
  scripts, the same as `ci.yml`.
- **check** runs on a fresh machine where no PR code runs, and it takes the
  checker and its rules from the **base branch**, not from the PR. A PR that
  changes `tools/sdqg/` is judged by the checker already on main, and the
  change itself routes to the full tier.

The one exception is the PR that first adds the checker: main has none yet, so
that run uses the PR's own copy, without the token, and says so as a `REVIEW`
line.

One gap the two jobs cannot close: GitHub runs a `pull_request` workflow from
the PR's own copy of `.github/workflows/sdqg.yml`. A PR that edits that file
can change how, or whether, the base checker runs, and still get a green
`SD-QG code checks`. Nothing in this repo enforces otherwise today. When the
base checker does run on such a PR, it routes to full and adds a `REVIEW` line
saying the gate itself changed, but a PR that rewrites the `check` job can skip
that too. So a reviewer reads every change to `.github/workflows/sdqg.yml` and
`tools/sdqg/` by hand. Closing the gap needs a repo setting: a branch rule on
`main` that requires the `SD-QG code checks` status and a code owner review for
those two paths, or moving the deciding check to a workflow the PR cannot edit.

## Where the SOP module text lives

The summary names SOP modules such as `core/00-tiering-rules.md` and
`repo/Q2-bus-tracker.md`. Their full text is not in this repository: this repo
is public, and the SOP is kept in the owner's private SD-QG pack, version
v2026-11-20. `sop/` here holds only the two files the code needs (the router
and the manifest), and `rules.json` holds a one-line reason per rule. A
reviewer who needs a module's full text asks the repo owner for that version
of the pack.

## Labels

Labels can only make the review stricter, never lighter:

| Label | Effect |
| --- | --- |
| `sdqg:deploy` | Treated as a deploy gate (full tier, M module) |
| `sdqg:last-gate` | Treated as the last gate before merge (full tier) |
| `sdqg:regate` | Treated as a re-gate (loads the L module) |
| `sdqg:escalate-full` | Forces the full tier |

## Running it yourself

```
python3 -m pip install pyyaml==6.0.3
python3 tools/sdqg/sdqg_check.py --base origin/main --head HEAD --prior none
python3 -m unittest discover -s tools/sdqg/tests -v
```

Locally it skips the checks that need the workflow's earlier steps (lint,
build, the Chicago-time tests, tsc and the bundle scan) and says so with `N/A`.

## When it goes red: reading a failure

Open the failed run and look at the lines that start with a rule ID and
`FAIL` or `BLOCKED`. Each one is followed by its evidence, usually
`file:line` and what was seen. Some examples:

- `PM2/SEC5/E4 FAIL ... rule aws-access-key fingerprint 1a2b...` — a
  key-shaped value was added. The value itself is never printed. Remove it,
  and if it was ever real, revoke it.
- `D2.6 FAIL storage key removed or renamed` — a `pace-...-v1` key that was in
  the code at the base is gone. Keys are never renamed; add a new one, or mark
  the old one `NO LONGER READ` in `CLAUDE.md` if it really is retired.
- `L-049 FAIL new storage key missing from CLAUDE.md` — add the key to the list
  in `CLAUDE.md`.
- `A3/E2 FAIL repo lint: exit 1` — the last lines of the lint output are under
  it; the full log is in the run's artifact.
- `S6 BLOCKED ... did not run` — an earlier step crashed before it could
  record a result. Look at that step's log in the run.

## Files

| File | What it is |
| --- | --- |
| `sdqg_check.py` | The checker |
| `sop/tier-router.yaml` | The tier rules, copied from the SOP. Lines marked "bus-tracker copy" are stricter than the SOP's, and the risk paths that name files in the private trading repo are left out, because this repo is public and none of them can match a file here |
| `sop/manifest.yaml` | Which SOP modules each tier and trigger loads |
| `rules.json` | Every SOP rule ID, sorted as CODE, MIXED, JUDGMENT or INFO, with a one-line reason |
| `requirements.txt` | The one dependency, pinned by hash |
| `tests/` | Unit tests that build small throwaway git repos and run the checker on them |

When the SOP changes, update `sop/` and `rules.json` together, and run the tests.
