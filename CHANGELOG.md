# Changelog

## Unreleased

- The CLI is English by default: command names, options and messages. `statut` is now `status`, `lancer` `run`, `agir` `act`, `texte` `text`, `resumer` `summarize`, `relire` `review`, `carte` `map`, `manuel` `manual`, `hote` `host`, `meilleur` `best`, `file` `queue`, `reprendre` `resume`, `repondre` `answer`, `reveiller` `wake`, `tableau` `dashboard`, `journal` `log`, `competence` `skill`, `aide` `help`, `crochet` `hook`; options follow (`--fichier` is `--file`, `--dans` `--in`, `--critere` `--check`, `--discret` `--private`…).
- The French command and option names keep working as hidden aliases.
- The skill is renamed `delegate` (folder `skill/delegate`); `env.exemple` is now `env.example`.
- Configuration keys, environment variable names and the files in `journal/` are unchanged.

## v0.1.1

- `lancer` with several arguments quotes each one for the shell: single quotes on Linux and macOS, double quotes around spaces and cmd special characters on Windows (`node -e console.log(7*6)` used to break under bash).
- `agir` finds the agent's session again when the work folder is reached through a symbolic link (always the case for temporary folders on macOS), so `repondre` resumes the right session.
- CI runs on Linux, Windows and macOS with Node 18 and 22.

## v0.1.0 — first public release

- Delegation commands: `texte`, `resumer`, `relire`, `carte`, `video`, `agir`, `meilleur`, `banc`, `sonder`, with routing learned from measured success rates.
- Free workers: dozens of providers with durable free tiers, each with its terms of use checked and recorded; `--discret` keeps only providers that do not train on your data. Kilo Gateway, AI Horde and opencode work without any key.
- `lancer` and output filters: full output to the journal, only exit code, errors and tail shown; 81 % less output measured on 28 real or documented outputs.
- `crochet`: optional `PreToolUse` hook that routes noisy test, build and install commands through `lancer`, with a positive allow-list and strict refusal rules.
- Local dashboard (`tableau`): activity, savings, providers, pending decisions, global pause; writes protected by a token.
- Pause, decisions, ntfy alerts and `reveiller`; queue (`file`); manual clipboard relay (`manuel`); ephemeral GPU hosts (`hote`).
- Hardening from a full review before release: hook bypasses closed, hidden errors restored in filters, agent text sanitised before it reaches a terminal or a prompt, numeric options validated, file permissions of host keys kept at 0600.
