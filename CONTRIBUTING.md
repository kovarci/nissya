# Contributing

- Node 18 or later, no npm dependency: the tool is a single `nissya.mjs` plus `lib/`.
- Run `node test/essai.mjs` before every commit. It uses fake servers only: no model, no key, no network.
- Every bug fix comes with a test that fails before the fix.
- A new provider needs its terms of use read first: fill the `conditions` (https URL) and `verifie` (date) fields of its worker entry; the test suite enforces it. See [docs/terms-of-use.md](docs/terms-of-use.md).
- Only durable free tiers are accepted: no prepaid credit, no card on file, no one-off trial credit.
- Keep commit subjects short and descriptive.

The CLI's commands and messages are in French; documentation and contributions in English are welcome.
