# Terms of use

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

A reading of the published terms on the date given (13/12/2026; 15/12/2026 for the gateways at the end of the table), not legal advice. Each worker in `nissya.config.json` carries the URL read (`conditions`) and the date (`verifie`). `conforme` (compliant): use through the API or the official agent is provided for; `zone grise` (grey area): the page does not say, or a clause raises a question (repeated in `note`); `interdit` (prohibited): a clause forbids it, and the worker is disabled and left out of the profiles.

| Provider | Verdict | Point of attention |
|---|---|---|
| Google (`gemini…`, `gemma`) | grey area | in the EEA, the UK and Switzerland the paid-service terms (no training) apply to the free quota, while the pricing page still says yes; no client made available to third parties on the free tier |
| Antigravity (`agy`) | compliant | headless mode and calls as a sub-agent allowed; Google may review interactions (setting) |
| Groq, Cloudflare | compliant | no training on inputs and outputs; multiple accounts to get around limits prohibited |
| OpenRouter | compliant | training depends on the provider of the free model; the terms refer to purchased credits |
| Z.ai | compliant | training excluded except for abuse and security; the coding plan is reserved for official tools (not used) |
| Kilo, OpenCode, Requesty | compliant | Kilo's anonymous gateway is documented; OpenCode's free models are reserved for its client; Requesty: training possible on the free plan's "Training Permitted" models |
| Copilot CLI, Cerebras | compliant | Copilot: programmatic mode on the Free plan, training by default (opt-out available); Cerebras: $5 trial over 30 days (disabled) |
| NVIDIA, Vercel, SambaNova | grey area | NVIDIA: trial for "internal testing and evaluation", tier not quantified; Vercel: Hobby plan, content usable to train its models; SambaNova: terms silent on the free tier, "Preview" models |
| Mistral Vibe, Codex, Qoder, CodeBuddy | grey area | free quota not quantified; non-interactive mode is not provided for on the free plan (Codex: Plus and above) or automated extraction is prohibited |
| ModelScope, SiliconFlow | grey area | ModelScope: verified Alibaba Cloud account, "non-commercial" product; SiliconFlow: the `.cn` site requires a Chinese identity and Alipay |
| Alibaba, Cohere | grey area | one-time credit; non-commercial trial key (disabled) |
| Routeway, OpenTyphoon, SEA-LION, Plugsky, AI Horde, LLM7, Pollinations, OVHcloud | grey area | free for development and testing, terms silent or unreadable, upstream host not covered; AI Horde: volunteers can read prompts |
| BazaarLink, NagaAI, kenari, Kiosapi, Meldport, LLM.Kiwi, Zylo, Septor | compliant | key-based gateways; depending on the page: multiple accounts, sharing or reselling keys, and getting around limits are prohibited; none trains or the page says nothing, the upstream is not guaranteed; Zylo: accounts "linked" by correlated usage; LLM.Kiwi disabled |
| Free.ai, Mixlayer, Opper, Synap, Hanzo, nabh.cloud | compliant | the page says it does not train on prompts (by default or without consent); depending on the page: account sharing, multiple accounts or getting around limits prohibited; Free.ai disabled |
| Token Harbor, Heossi Bee, Zro, DGrid | compliant | training possible: Token Harbor's free routes, "Improve Bee" on by default (can be turned off), Zro's Free plan outside the no-training clauses, content processed by DGrid to improve the service (disabled); Bee: benchmarks prohibited without written consent, `bench` skips it |
| AnyAPI, Twigpine (`gitlawb`), NaraRouter, Bytez, DreamPrompting | grey area | AnyAPI: licence for internal business needs, Free plan for evaluation and low volume; Twigpine: provisional page; NaraRouter: only the privacy page read, silent on training; Bytez: no terms page loaded; DreamPrompting: automated systems prohibited without permission (these last two disabled) |
| Spark | prohibited | terms limited to mainland China, the European Union named (disabled) |

Requested families: GLM through `zai`, `zai-45`, `cf-glm`, `nara-glm` and `zylo-glm`; Mistral through `cf-mistral`, `nara-mistral`, `septor-mistral` and the `vibe` agent; Kimi through `zylo-kimi` only.
