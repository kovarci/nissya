# Output filters for lancer

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

`lancer` picks a filter from the command: the last segment of an `&&` chain, the first of a pipe; environment assignments, `npx`, `python -m` and `uv run` are skipped. Output of at most 40 lines and 1,500 characters is shown as is; beyond that, the family filter replaces the default display, and the last line states what is missing: `… n lignes omises (filtre testeur), voir <fichier>`.

| Family | Commands | Shown |
|---|---|---|
| `testeur` | npm, pnpm, yarn and bun test, `node --test`, `node test/…`, pytest, cargo test, go test, jest, vitest, dotnet test | each failure with its suite, expected and actual values and three trace lines, the summary; passes and progress omitted |
| `build` | tsc, eslint, cargo build, check and clippy, make, gcc, mvn, dotnet build, npm run build and lint | diagnostics grouped by message with their count and locations; compiler noise omitted |
| `installation` | npm, pnpm and yarn install, pip install, cargo install, uv sync | deduplicated warnings, errors, final line |
| `git-status` | `git status` | short form with the branch; 25 entries per group, the rest counted |
| `git-diff` | `git diff` | per file: path, `+additions -deletions`, status, hunks with one line of context, at most 24 changed lines |
| `git-log` | `git log` | one commit per line: hash, date, subject, decorations, files and lines changed; at most 40 commits |
| `listing` | ls, dir, tree, find, `git ls-files` | counts per folder, then the names |
| `json` | any command whose output is JSON | see below |

- No error disappears: every diagnostic is shown or counted with its locations (« aussi : … »). git `warning:`, `error:` and `fatal:` lines, refusals from `ls`, `find` and `tree`, and a progress line that reports an error (pip) are always shown, grouped with their count when only a name differs. The exit code is the command's; the full output stays in the log. Unknown format or a command outside every family: default display (error lines and the last 15 lines). `--brut`: whole output, no filter. git commands run with `LC_ALL=C` (the filters read the English form).
- JSON (`lib/json.mjs`): identical items deduplicated (`{"×": n, "valeur": …}`), arrays of objects as `{colonnes, lignes}` (missing key = `null`), arrays of more than 10 items cut to the first 4, the last 2 and the omitted count, strings over 160 characters cut with their length, depth 7 at most; the result stays valid JSON, preceded by a legend. Applies to `lancer` output and to JSON or JSONL files passed to `texte --fichier` and `resumer` from 4,000 characters (`--brut`: sent as is; the saving is logged in the `allege` field); refused if an integer exceeds 15 digits or if the saving is under 15%.
- Measurement: `node test/mesure-filtres.mjs` (estimated tokens = characters / 4), real outputs from test projects (node:test, pytest, cargo) and from this repository, anonymized in `test/fixtures/filtres`; tsc, eslint, gcc, go test, dotnet test and build, mvn test and compile, and Python tracebacks follow their documented formats, tried on hand-written samples, not on real outputs. Measured on 13/12/2026 over 28 outputs:

| Family | Cases | Before | After | Saving |
|---|---:|---:|---:|---:|
| `testeur` | 7 | 30,973 | 4,511 | 85% |
| `git-diff` | 3 | 22,165 | 6,201 | 72% |
| `git-log` | 4 | 9,147 | 2,470 | 73% |
| `build` | 3 | 5,555 | 766 | 86% |
| `listing` | 5 | 6,356 | 675 | 89% |
| `installation` | 1 | 1,003 | 30 | 97% |
| `git-status` | 2 | 569 | 419 | 26% |
| `json` | 3 | 34,281 | 6,288 | 82% |
| **all** | 28 | 110,049 | 21,360 | 81% |

  Short outputs pass unchanged (a 17-line `ls -la`: 0%); a 635 KB JSON model catalog fits in 5.8 KB (99%).
