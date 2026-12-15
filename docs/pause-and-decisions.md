# Pause and decisions

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

- [Pause](#pause)
- [Decisions](#decisions)
- [Escalation](#escalation)

Principle borrowed from Agent Autoloop (MIT): the agent stops at its question, no process waits, and the answer resumes its conversation.

## Pause

`node nissya.mjs pause [--duration 2h] [--via a,b]` sets a flag in `journal/etat.json` (key `_pause`); `resume` clears it. Durations: `30m`, `2h`, `1h30`, `1j` (a bare number counts as minutes, 30 days at most); without a duration, the pause lasts until `resume`. While it lasts, no call goes to a worker (text, video, agent): `act`, `best` and the text commands return exit code 5, without falling back to another worker; an answer already cached is still served; calls in progress finish. With `--via`, only those workers are skipped. `queue run` waits for the resume instead of exiting, then continues. `status` and the dashboard show the pause. Quota pauses (`pause_quota_min`) are separate and stay intact.

## Decisions

An agent that writes `## Décision requise` in its report, followed by its question and `Options :` (one `- libellé` line per option), stops. `act`, `best` or a `queue` task then return exit code 3 and the question goes into `journal/decisions.json`: identifier, question, options, folder, worker, queue task, and the agent's session when its command line can list sessions. `node nissya.mjs decisions` lists them; `answer <id> <number | letter | option label | free text>` records the answer and resumes the agent. If the worker's configuration has a `reprise` field (OpenCode) and the session is known, its conversation resumes (`reprise.args`, where `{session}` is substituted; `reprise.session` lists sessions as JSON); otherwise a new brief repeats the old one and adds the question and the answer. The resume keeps the options of the original command (`--check`, `--via`…); a `queue` task moves from `decision` to `fini`. If the resume could not happen (missing folder, unclean tree, no worker available), the answer stays recorded: `answer <id>` retries. `decisions close <id>` abandons a decision; closed decisions are purged after `journal_jours` days. During a pause, the answer is recorded and the resume waits for the end of the pause (`--wait`) or is refused with exit code 5.

## Escalation

When a decision is created: a desktop notification (PowerShell on Windows, `osascript` on macOS, `notify-send` elsewhere; `"notif_bureau": false` turns it off) and, if `NTFY_SUJET` (or `ntfy_sujet`) is set, a POST to ntfy (`ntfy_serveur`, `https://ntfy.sh` by default). Messages only say "N decision(s) pending", never the question or a path, and at most one per `notif_espacement_s` seconds (60). The ntfy topic acts as a password: put it in `.env` rather than in the configuration, which git tracks. `node nissya.mjs wake` opens a terminal with the `REVEIL_COMMANDE` command (in `.env`: the launch line of the supervising agent) and a prompt that summarizes the pending decisions; with no pending decision, it does nothing; for the same decisions, it does not reopen before `reveil_min` minutes (60), unless `--again` is given. The text of the questions comes from the agents: the prompt presents it as data, not as instructions; its control characters are removed (as in the output of `decisions`) and, on Windows, it fits on one line and every `%` becomes `％` (no variable expanded by `cmd.exe`). The opened terminal receives neither `TABLEAU_JETON` nor `NTFY_SUJET`.
