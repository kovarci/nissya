---
name: deleguer
description: Delegate to free models (OpenCode, Codex, Gemini, Groq…) through nissya: closed-scope mechanical slices with a verifiable check, try-until-it-passes loops (tests, builds, a proof that must go through), summaries of long logs, diff review, project maps, large documents, YouTube videos. Prefer it over a subagent for these tasks; keep your own quota for design and decisions.
---

# Delegating with nissya

You stay in charge: you split the work, write the brief, verify and decide. nissya puts free models to work.

1. `node <NISSYA>/nissya.mjs statut`: who is available. No agent `ok`: use the `mecanique` subagent as before.
2. Delegate: closed-scope slices whose success is verified by a command; reading, summarizing or reviewing large texts; videos; repeated attempts. Keep: design, decisions, the final critical review, anything that touches secrets.
3. Confidentiality: most free offers train on the data or say nothing about it. For a project marked confidential, add `--discret` (only workers that do not train), otherwise keep the task. Never put a `.env`, key or credential in a brief.
4. Code: `node <NISSYA>/nissya.mjs brief nouveau code` writes a template (goal, allowed files, check, prohibitions, context). Then, in a worktree or a clean git tree:
   `node <NISSYA>/nissya.mjs agir --brief brief.md --dans <dossier> --critere "<commande>" --essais 2`
   Exit code 0: check passed. 2: failure. 3: decision required: the question is in the inbox (`node <NISSYA>/nissya.mjs decisions`); settle it if the choice is technical, then `repondre <id> <choix|texte>` restarts the agent with the answer (resuming its session or with a new brief; do not restart it by hand). 4: no worker. 5: global pause (`pause`): do not work around it, not through a paid subagent either; wait for `reprendre`.
   Hard slice: `meilleur` (same options, `--n 3`) runs several agents in parallel and applies the diff of the first one that passes the check.
5. Always verify: `git diff --stat`, rerun the check yourself, read the diff of sensitive files. A free model is wrong more often than you are.
6. Read less: before reading a long text yourself, use the tool that shrinks it.
   - A command that may produce long output (tests, build, install, linter): `node <NISSYA>/nissya.mjs lancer -- <commande>`. No model call: only the exit code (the command's), the duration and, depending on the command, a filter (tests: failures and summary; build and lint: grouped diagnostics; install; `git status`, `git diff`, `git log`; listings; compacted JSON) or the error lines and the last 15 lines are shown (the whole output if it fits in 40 lines); the full output stays in the log, and the last line says how many lines are missing. `--brut` gives the whole output; `--resumer` adds a summary from a worker.
   - A log or output already on disk, over a hundred lines or so: `node <NISSYA>/nissya.mjs resumer build.log` (15 lines: final state, errors with their lines).
   - A diff to review: `relire --dans <dépôt>` lists doubtful spots as `fichier:ligne — problème`, or « RAS ». It is a first pass before your own review, not a replacement.
   - An unknown project: `carte <dossier> --sortie carte.md` (200 lines at most), instead of browsing the files.
   - Read it yourself, without a summary, when the exact detail matters (a proof goal, an error to understand word for word): the full log file is there for that; when the output is short; when the content is confidential (`resumer`, `relire`, `carte` send the text to a free model: use `--discret`, otherwise read it yourself).
   - Do not pass through `lancer` a command that does not return (server, `watch`): it would only be stopped after `--delai` (1800 s by default).
   - `resumer`, `relire` and `carte` return 4 without a worker and 5 during a pause: then read it yourself (`tail -n 80`, search for error lines), without a paid subagent.
   - If the hook is installed (`crochet etat`), the usual tests, builds and installs already go through `lancer`: the header « sortie complète : <fichier> » shows where to read the detail; `NISSYA_BRUT=1 <commande>` runs it raw (and `git status`, `git diff`, `git log`, `ls` go through it too: reread the full output if a compact diff is not enough).
7. Text: `node <NISSYA>/nissya.mjs texte "question" --fichier a.md --fichier b.txt --sortie reponse.md`
   For a rare, heavy or long-context task, when a web chat or a free app without an API is available: `node <NISSYA>/nissya.mjs manuel "question" --fichier a.md --site gemini [--verifier "<commande>"]` copies the prompt to the clipboard; the user pastes it into the chat and copies the answer, which nissya returns (10-minute wait, `--attendre s`; if it times out: `manuel --reprendre`; `--stdin` without a clipboard). A human must be at the screen: one grouped request only, never in a loop or in `file`, never with a secret (the safeguard refuses, exit code 1). Exit code 2: the `--verifier` check failed (the command receives the path of the answer in `NISSYA_REPONSE`); 5: global pause. As soon as an API worker is available, prefer `texte`.
8. Video: `node <NISSYA>/nissya.mjs video "https://www.youtube.com/watch?v=…" "Résume et liste les outils cités"`; a local video works too (`video fichier.mp4 "question"`, 2 GB at most: above 18 MB it is uploaded to the Gemini API, then deleted).
9. Long series: `file ajouter <commande nissya…>` for each task, then `file executer` in the background; `file etat` to follow progress. An `interrompue` task (runner stopped midway) is never restarted on its own: check its folder, then `file relancer <id>`.
10. The full output is in the nissya log; read only what you need. `journal` shows today's usage; `tableau` serves the local dashboard.
