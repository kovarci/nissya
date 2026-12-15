# Changelog

## v0.1.0 — first public release

- Delegation commands: `texte`, `resumer`, `relire`, `carte`, `video`, `agir`, `meilleur`, `banc`, `sonder`, with routing learned from measured success rates.
- Free workers: dozens of providers with durable free tiers, each with its terms of use checked and recorded; `--discret` keeps only providers that do not train on your data. Kilo Gateway, AI Horde and opencode work without any key.
- `lancer` and output filters: full output to the journal, only exit code, errors and tail shown; 81 % less output measured on 28 real or documented outputs.
- `crochet`: optional `PreToolUse` hook that routes noisy test, build and install commands through `lancer`, with a positive allow-list and strict refusal rules.
- Local dashboard (`tableau`): activity, savings, providers, pending decisions, global pause; writes protected by a token.
- Pause, decisions, ntfy alerts and `reveiller`; queue (`file`); manual clipboard relay (`manuel`); ephemeral GPU hosts (`hote`).
- Hardening from a full review before release: hook bypasses closed, hidden errors restored in filters, agent text sanitised before it reaches a terminal or a prompt, numeric options validated, file permissions of host keys kept at 0600.
