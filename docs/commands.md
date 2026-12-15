# Commands

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

| Command | Purpose |
|---|---|
| `node nissya.mjs status` | available workers, estimated remaining daily quota, measured success rates, effective profile order |
| `node nissya.mjs bench [--via a,b] [--tasks t1,t2] [--agents]` | short tasks checked locally, without cache: `calcul`, `json`, `code` (run in `node:vm`, one second at most), `erreur` (first error in a log), `relecture` (line of a bug in a diff); `--agents`: each agent runs an `act` in a temporary folder (create `somme.mjs`, criterion `node -e`); workers run in parallel; one line per worker (successes, average duration, failed tasks); latest result per worker and task in `journal/banc.json` |
| `node nissya.mjs probe [--via a,b] [--timeout s]` | a neutral question to each configured text worker, without cache: one line each, ok or error, and duration (validates all keys at once) |
| `node nissya.mjs act --brief b.md [--in <folder>] --check "<cmd>" [--tries 2]` | a free agent edits the folder; the criterion decides success |
| `node nissya.mjs best --brief b.md --in <repo> --check "<cmd>" [--n 3]` | N agents in parallel, each in a worktree; the diff of the first one that passes the criterion is applied |
| `node nissya.mjs text "question" --file a.md [--out r.md]` | text answer: large documents, translations; `--file -` reads standard input |
| `node nissya.mjs summarize <file \| -> [--instruction "…"]` | log or long output in 15 lines: final state, errors with their lines, failing tests |
| `node nissya.mjs run [--timeout s] [--lines n] [--summarize] [--raw] -- <command…>` | runs the command (a single argument is a shell line; several arguments are passed as they are, each one quoted for the shell), keeps its full output in the log and shows only the exit code, the duration and, depending on the command, a filter (tests, builds, installs, git, listings, JSON: see [Output filters](output-filters.md)) or the error lines and the last 15 lines (or the whole output if it fits in 40 lines); `--summarize`: a summary by a worker instead of the errors; `--raw`: whole output; exit code = the command's own |
| `node nissya.mjs hook install \| remove \| status ["command"] --settings <file>` | `PreToolUse` hook for the orchestrator: allowlisted tests, builds, linters and installs go through `run`, with no model call; you specify the agent's settings file (see [Hook](../README.md#hook)) |
| `node nissya.mjs review [--in <repo>] [--base <ref>]` | diff and untracked files: doubtful points as `file:line — problem`, otherwise "NOTHING" |
| `node nissya.mjs map <folder> [--out map.md]` | project map in 200 lines at most |
| `node nissya.mjs host add <name> <url> [--key k] [--model m] [--context n]`, `host remove <name>`, `host status` | ephemeral GPU host: an OpenAI-compatible endpoint (a notebook server behind a tunnel, see [GPU hosts](gpu-hosts.md)), placed last in the text, resumer and carte profiles |
| `node nissya.mjs manual "task" [--file f]… [--site name] [--wait s] [--verify "cmd"] [--out f]`, `manual --resume`, `manual --stdin` | semi-manual relay for free web chats and apps without an API: the `text` prompt is copied to the clipboard, you paste it into the chat of your choice and copy the answer, which nissya picks up (see [Manual relay](manual-relay.md)) |
| `node nissya.mjs video <public YouTube url \| file> "question"` | Gemini watches the video (local file up to 2 GB) |
| `node nissya.mjs brief new [code\|doc\|essais]` | brief template in `brief.md`, without overwriting |
| `node nissya.mjs queue add <command…>`, `queue run`, `queue status`, `queue retry <id>` | queue of nissya commands, run one at a time; the options of the queued command are kept (`queue add run -- npm test`) |
| `node nissya.mjs pause [--duration 2h] [--via a,b]`, `resume` | suspends or restores calls to workers (all of them, or those in `--via`); exit code 5 during the pause |
| `node nissya.mjs decisions [--all]`, `decisions close <id>` | pending decisions: an agent stopped at its question |
| `node nissya.mjs answer <id> <choice\|text> [--wait]` | resumes the agent with the answer |
| `node nissya.mjs wake [--again] [--in folder]` | opens the supervising agent in a terminal, only if decisions are pending |
| `node nissya.mjs dashboard [--port 4321]` | local dashboard, including decisions and pause; writes protected by a token |
| `node nissya.mjs log [n]` | latest delegations, today's count |
| `node nissya.mjs skill <skills folder>` | installs the `delegate` skill in the orchestrator's skills folder (path: see [Installation](../README.md#installation)) |

`node nissya.mjs help` lists all commands; an unknown option or an option without a value is rejected (exit code 1), as is an unreadable or negative numeric value (`--timeout 30s`, `--tries`, `--lines`, `--n`, `--check-timeout`).

The former French command and option names (`statut`, `lancer`, `agir`, `--fichier`, `--dans`, `--critere`…) still work as hidden aliases; they are no longer documented.

Options: `--via a,b` (forced workers), `--private` (only those that do not train on the data), `--no-cache`, `--out f`.

Exit codes: 0 success, 1 error, 2 criterion failed, 3 decision required (see [Pause and decisions](pause-and-decisions.md)), 4 no worker available, 5 global pause (wait for `resume`, do not work around it).
