# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Do not open a public issue. Expect a first answer within a week.

## Scope

Reports are most useful on:

- the command-rewriting hook (`crochet`): a command that should never be rewritten but is, or a rewritten command that is not quoted safely;
- the local dashboard (`tableau`): token handling, origin and host checks, XSS, path traversal;
- decisions and wake-up (`decisions`, `repondre`, `reveiller`): agent-supplied text reaching a command line or a terminal;
- secrets: an API key from `.env` written to the journal, sent to the wrong provider or shown in output.

## What never leaves the machine

nissya has no telemetry. It only contacts the providers you configure, with the key of that provider. The journal, cache and state live in `journal/`, which git ignores.
