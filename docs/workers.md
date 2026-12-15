# Workers (December 2026)

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

- [Available workers](#available-workers)
- [Not retained](#not-retained)
- [Installing the agents](#installing-the-agents)
- [API keys](#api-keys)

## Available workers

Free offers change often, and most of them train their models on the data they receive or say nothing about it: send no secrets and no confidential code. Limits, fallback models and sources: the `note` and `source` fields of each worker in `nissya.config.json`.

| Workers | Models | Free access | Trains |
|---|---|---|---|
| `opencode` (agent) | OpenCode Zen free models, rotating list | no sign-in | no for the chosen model (no retention) |
| `opencode-texte` (text, command line) | OpenCode Zen free DeepSeek V4.1 Flash | no sign-in, same account as `opencode` | no (zero retention) |
| `codex` (agent) | chosen by Codex CLI | ChatGPT Free or Go account | ? |
| `agy` (agent) | chosen by Antigravity CLI, successor to Gemini CLI | personal Google account | ? |
| `vibe` (agent) | Mistral Vibe | free plan | yes |
| `copilot` (agent) | chosen by Copilot CLI | about fifty requests per month; disabled | ? |
| `gemini-cli` (agent) | Gemini | only with an API key; disabled | yes |
| `kilo-cli` (agent) | Kilo Gateway free models (`kilo/kilo-auto/free`) | no key or account, same quota as `kilo` | yes |
| `qwen-code`, `aider`, `goose`, `crush`, `cline` (agents) | Gemini 3.8 Flash | Google AI Studio key, same quota as `gemini`; disabled until a real trial | yes |
| `qoder`, `codebuddy` (agents) | chosen by the plan | free account (one-time sign-in), modest quotas; disabled until a real trial | ? |
| `gemini`, `gemini-36`, `gemini-4h`, `gemini-lite`, `gemini-31lite`, `gemini-25lite`, `gemma` | Gemini 3.8 Flash, 3.6 Flash, 4 Hydrogen, 3.5, 3.1 and 2.5 Flash-Lite; Gemma 4 31B | Google AI Studio key, separate quota per model; video except `gemma` | yes |
| `groq`, `groq-20b`, `groq-llama`, `groq-qwen` | gpt-oss 120B and 20B, Llama 3.3 70B, Qwen 3.8 27B | about 1,000 requests per day and 8,000 tokens per minute per model | no (except `groq-qwen`, in preview: ?) |
| `zai`, `zai-45` | GLM-4.7-Flash, GLM-4.5-Flash | free Flash models | no |
| `openrouter`, `or-nemotron-ult`, `or-flint`, `or-nemotron-lt`, `or-nemotron-vl`, `or-gemma-31b`, `or-gemma-26b`, `or-toolcall`, `or-lfm` | Muse Ember 1.1, Nemotron 3 Ultra, Flint 1.1, Nemotron 3.5 Lightning and Super VL, Gemma 4 31B and 26B, ToolCall, LFM 3 1.7B | `:free` models, 50 requests per day for the whole account | depends on the model |
| `cloudflare`, `cf-gemma`, `cf-glm`, `cf-qwen-coder`, `cf-llama`, `cf-mistral` | gpt-oss-120b, Gemma 4 26B, GLM-4.7-Flash, Qwen 2.5 Coder 32B, Llama 3.3 70B, Mistral Small 3.1 24B | 10,000 neurons per day for the whole account | no (no training, zero retention) |
| `vercel`, `vercel-muse`, `vercel-subq`, `vercel-flint`, `vercel-toolcall` | Nemotron 3.5 Lightning, Muse Ember 1.1, SubQ Savant 1.4 (4M context), Flint 1.1, ToolCall | monthly credit, zero-priced models | possible (Hobby plan) |
| `nvidia`, `nvidia-qwen` | gpt-oss-120b, Qwen 2.5 Coder 32B | developer key, 40 requests per minute (to be confirmed) | yes (trial: content reused to improve products) |
| `modelscope`, `modelscope-qwen` | DeepSeek V4.1 Flash, Qwen 3.8 27B | about 2,000 calls per day (to be confirmed); Chinese site | ? |
| `siliconflow`, `siliconflow-xing` | GLM-Z1 9B, Xing 4.1 | free models; Chinese site | ? |
| `sambanova`, `samba-gemma` | gpt-oss-120b, Gemma 4 31B | 20 requests per day per model | ? |
| `kilo`, `kilo-ultra`, `kilo-muse`, `kilo-nemotron`, `kilo-flint` | Kilo automatic choice, Nemotron 3 Ultra, Muse Ember 1.1, Nemotron 3.5 Super VL, Flint 1.1 | no key or account, 200 requests per hour per IP address across all free models | yes |
| `requesty`, `requesty-gemma`, `requesty-laguna` | Nemotron 3 Ultra, Gemma 4 31B, Laguna M.1 | $0 models, 20 requests per minute and 200 per day for the account | possible on the free plan ("Training Permitted" models), providers to be confirmed |
| `routeway`, `routeway-dark` | two variants of Gemma 4 26B | `:free` models, 200 requests per day and 5 per minute for the account | ? |
| `typhoon`, `typhoon-12b` | Typhoon 2.5 30B, Typhoon 2.1 12B | 200 requests per minute per model; Thai and English | yes (terms) |
| `sealion`, `sealion-llama` | Qwen SEA-LION 4.5 27B, Llama SEA-LION 3.5 70B (reasoning) | trial key (one per person, Google sign-in), 10 requests per minute | yes (2024 terms) |
| `plugsky`, `plugsky-micro` | in-house models | 100 requests and 50,000 tokens per day, one request at a time | ? |
| `horde`, `horde-qwen38` | Qwen 4 35B, Qwen 3.8 Flash Next (depending on volunteers) | AI Horde volunteer network, no key; queue | volunteers see the requests |
| `spark` | Spark Lite | 8,000-token input; Chinese site; disabled: terms limited to mainland China | yes |
| `bazaarlink`, `bazaarlink-qwen`, `bazaarlink-nemo` | DeepSeek Flash, Qwen 3.7 Flash, Nemotron 3.5 Lightning | `:free` models, 10 requests per minute and 60 weighted units per day for the account; e-mail, no card | ? (avoid the Beam Contributor model) |
| `naga-ac`, `naga-ac-gemma`, `naga-ac-muse` | Nemotron 3 Ultra, Gemma 4 31B, Muse Ember 1.1 | `:free` models, 10 requests per minute and 100 per day for the account; e-mail, no card | ? |
| `kenari`, `kenari-laguna`, `kenari-lightning` | Nemotron 3 Ultra, Laguna XS 2.1, Nemotron 3.5 Lightning | `:free` models, 5 requests per minute and 50 per day for a new account; e-mail, no card | ? |
| `nara`, `nara-subq`, `nara-mistral`, `nara-glm` | Muse Ember 1.1, SubQ Savant 1.4 (4M context), Mistral Medium, GLM 5.3 Flash | permanent Free plan, 7 million tokens per day and 15 requests per minute for the account; e-mail or Google, no card | ? |
| `zylo-kimi`, `zylo-glm` | Kimi K3.1 Pro, GLM 5.3 Flash | Basic plan at $0 per month, 10 requests per minute, 7,200 per day and 200,000 tokens per day for the account; Google sign-in, no card | ? |
| `septor-mistral` | Mistral Large (2512) | 50 requests and 250,000 tokens per day, 20 per minute; no card; tier served by third parties | ? |
| `kiosapi`, `kiosapi-sealion` | Gemma 4 26B, SEA-LION 27B | 50 requests per day and 5 per minute for the account, output of 2,048 tokens at most; Google or verified e-mail | ? |
| `meldport`, `meldport-luna`, `meldport-minimax` | DeepSeek V4.1 Flash, GPT-6 Luna, MiniMax M3.1 Flash | `:free` models, 3 million tokens per month for the account; verified e-mail, no phone | ? |
| `anyapi` | Qwen 3.8 27B | 100,000 in-house tokens per day, low-volume evaluation use; `:free` models to be confirmed; e-mail, no card | ? |
| `mixlayer` | Qwen 3.5 4B | one free model without prepaid credit, limits not published; small model | no by default |
| `opper` | Gemma 4 31B | free model with no published cap; sign-up without a card | no (API catalogue) |
| `tokenharbor`, `tokenharbor-mimo`, `tokenharbor-muse` | DeepSeek V4.1 Flash, MiMo V2.6 Flash, Muse Ember 1.1 | `:free` models, 60 requests per minute, allocation over a rolling 7 days; free routes must be enabled in the dashboard; no card | yes (providers of the free models) |
| `gitlawb`, `gitlawb-nemotron` | MiMo V2.6 Pro, Nemotron 3.5 Super VL | 30 requests per 5-hour window for MiMo, Nemotron `:free`; e-mail, Google, GitHub or X, no card | ? |
| `synap` | Qwen3 Coder 30B | 100,000 tokens and 50 requests per day in the first week, then 50,000 and 10; 10 requests per minute; no card | no (API) |
| `bee-heossi` | Bee Cell | 2 million tokens per month in 5-hour windows; e-mail, no card | yes by default (can be turned off) |
| `nabh-cloud` | gpt-oss-20b | 50 credits per month (about 5 million input tokens), 500 requests per day, 5 per minute; e-mail, no card | no |
| `zro` | DeepSeek V4.1 Flash | free daily usage, no published cap; sign-up and card requirements not stated | ? (free requests not covered by the guarantee) |
| `hanzo` | enso-auto (router) | 50 requests per day; API on the Free plan to be confirmed; e-mail, no card | no by default |
| `llm7`, `pollinations` | default selector, GPT-5.4 nano | free access not confirmed; disabled | ? |
| `ovhcloud` | gpt-oss-120b | no key or account, 2 requests per minute advertised; disabled (429 from the first call) | no (data not stored) |
| `free-ai`, `free-ai-raison` | auto-coding and auto-reasoning aliases (in-house Qwen engine) | Free plan, 30,000 tokens per day and 1,000 requests per month; key without purchase to be confirmed; disabled | no (terms §6) |
| `llm-kiwi` | auto router | free without a card, no published cap; host unreachable on 13/12; disabled | ? |
| `bytez` | Qwen3 4B (small models) | $1 credit renewed every 4 weeks, 1 request at a time; key header to be tested; disabled | ? |
| `dgrid` | free router dgridai/free | 100 requests per day and 10 per minute; key through a crypto wallet; disabled | ? |
| `dreamprompting` | gpt-oss-120b (via Groq), 30 free models | 500,000 tokens and 5,000 requests per day, 100 per minute; Google sign-in; disabled (bots prohibited without permission) | ? |
| `alibaba`, `cohere`, `cerebras` | Qwen Plus, Command A, Qwen 3.8 27B | trial credits; disabled | ? (cerebras: no) |

A provider's fallbacks follow its main model in the profiles; `or-toolcall`, `or-lfm`, `vercel-toolcall` and `sealion-llama` are not in them (request them with `--via`). Without any key, `kilo…`, `horde…`, `opencode-texte` and the `opencode` and `kilo-cli` agents remain. On Chinese sites, sign-up may require a local phone number.

## Not retained

Not retained for lack of a verified, lasting free offer:

- Mistral API: the free mode opens no API usage (HTTP 402, code 2314, until pay-as-you-go is enabled); the consumer terms outside the EEA reserve Studio and the API for businesses; two blog posts cite an "Experiment" plan that the documentation does not confirm (read on 13/12/2026); Codestral: model retired on 31/12/2026. Mistral remains reachable through `vibe`, `cf-mistral`, `nara-mistral` and `septor-mistral`.
- GitHub Models: closed on 30/07/2026.
- Hugging Face Inference Providers: no monthly credit for a free account.
- Together: a single $0 model, with no published limits or terms.
- Ollama Cloud, Chutes: pay-as-you-go or prepayment only.
- Kimi (Moonshot API, Kimi Code): minimum $1 top-up before the first call and no permanent free tier; Kimi Code: no free plan, subscriptions for interactive use only (read on 13/12/2026). Kimi is reachable only through `zylo-kimi`.
- Scaleway, Novita, Alibaba (90 days), Cerebras ($5 over 30 days), Sarvam, Volcengine, PPIO, Inferbase: one-time credit or trial.
- OpenAI: free daily tokens in exchange for data sharing (250,000 or 2.5 million depending on model and tier), but only with a positive prepaid balance.
- xAI: $150 per month in exchange for data sharing, but only after $5 already spent (offer possibly closed).
- Spark (iFlytek): terms limited to mainland China, the European Union named (read on 13/12/2026); `spark` disabled and removed from the profiles.
- Cohere: trial key, 1,000 calls per month in total; `cohere` stays disabled.
- OVHcloud: the key requires a payment method; anonymous access returns 429 (`ovhcloud` disabled).
- AIHubMix, Fireworks, MiniMax, StepFun, Infini-AI, Gitee AI: top-up, prepayment or no published free quota; watsonx: API not OpenAI-compatible.
- DeepInfra: pay per token, no published free quota (pricing and documentation read on 13/12/2026). Featherless: prepaid credits from $5, or a $25 monthly plan reserved for human chat (API traffic excluded), no free tier.
- Baidu ERNIE: no lasting free model confirmed; Tencent Hunyuan: one-time free one-year plan.
- Onomeo: official site dead (404), only third-party directories mention a free tier.
- MegaNova AI: recurring free tier, but its terms limit it to evaluation and interactive use (scripted calls prohibited).
- NavyAI: official pages inaccessible (403), free tier not verified, key behind a Discord sign-in.
- Logfare: shutdown announced for 17/12/2026; Discord account required.
- Lucidity: its terms (art. 4) prohibit use with an editor, an IDE or a coding agent.
- Empirio Labs: models shown as "Free", but start-up requires prepaid credits or a plan, no credit-free tier published.
- Morph: the free tier (200 requests per month) covers Fast Apply, WarpGrep and Compact; chat models are billed per token on prepayment.
- MiAPI: 100 requests per month, but web-grounded answers only, unsuited to summarising and reviewing code.
- Infron: :free models require a positive balance obtained by top-up (5 USD or more).
- Jamai Base: no documented OpenAI-compatible chat API.
- Rewind: no accessible official page and no proven inference API.
- Aion: the free tier requires a bank card verified by Stripe.
- OpenCode Zen as an API: reserved for the OpenCode client, already covered by `opencode`.
- Agents: Kiro (non-interactive mode reserved for paid plans), Amp (free in interactive mode only), Cursor CLI, Rovo Dev, Droid, Continue, Kimi, Junie, Auggie, Warp, Trae, OpenHands (no lasting free access in non-interactive mode), iFlow (closed), Freebuff 0.2.39 (free and ad-funded, but terminal interface only: no non-interactive option or command, sign-in required; its terms say some models collect data for advertising and training).

## Installing the agents

Install the agents you want (see each one's site), for example `npm i -g @openai/codex`, then run `codex` once to sign in. npm packages: `@kilocode/cli` (`kilo`, no sign-in), `@qwen-code/qwen-code` (`qwen`), `cline` (then `cline auth -p gemini -k <key>`), `@qoder-ai/qodercli` (`qoder`, then `/login`), `@tencent-ai/codebuddy-code` (`codebuddy`, sign-in on first launch); Crush and Goose: archive or script from their GitHub page; Aider: `uv tool install --python 3.12 aider-chat`. A disabled agent is enabled (`"actif": false` removed) after a successful real `agir` run.

## API keys

Copy into `.env` (see the installation section of the [README](../README.md)); fill in only the keys you want.

| Variable | Where to create it (free) | Workers |
|---|---|---|
| `GEMINI_API_KEY` | https://aistudio.google.com/apikey | `gemini…`, `gemma`, `gemini-cli`, `qwen-code`, `aider`, `goose`, `crush`, `cline` |
| `GROQ_API_KEY` | https://console.groq.com/keys | `groq…` |
| `ZAI_API_KEY` | https://z.ai/manage-apikey/apikey-list | `zai`, `zai-45` |
| `OPENROUTER_API_KEY` | https://openrouter.ai/settings/keys | `openrouter`, `or-…` |
| `CLOUDFLARE_API_TOKEN` | https://dash.cloudflare.com/profile/api-tokens (Workers AI permission) | `cloudflare`, `cf-…` |
| `CLOUDFLARE_ACCOUNT_ID` | account ID, shown on https://dash.cloudflare.com/ | `cloudflare`, `cf-…` |
| `AI_GATEWAY_API_KEY` | https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway (API keys) | `vercel…` |
| `NVIDIA_API_KEY` | https://build.nvidia.com/settings/api-keys | `nvidia`, `nvidia-qwen` |
| `SAMBANOVA_API_KEY` | https://cloud.sambanova.ai/apis | `sambanova`, `samba-gemma` |
| `REQUESTY_API_KEY` | https://app.requesty.ai/api-keys | `requesty…` |
| `ROUTEWAY_API_KEY` | https://routeway.ai/dashboard | `routeway…` |
| `TYPHOON_API_KEY` | https://playground.opentyphoon.ai/api-key | `typhoon…` |
| `SEALION_API_KEY` | https://playground.sea-lion.ai/api-key (trial key) | `sealion…` |
| `PLUGSKY_API_KEY` | https://plugsky.com/?start=1 | `plugsky…` |
| `MODELSCOPE_API_KEY` | https://modelscope.cn/my/myaccesstoken | `modelscope…` |
| `SILICONFLOW_API_KEY` | https://cloud.siliconflow.cn/account/ak | `siliconflow…` |
| `SPARK_API_KEY` | https://console.xfyun.cn/services/cbm (Spark Lite APIPassword) | `spark` |
| `BAZAARLINK_API_KEY` | https://bazaarlink.ai/keys | `bazaarlink`, `bazaarlink-qwen`, `bazaarlink-nemo` |
| `NAGA_API_KEY` | https://naga.ac/dashboard/api-keys | `naga-ac`, `naga-ac-gemma`, `naga-ac-muse` |
| `KENARI_API_KEY` | https://kenari.id/login | `kenari`, `kenari-laguna`, `kenari-lightning` |
| `NARA_API_KEY` | https://router.bynara.id/register | `nara`, `nara-subq`, `nara-mistral`, `nara-glm` |
| `ZYLO_API_KEY` | https://console.zyloai.net/ (Google sign-in, Basic plan) | `zylo-kimi`, `zylo-glm` |
| `SEPTOR_API_KEY` | https://septorlabs.com/register | `septor-mistral` |
| `KIOSAPI_API_KEY` | https://kiosapi.id/auth | `kiosapi`, `kiosapi-sealion` |
| `MELDPORT_API_KEY` | https://console.meldport.com/dashboard | `meldport`, `meldport-luna`, `meldport-minimax` |
| `ANYAPI_API_KEY` | https://dash.anyapi.ai/ | `anyapi` |
| `MIXLAYER_API_KEY` | https://console.mixlayer.com/app/api-keys | `mixlayer` |
| `OPPER_API_KEY` | https://platform.opper.ai | `opper` |
| `TOKENHARBOR_API_KEY` | https://tokenharbor.ai/login | `tokenharbor`, `tokenharbor-mimo`, `tokenharbor-muse` |
| `TWIGPINE_API_KEY` | https://twigpine.com/console/gateway/keys | `gitlawb`, `gitlawb-nemotron` |
| `SYNAP_API_KEY` | https://synap402.com/account.html | `synap` |
| `BEE_API_KEY` | https://workspace.bee.heossi.com/account/api-keys | `bee-heossi` |
| `NABH_API_KEY` | https://app.nabh.cloud/api-keys | `nabh-cloud` |
| `ZRO_API_KEY` | https://zro.moonmath.ai/api-keys (otherwise: account on zro.moonmath.ai, method and card requirements not stated) | `zro` |
| `HANZO_API_KEY` | https://platform.hanzo.ai | `hanzo` |
| `LLM7_API_KEY` | https://dash.llm7.io/ | `llm7` |
| `POLLINATIONS_API_KEY` | https://enter.pollinations.ai/ | `pollinations` |
| `FREEAI_API_KEY` | https://free.ai/account/?tab=api (key creation without purchase to be confirmed) | `free-ai`, `free-ai-raison` |
| `LLM_KIWI_API_KEY` | https://llm.kiwi/login (Google or GitHub sign-in) | `llm-kiwi` |
| `BYTEZ_API_KEY` | https://bytez.com/api | `bytez` |
| `DGRID_API_KEY` | https://dgrid.ai/api-keys (crypto wallet sign-in) | `dgrid` |
| `DREAMPROMPTING_API_KEY` | https://dreamprompting.com/account (Google sign-in) | `dreamprompting` |
| `DASHSCOPE_API_KEY` | https://modelstudio.console.alibabacloud.com/ (trial credit) | `alibaba` |
| `COHERE_API_KEY` | https://dashboard.cohere.com/api-keys (trial key) | `cohere` |
| `CEREBRAS_API_KEY` | https://cloud.cerebras.ai/ (trial credit) | `cerebras` |

Optional variables (dashboard, hook, alerts): see the optional variables section of the [README](../README.md).
