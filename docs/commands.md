# Commands

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

| Command | Purpose |
|---|---|
| `node nissya.mjs statut` | available workers, estimated remaining daily quota, measured success rates, effective profile order |
| `node nissya.mjs banc [--via a,b] [--taches t1,t2] [--agents]` | short tasks checked locally, without cache: `calcul`, `json`, `code` (run in `node:vm`, one second at most), `erreur` (first error in a log), `relecture` (line of a bug in a diff); `--agents`: each agent runs an `agir` in a temporary folder (create `somme.mjs`, criterion `node -e`); workers run in parallel; one line per worker (successes, average duration, failed tasks); latest result per worker and task in `journal/banc.json` |
| `node nissya.mjs sonder [--via a,b] [--delai s]` | a neutral question to each configured text worker, without cache: one line each, ok or error, and duration (validates all keys at once) |
| `node nissya.mjs agir --brief b.md [--dans <dossier>] --critere "<cmd>" [--essais 2]` | a free agent edits the folder; the criterion decides success |
| `node nissya.mjs meilleur --brief b.md --dans <dépôt> --critere "<cmd>" [--n 3]` | N agents in parallel, each in a worktree; the diff of the first one that passes the criterion is applied |
| `node nissya.mjs texte "question" --fichier a.md [--sortie r.md]` | text answer: large documents, translations; `--fichier -` reads standard input |
| `node nissya.mjs resumer <fichier \| -> [--consigne "…"]` | log or long output in 15 lines: final state, errors with their lines, failing tests |
| `node nissya.mjs lancer [--delai s] [--lignes n] [--resumer] [--brut] -- <commande…>` | runs the command (a single argument is a shell line; several arguments are passed as they are, each one quoted for the shell), keeps its full output in the log and shows only the exit code, the duration and, depending on the command, a filter (tests, builds, installs, git, listings, JSON: see [Output filters](output-filters.md)) or the error lines and the last 15 lines (or the whole output if it fits in 40 lines); `--resumer`: a summary by a worker instead of the errors; `--brut`: whole output; exit code = the command's own |
| `node nissya.mjs crochet installer \| retirer \| etat ["commande"] --reglages <fichier>` | `PreToolUse` hook for the orchestrator: allowlisted tests, builds, linters and installs go through `lancer`, with no model call; you specify the agent's settings file (see [Hook](../README.md#hook)) |
| `node nissya.mjs relire [--dans <dépôt>] [--base <ref>]` | diff and untracked files: doubtful points as `fichier:ligne — problème`, otherwise « RAS » |
| `node nissya.mjs carte <dossier> [--sortie carte.md]` | project map in 200 lines at most |
| `node nissya.mjs hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n]`, `hote retirer <nom>`, `hote etat` | ephemeral GPU host: an OpenAI-compatible endpoint (a notebook server behind a tunnel, see [GPU hosts](gpu-hosts.md)), placed last in the text, resumer and carte profiles |
| `node nissya.mjs manuel "tâche" [--fichier f]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f]`, `manuel --reprendre`, `manuel --stdin` | semi-manual relay for free web chats and apps without an API: the `texte` prompt is copied to the clipboard, you paste it into the chat of your choice and copy the answer, which nissya picks up (see [Manual relay](manual-relay.md)) |
| `node nissya.mjs video <url YouTube publique \| fichier> "question"` | Gemini watches the video (local file up to 2 GB) |
| `node nissya.mjs brief nouveau [code\|doc\|essais]` | brief template in `brief.md`, without overwriting |
| `node nissya.mjs file ajouter <commande…>`, `file executer`, `file etat`, `file relancer <id>` | queue of nissya commands, run one at a time; the options of the queued command are kept (`file ajouter lancer -- npm test`) |
| `node nissya.mjs pause [--duree 2h] [--via a,b]`, `reprendre` | suspends or restores calls to workers (all of them, or those in `--via`); exit code 5 during the pause |
| `node nissya.mjs decisions [--tout]`, `decisions clore <id>` | pending decisions: an agent stopped at its question |
| `node nissya.mjs repondre <id> <choix\|texte> [--attendre]` | resumes the agent with the answer |
| `node nissya.mjs reveiller [--encore] [--dans dossier]` | opens the supervising agent in a terminal, only if decisions are pending |
| `node nissya.mjs tableau [--port 4321]` | local dashboard, including decisions and pause; writes protected by a token |
| `node nissya.mjs journal [n]` | latest delegations, today's count |
| `node nissya.mjs competence <dossier des compétences>` | installs the `deleguer` skill in the orchestrator's skills folder (path: see [Installation](../README.md#installation)) |

`node nissya.mjs aide` lists all commands; an unknown option or an option without a value is rejected (exit code 1), as is an unreadable or negative numeric value (`--delai 30s`, `--essais`, `--lignes`, `--n`, `--delai-critere`).

Options: `--via a,b` (forced workers), `--discret` (only those that do not train on the data), `--sans-cache`, `--sortie f`.

Exit codes: 0 success, 1 error, 2 criterion failed, 3 decision required (see [Pause and decisions](pause-and-decisions.md)), 4 no worker available, 5 global pause (wait for `reprendre`, do not work around it).
