# Dashboard

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

`node nissya.mjs tableau` serves a page at `http://127.0.0.1:4321/` (local host only), in a single file with no external resource: light or dark theme (follows the system, with a toggle button), adapted to phones. Without `TABLEAU_JETON` in `.env`, it stays read-only.

## Contents

- Alert banner when a decision is pending, today's indicators (calls, tokens, savings, available providers).
- Pending decisions (question, options, folder, agent) with an answer field: the answer is recorded, then the agent is resumed in the background (output in `journal/decisions/<id>.log`); a decision can also be closed without a resume. Pause (duration, targeted workers) and resume; the current pause is shown.
- Activity over the last 14 days by result (success, cache, quota, failure), estimated savings.
- The Savings card shows the tokens saved (today, 7 days, 30 days, total), broken down by command, by `lancer` filter family and by worker, the JSON compacted before sending to workers (counted separately, outside the total) and, if HISTORIQUE_AGENT is set, their share of the orchestrator's usage over 7 days. Estimate: tokens processed by the worker minus those shown to the orchestrator.
- Providers as cards: state, pause and its reason, gauges of today's requests and tokens, breakdown of results, average duration; filters (usable, available, paused, to configure) and search.
- Latest delegations; « Sortie » opens the full output in a drawer (Esc to close, Copy button).
- With `HISTORIQUE_AGENT` (in `.env`), the orchestrator's usage per day, per project and per model (cache reads are not plotted, they would flatten the scale). Value for the supported orchestrator: see [Optional variables](../README.md#optional-variables).

Refreshes every 30 s; the button at the top forces a refresh.

## Models view

`http://127.0.0.1:4321/modeles` (button « Models » at the top of the dashboard) shows every worker as a ring, live, refreshed every 5 s:

- Ring: what is left of the daily quota (requests or tokens, the tighter one); green, then amber below 50 %, red below 20 %. A worker with no known limit has a dotted full ring.
- Quota pause: the ring turns violet and refills as the pause runs out, with the time left. An error on the last call within 24 h (message in the tooltip), a worker to set up (missing key, agent not installed) greyed out.
- Running now: each call in progress (`act`, `text`, `summarize`…) with its worker, model, command and a timer. A call writes a small file in `journal/en-cours/` and removes it when it ends; a file whose process is gone is ignored and deleted.
- Tokens saved (total, today, 7 and 30 days, 14-day bars), fleet breakdown by state, filters, grouping by model family, state or none, search; the last 12 results of each worker as dots.
- Each model family has its own colored monogram: original marks, not the vendors' logos.

## Write access

Pause, resume, answer and close require `TABLEAU_JETON` (at least 16 characters, of your own choosing) in the `Authorization: Bearer` header, compared in constant time; the page asks for it once and keeps it in the browser, never in the address. A write must also come from the same origin, as JSON, 16 KB at most; at most ten wrong tokens per minute, then HTTP 429. Whoever holds the token can have instructions executed by agents that approve everything: keep it secret and use it only over HTTPS.

## From a phone

nissya listens only on `127.0.0.1` and ships no tunnel: provide one (Tailscale, Cloudflare Tunnel…) to `127.0.0.1:4321` that keeps the original host name (do not replace it with `localhost`), then declare that name in `TABLEAU_HOTES` (comma-separated; ignored without a valid token). A request that is not local (another host name, or proxy headers) requires the token, reads included; the page itself contains no data.
