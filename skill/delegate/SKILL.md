---
name: delegate
description: Delegate to free models (OpenCode, Codex, Gemini, Groq…) through nissya: closed-scope mechanical slices with a verifiable check, try-until-it-passes loops (tests, builds, a proof that must go through), summaries of long logs, diff review, project maps, large documents, YouTube videos. Prefer it over a subagent for these tasks; keep your own quota for design and decisions.
---

# Delegating with nissya

You stay in charge: you split the work, write the brief, verify and decide. nissya puts free models to work.

1. `node <NISSYA>/nissya.mjs status`: who is available. No agent `ok`: use your mechanical-tasks subagent as before.
2. Delegate: closed-scope slices whose success is verified by a command; reading, summarizing or reviewing large texts; videos; repeated attempts. Keep: design, decisions, the final critical review, anything that touches secrets.
3. Confidentiality: most free offers train on the data or say nothing about it. For a project marked confidential, add `--private` (only workers that do not train), otherwise keep the task. Never put a `.env`, key or credential in a brief.
4. Code: `node <NISSYA>/nissya.mjs brief new code` writes a template (goal, allowed files, check, prohibitions, context). Then, in a worktree or a clean git tree:
   `node <NISSYA>/nissya.mjs act --brief brief.md --in <folder> --check "<command>" --tries 2`
   Exit code 0: check passed. 2: failure. 3: decision required: the question is in the inbox (`node <NISSYA>/nissya.mjs decisions`); settle it if the choice is technical, then `answer <id> <choice|text>` restarts the agent with the answer (resuming its session or with a new brief; do not restart it by hand). 4: no worker. 5: global pause (`pause`): do not work around it, not through a paid subagent either; wait for `reprendre`.
   Hard slice: `best` (same options, `--n 3`) runs several agents in parallel and applies the diff of the first one that passes the check.
5. Always verify: `git diff --stat`, rerun the check yourself, read the diff of sensitive files. A free model is wrong more often than you are.
6. Read less: before reading a long text yourself, use the tool that shrinks it.
   - A command that may produce long output (tests, build, install, linter): `node <NISSYA>/nissya.mjs run -- <command>`. No model call: only the exit code (the command's), the duration and, depending on the command, a filter (tests: failures and summary; build and lint: grouped diagnostics; install; `git status`, `git diff`, `git log`; listings; compacted JSON) or the error lines and the last 15 lines are shown (the whole output if it fits in 40 lines); the full output stays in the log, and the last line says how many lines are missing. `--raw` gives the whole output; `--summarize` adds a summary from a worker.
   - A log or output already on disk, over a hundred lines or so: `node <NISSYA>/nissya.mjs summarize build.log` (15 lines: final state, errors with their lines).
   - A diff to review: `review --in <repo>` lists doubtful spots as `file:line — problem`, or "NOTHING". It is a first pass before your own review, not a replacement.
   - An unknown project: `map <folder> --out map.md` (200 lines at most), instead of browsing the files.
   - Read it yourself, without a summary, when the exact detail matters (a proof goal, an error to understand word for word): the full log file is there for that; when the output is short; when the content is confidential (`summarize`, `review`, `map` send the text to a free model: use `--private`, otherwise read it yourself).
   - Do not pass through `run` a command that does not return (server, `watch`): it would only be stopped after `--timeout` (1800 s by default).
   - `summarize`, `review` and `map` return 4 without a worker and 5 during a pause: then read it yourself (`tail -n 80`, search for error lines), without a paid subagent.
   - If the hook is installed (`hook status`), the usual tests, builds and installs already go through `run`: the header "full output: <file>" shows where to read the detail; `NISSYA_BRUT=1 <command>` runs it raw (and `git status`, `git diff`, `git log`, `ls` go through it too: reread the full output if a compact diff is not enough).
7. Text: `node <NISSYA>/nissya.mjs text "question" --file a.md --file b.txt --out reponse.md`
   For a rare, heavy or long-context task, when a web chat or a free app without an API is available: `node <NISSYA>/nissya.mjs manual "question" --file a.md --site gemini [--verify "<command>"]` copies the prompt to the clipboard; the user pastes it into the chat and copies the answer, which nissya returns (10-minute wait, `--wait s`; if it times out: `manuel --resume`; `--stdin` without a clipboard). A human must be at the screen: one grouped request only, never in a loop or in `queue`, never with a secret (the safeguard refuses, exit code 1). Exit code 2: the `--verify` check failed (the command receives the path of the answer in `NISSYA_REPONSE`); 5: global pause. As soon as an API worker is available, prefer `texte`.
8. Video: `node <NISSYA>/nissya.mjs video "https://www.youtube.com/watch?v=…" "Summarize and list the tools mentioned"`; a local video works too (`video fichier.mp4 "question"`, 2 GB at most: above 18 MB it is uploaded to the Gemini API, then deleted).
9. Long series: `queue add <nissya command…>` for each task, then `queue run` in the background; `queue status` to follow progress. An `interrompue` task (runner stopped midway) is never restarted on its own: check its folder, then `queue retry <id>`.
10. The full output is in the nissya log; read only what you need. `log` shows today's usage; `dashboard` serves the local dashboard.
