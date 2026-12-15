# nissya

[![test](https://github.com/kovarci/nissya/actions/workflows/test.yml/badge.svg)](https://github.com/kovarci/nissya/actions/workflows/test.yml)
[![License Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
![Node 18 or later](https://img.shields.io/badge/node-%E2%89%A5%2018-339933.svg)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

A command-line tool that hands the heavy lifting of a paid coding agent to free models and free coding agents, for developers who want to save that agent's quota.

Claude Code stays in charge: it splits the work, writes the brief, checks the result and decides. Free models run the mechanical slices, summarize long logs, review diffs, map a project and watch videos. The Claude quota goes to design work.

The CLI's commands, options and messages are in French; the documentation is in English.

- **Measured token savings.** The `lancer` filters cut the output read by the orchestrator by 81 % (28 real or documented outputs, 110,049 estimated tokens reduced to 21,360, measured on 15/12/2026). Every call logs the tokens saved.
- **Works without any key.** Without a key, `kilo…`, `horde…`, `opencode-texte` and the `opencode` and `kilo-cli` agents remain available; dozens of other free workers are added with a key. The order follows measured success rates and skips workers that have hit their limit.
- **Hook with no model call.** The agent's tests, builds, linters and installs go through `lancer`: exit code, errors and the end of the output only; the full output stays in the local log.
- **Local dashboard.** Savings, providers, activity and latest delegations on `127.0.0.1`, in a single file with no external resource.
- **Pause and decisions.** A free agent that needs a choice stops at its question; the answer, given on the command line or from the dashboard, resumes its conversation.

## Example

```console
$ node nissya.mjs statut
Travailleurs (ordre de priorité : voir les profils) :
  opencode         agent  ok                             opencode/deepseek-v4.1-flash-free
  opencode-texte   texte  ok                             opencode/deepseek-v4.1-flash-free réussite 2/2
  kilo-cli         agent  ok                             kilo/kilo-auto/free      réussite 1/1
  gemini           texte  clé GEMINI_API_KEY absente     gemini-3.8-flash
  groq             texte  clé GROQ_API_KEY absente       openai/gpt-oss-120b      reste ~1000/jour (rpj)
  …

$ node nissya.mjs lancer -- git log -n 60
code 0, 0,1 s, 661 lignes, sortie complète : journal/2026-12-15/161013-lancer.txt
84ace3b 2026-12-15 Documente les conditions des passerelles et les filtres go, dotnet et maven dans le README
283d20a 2026-12-15 Consigne les conditions d'utilisation des passerelles restantes et exige le champ dans les essais
…
… 620 lignes omises (filtre git-log), voir journal/2026-12-15/161013-lancer.txt

$ node nissya.mjs agir --brief brief.md --dans . --critere "node test/essai.mjs" --essais 2
```

With `agir`, a free agent edits the folder and the criterion command decides success (exit code 0, or 2 if the criterion fails).

## Contents

- [Installation](#installation)
- [Commands](#commands)
- [How it works](#how-it-works)
- [Hook](#hook)
- [Optional variables](#optional-variables)
- [Documentation](#documentation)
- [Security](#security)
- [Limitations](#limitations)
- [Contributing](#contributing)
- [License](#license)

## Installation

`nissya.mjs` (the core) and the `lib/` modules (dashboard, queue, best of N), with no dependency: Node 18 or later; Windows, macOS, Linux. No npm install: cloning the repository is enough.

1. Copy `env.exemple` to `.env` (ignored by git) and fill in only the keys you want, using the API keys table in [Workers](docs/workers.md).
2. Install the agents you want (see each one's website), for example `npm i -g @openai/codex`, then run `codex` once to sign in. Packages and sign-in for each agent: [Workers](docs/workers.md). A disabled agent is enabled (`"actif": false` removed) after a successful real `agir` run.
3. `node nissya.mjs statut`, then `node nissya.mjs sonder`: one line per text worker, ok or the error received (key rejected, unknown model, quota).
4. `node nissya.mjs competence ~/.claude/skills` (the Claude Code skills folder): installs the `deleguer` skill.
5. Optional: `node nissya.mjs crochet installer --reglages ~/.claude/settings.json` (see [Hook](#hook)).
6. Tests without any model: `node test/essai.mjs`.

## Commands

| Command | Purpose |
|---|---|
| `statut` | available workers, remaining daily quota, success rates, effective order |
| `sonder [--via a,b] [--delai s]` | sends a neutral question to each text worker: validates the keys |
| `banc [--via a,b] [--taches t1,t2] [--agents]` | short tasks checked locally, one line per worker |
| `agir --brief b.md [--dans <dossier>] --critere "<cmd>"` | a free agent edits the folder; the criterion decides |
| `meilleur --brief b.md --dans <dépôt> --critere "<cmd>" [--n 3]` | N agents in parallel in worktrees; the first one that passes wins |
| `texte "question" --fichier a.md` | text answer: large documents, translations |
| `resumer <fichier \| ->` | log or long output in 15 lines |
| `lancer -- <commande…>` | runs the command, keeps the output in the log, shows only what matters |
| `crochet installer \| retirer \| etat --reglages <fichier>` | Claude Code `PreToolUse` hook (see [Hook](#hook)) |
| `relire [--dans <dépôt>]` | diff review: `fichier:ligne — problème` or « RAS » |
| `carte <dossier>` | project map in 200 lines at most |
| `hote ajouter \| retirer \| etat` | ephemeral OpenAI-compatible GPU host |
| `manuel "tâche"` | clipboard relay to a free web chat |
| `video <url \| fichier> "question"` | Gemini watches the video |
| `brief nouveau [code\|doc\|essais]` | brief template |
| `file ajouter \| executer \| etat \| relancer` | queue of nissya commands |
| `pause [--duree 2h]`, `reprendre` | suspends or restores calls to workers |
| `decisions`, `repondre <id> <choix>`, `reveiller` | decisions pending from agents |
| `tableau [--port 4321]` | local dashboard |
| `journal [n]` | latest delegations, today's count |
| `competence ~/.claude/skills` | installs the `deleguer` skill for Claude Code |

All commands run as `node nissya.mjs <commande>`; `node nissya.mjs aide` lists them. Options, exit codes and the detailed purpose of each command: [docs/commands.md](docs/commands.md).

Exit codes: 0 success, 1 error, 2 criterion failed, 3 decision required, 4 no worker available, 5 global pause.

## How it works

- The profiles in `nissya.config.json` (`agir`, `texte`, `resumer`, `relire`, `carte`, `video`) set the order of workers; success rates over the last 30 days adjust it.
- Request and token limits are counted in the local log; a reached quota pauses the worker and the next one takes over.
- Text answers are cached for 24 h; `journal/journal.jsonl` keeps one line per call (tokens, duration, estimated savings).

Details (routing, limits, accounts, cache, `agir`, `video`, `file`, log): [docs/how-it-works.md](docs/how-it-works.md).

## Hook

`node nissya.mjs crochet installer --reglages ~/.claude/settings.json` adds to this Claude Code settings file a `PreToolUse` hook on the Bash tool: a noisy command is rewritten as `node …/nissya.mjs lancer --crochet -- '<commande>'`. The orchestrator reads the exit code, the error lines and the end of the output; the full output stays in the log; no model is called. The idea comes from RTK (rtk-ai/rtk, Apache-2.0), reimplemented without dependencies.

- Settings file: `--reglages <fichier>`, or `REGLAGES_AGENT` in `.env` (`~` expanded), for `installer`, `retirer` and `etat`; nissya never guesses a path. The file's folder must exist (a typo is rejected); the file is created if missing. With no known file, `installer` and `retirer` refuse, `etat` says so and the hook rewrites nothing. The installed command is `node …/nissya.mjs crochet reecrire --reglages "<fichier>"`.
- `installer` merges without destroying anything (other settings and hooks stay intact), keeps a backup `<fichier>.bak-AAAA-MM-JJ-HHMMSS`, does nothing if the hook is already there and updates the command if nissya has moved to another folder. `retirer` removes only this hook. `etat` reports whether it is installed, the permission rules read, the size of the allowlist and the tokens saved; `etat "npm test"` shows, as a dry run, what it would do with a command. Sessions already open keep their hooks: restart them.
- Allowlist: `crochet.commandes` in `nissya.config.json`, word-for-word command prefixes (`cargo test`); a word ending in `*` is a word prefix (`npm run build*`). Shipped: npm, pnpm, yarn and bun (test, build, lint, install), `git status`, `git diff` and `git log`, ls, tree, tsc, eslint, jest, vitest run, playwright test, pytest, pip install, ruff, mypy, cargo, go, dotnet, mvn, gradle, make, cmake, docker build. `crochet.exclure` adds excluded options; `crochet.actif: false` or `NISSYA_CROCHET=0` turn the hook off.
- Never rewritten: pipe, redirection (except a trailing `2>&1`), `&&`, `||`, `;`, `&`, substitution, variable, single quote (only `cd dossier && commande` is allowed); a leading assignment (`NISSYA_BRUT=1 npm test` leaves it raw) or a path as the first word; `git` except `status`, `diff` and `log` (without a global option or `--output`, `--ext-diff`, `--open-files-in-pager`, `--exec`, abbreviations included), deletion, copy, write, network, privilege elevation, interpreters, editors; a word `publish`, `deploy`, `login` or `push`, even in quotes; a program written with its extension (`git.exe`), a launcher (`env`, `nohup`, `time`, `timeout`, `start`, `call`, `wsl`…), a cmd built-in that writes (`mklink`, `attrib`, `icacls`…), `tree -o` (even grouped: `tree -ao`); inside quotes, any character outside printable ASCII (accents, typographic quotes, full-width characters, tab: `cd "été" && …` stays raw); an interactive or watch option (`--watch`, any word containing `watch`, `--inspect`, `--ui`…); a command that already went through nissya, runs in the background or is not on the list.
- Permissions: Claude Code evaluates `allow`, `deny` and `ask` on the rewritten command, not the original. A command matched by a `deny` or `ask` rule is therefore never rewritten, and the hook never returns a permission decision. Rules are read from the given file, then, for the current folder and each of its parents, from `<dossier>/<name of the given file's folder>/settings.json` and `settings.local.json` (`.claude` for `~/.claude/settings.json`), and finally from the files in `REGLAGES_AGENT_AUTRES` (a list separated by `;` on Windows, `:` elsewhere: managed settings, for example). If a rules file is unreadable or malformed, or the given file is missing, nothing is rewritten. Limitation: the project's settings folder is inferred from the name of the given file's folder; a project that uses another one, or a command run outside the project, escapes this lookup: list their files in `REGLAGES_AGENT_AUTRES`. An `allow` rule on `npm test` does not cover the rewritten command: in `default` mode, it asks for approval. Do not allow `node …/nissya.mjs lancer` as a whole: that would allow any command.
- Timeout: the Bash tool's timeout (120 s by default, `BASH_DEFAULT_TIMEOUT_MS` or the requested timeout) minus 5 s; `lancer` then stops the command (exit code 124) and the end of its output stays visible. The exit code is always the command's own.
- Savings: `lancer --crochet` logs `crochet`; the dashboard's Savings card counts them separately under « Par commande », and by filter family. A filter can hide a useful line: `NISSYA_BRUT=1` in front of the command leaves it raw.
- Verification (Claude Code 2.1.345, against a local fake API server: no model, no quota): `hookSpecificOutput.updatedInput` is applied to the Bash tool, and permission rules are evaluated on the rewritten command. A version that ignored `updatedInput` would leave the hook without effect, the command running as is; the `deleguer` skill (step 6) asks the orchestrator to route its noisy commands through `lancer` anyway. Another hook that rewrites Bash commands (RTK, for example): only one wins.

Filter families and measurements: [docs/output-filters.md](docs/output-filters.md).

## Optional variables

Set them in `.env`. Worker keys are listed in [docs/workers.md](docs/workers.md).

| Variable | Purpose | Workers |
|---|---|---|
| `HISTORIQUE_AGENT` | optional: folder read by the dashboard (see [Dashboard](docs/dashboard.md)); for Claude Code: `HISTORIQUE_AGENT=~/.claude/projects` | — |
| `REGLAGES_AGENT` | optional: the agent's settings file, instead of `--reglages` (see [Hook](#hook)) | — |
| `REGLAGES_AGENT_AUTRES` | optional: other permission rule files, separated by `;` on Windows, `:` elsewhere (see [Hook](#hook)) | — |
| `TABLEAU_JETON` | optional: at least 16 characters, of your own choosing; enables dashboard writes (see [Dashboard](docs/dashboard.md#write-access)) | — |
| `TABLEAU_HOTES` | optional: host names of a tunnel, comma-separated (see [Dashboard](docs/dashboard.md#from-a-phone)) | — |
| `NTFY_SUJET` | optional: ntfy topic for decision alerts (see [Escalation](docs/pause-and-decisions.md#escalation)) | — |
| `REVEIL_COMMANDE` | optional: command of the supervising agent opened by `reveiller` (see [Escalation](docs/pause-and-decisions.md#escalation)) | — |

With `HISTORIQUE_AGENT`, the dashboard shows the orchestrator's usage per day, per project and per model, and the share saved over 7 days.

## Documentation

| Page | Contents |
|---|---|
| [Commands](docs/commands.md) | all commands and their options, exit codes |
| [How it works](docs/how-it-works.md) | profiles, routing, limits, accounts, context, `--discret`, cache, `agir`, `lancer`, `meilleur`, `video`, `file`, log, estimated savings |
| [Workers](docs/workers.md) | available workers (December 2026), offers not retained, agent installation, API keys |
| [Terms of use](docs/terms-of-use.md) | verdict per provider: compliant, grey area, forbidden |
| [Output filters](docs/output-filters.md) | filter families, JSON compaction, measurements |
| [Dashboard](docs/dashboard.md) | dashboard, protected writes, access from a phone |
| [Pause and decisions](docs/pause-and-decisions.md) | global pause, decision inbox, notifications and wake-up |
| [GPU hosts](docs/gpu-hosts.md) | GPU notebook as a worker, platform terms |
| [Manual relay](docs/manual-relay.md) | clipboard round trip with a free web chat |

## Security

- **What stays on the machine.** `.env` and the log (`journal/`: calls, full outputs, cache, decisions, ephemeral hosts) stay local and are ignored by git. Only the requests and files sent to workers leave the machine, plus ntfy notifications if `NTFY_SUJET` is set.
- **What goes to workers.** Most free offers train their models on the data they receive or say nothing about it: send no secrets and no confidential code. `--discret` keeps only the workers marked `"entraine": false`. The manual relay refuses a prompt that contains a secret value known to nissya.
- **Dashboard.** It listens only on `127.0.0.1`; without `TABLEAU_JETON`, it stays read-only. Writes require the token (at least 16 characters) in the `Authorization: Bearer` header, compared in constant time, from the same origin; at most ten wrong tokens per minute. Whoever holds the token can have instructions executed by agents that approve everything: keep it secret and use it only over HTTPS. Details: [Dashboard](docs/dashboard.md#write-access).
- **Hook.** It calls no model and returns no permission decision; a command matched by a `deny` or `ask` rule is never rewritten; it rewrites only allowlisted commands and never a compound, destructive, network or publishing command. Do not allow `node …/nissya.mjs lancer` as a whole.
- **Notifications.** Desktop and ntfy messages only say « N décision(s) en attente », never the question or a path. The ntfy topic acts as a password: put it in `.env`.
- **GPU hosts.** The server requires a generated key; the notebook platform and Cloudflare see the traffic.

## Limitations

- nissya never routes a Claude subscription through a proxy: Anthropic's terms have forbidden it since February 2026. Claude Code keeps its subscription; only the workers are external.
- Limits and savings are estimated from the local log.
- Free GPU hosts: hosting an inference server behind a tunnel is ruled out on Colab, Kaggle, SageMaker Studio Lab and Hugging Face ZeroGPU; it is allowed on Lightning AI and Modal, which offer no lasting free GPU. Details and sources: [GPU hosts](docs/gpu-hosts.md).
- Local video: 2 GB at most (Files API limit); beyond that, split or compress it.
- Provider terms: a reading at a given date, not legal advice (see [Terms of use](docs/terms-of-use.md)).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [changelog](CHANGELOG.md). Report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## License

Apache-2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE).
