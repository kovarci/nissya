# Travailleurs (décembre 2026)

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

- [Travailleurs disponibles](#travailleurs-disponibles)
- [Non retenus](#non-retenus)
- [Installer les agents](#installer-les-agents)
- [Clés d'API](#clés-dapi)

## Travailleurs disponibles

Les offres gratuites changent souvent et la plupart entraînent leurs modèles sur les données reçues ou n'en disent rien : aucun secret ni code confidentiel. Limites, modèles de rechange et sources : champs `note` et `source` de chaque travailleur dans `nissya.config.json`.

| Travailleurs | Modèles | Accès gratuit | Entraîne |
|---|---|---|---|
| `opencode` (agent) | gratuits d'OpenCode Zen, liste tournante | sans connexion | non pour le modèle choisi (sans rétention) |
| `opencode-texte` (texte, en ligne de commande) | DeepSeek V4.1 Flash gratuit d'OpenCode Zen | sans connexion, même compte que `opencode` | non (rétention nulle) |
| `codex` (agent) | choisi par Codex CLI | compte ChatGPT Free ou Go | ? |
| `agy` (agent) | choisi par Antigravity CLI, successeur de Gemini CLI | compte Google personnel | ? |
| `vibe` (agent) | Mistral Vibe | plan gratuit | oui |
| `copilot` (agent) | choisi par Copilot CLI | une cinquantaine de requêtes par mois ; désactivé | ? |
| `gemini-cli` (agent) | Gemini | seulement avec une clé API ; désactivé | oui |
| `kilo-cli` (agent) | gratuits de Kilo Gateway (`kilo/kilo-auto/free`) | sans clé ni compte, même quota que `kilo` | oui |
| `qwen-code`, `aider`, `goose`, `crush`, `cline` (agents) | Gemini 3.8 Flash | clé Google AI Studio, même quota que `gemini` ; désactivés jusqu'à un essai réel | oui |
| `qoder`, `codebuddy` (agents) | choisis par le plan | compte gratuit (connexion une fois), quotas modestes ; désactivés jusqu'à un essai réel | ? |
| `gemini`, `gemini-36`, `gemini-4h`, `gemini-lite`, `gemini-31lite`, `gemini-25lite`, `gemma` | Gemini 3.8 Flash, 3.6 Flash, 4 Hydrogen, 3.5, 3.1 et 2.5 Flash-Lite ; Gemma 4 31B | clé Google AI Studio, quota propre à chaque modèle ; vidéo sauf `gemma` | oui |
| `groq`, `groq-20b`, `groq-llama`, `groq-qwen` | gpt-oss 120B et 20B, Llama 3.3 70B, Qwen 3.8 27B | environ 1 000 requêtes par jour et 8 000 jetons par minute par modèle | non (sauf `groq-qwen`, en préversion : ?) |
| `zai`, `zai-45` | GLM-4.7-Flash, GLM-4.5-Flash | modèles Flash gratuits | non |
| `openrouter`, `or-nemotron-ult`, `or-flint`, `or-nemotron-lt`, `or-nemotron-vl`, `or-gemma-31b`, `or-gemma-26b`, `or-toolcall`, `or-lfm` | Muse Ember 1.1, Nemotron 3 Ultra, Flint 1.1, Nemotron 3.5 Lightning et Super VL, Gemma 4 31B et 26B, ToolCall, LFM 3 1.7B | modèles `:free`, 50 requêtes par jour pour tout le compte | selon le modèle |
| `cloudflare`, `cf-gemma`, `cf-glm`, `cf-qwen-coder`, `cf-llama`, `cf-mistral` | gpt-oss-120b, Gemma 4 26B, GLM-4.7-Flash, Qwen 2.5 Coder 32B, Llama 3.3 70B, Mistral Small 3.1 24B | 10 000 neurones par jour pour tout le compte | non (pas d'entraînement, rétention nulle) |
| `vercel`, `vercel-muse`, `vercel-subq`, `vercel-flint`, `vercel-toolcall` | Nemotron 3.5 Lightning, Muse Ember 1.1, SubQ Savant 1.4 (4 M de contexte), Flint 1.1, ToolCall | crédit mensuel, modèles à prix nul | possible (plan Hobby) |
| `nvidia`, `nvidia-qwen` | gpt-oss-120b, Qwen 2.5 Coder 32B | clé de développeur, 40 requêtes par minute (à confirmer) | oui (essai : contenu réutilisé pour améliorer les produits) |
| `modelscope`, `modelscope-qwen` | DeepSeek V4.1 Flash, Qwen 3.8 27B | environ 2 000 appels par jour (à confirmer) ; site chinois | ? |
| `siliconflow`, `siliconflow-xing` | GLM-Z1 9B, Xing 4.1 | modèles gratuits ; site chinois | ? |
| `sambanova`, `samba-gemma` | gpt-oss-120b, Gemma 4 31B | 20 requêtes par jour par modèle | ? |
| `kilo`, `kilo-ultra`, `kilo-muse`, `kilo-nemotron`, `kilo-flint` | choix automatique de Kilo, Nemotron 3 Ultra, Muse Ember 1.1, Nemotron 3.5 Super VL, Flint 1.1 | sans clé ni compte, 200 requêtes par heure et par adresse IP pour tous les modèles gratuits | oui |
| `requesty`, `requesty-gemma`, `requesty-laguna` | Nemotron 3 Ultra, Gemma 4 31B, Laguna M.1 | modèles à 0 $, 20 requêtes par minute et 200 par jour pour le compte | possible sur le forfait gratuit (modèles « Training Permitted »), fournisseurs à confirmer |
| `routeway`, `routeway-dark` | deux variantes de Gemma 4 26B | modèles `:free`, 200 requêtes par jour et 5 par minute pour le compte | ? |
| `typhoon`, `typhoon-12b` | Typhoon 2.5 30B, Typhoon 2.1 12B | 200 requêtes par minute par modèle ; thaï et anglais | oui (conditions) |
| `sealion`, `sealion-llama` | Qwen SEA-LION 4.5 27B, Llama SEA-LION 3.5 70B (raisonnement) | clé d'essai (une par personne, connexion Google), 10 requêtes par minute | oui (conditions de 2024) |
| `plugsky`, `plugsky-micro` | modèles maison | 100 requêtes et 50 000 jetons par jour, une requête à la fois | ? |
| `horde`, `horde-qwen38` | Qwen 4 35B, Qwen 3.8 Flash Next (selon les bénévoles) | réseau de bénévoles AI Horde, sans clé ; file d'attente | les bénévoles voient les demandes |
| `spark` | Spark Lite | entrée de 8 000 jetons ; site chinois ; désactivé : conditions limitées à la Chine continentale | oui |
| `bazaarlink`, `bazaarlink-qwen`, `bazaarlink-nemo` | DeepSeek Flash, Qwen 3.7 Flash, Nemotron 3.5 Lightning | modèles `:free`, 10 requêtes par minute et 60 unités pondérées par jour pour le compte ; e-mail, sans carte | ? (éviter le modèle Beam Contributor) |
| `naga-ac`, `naga-ac-gemma`, `naga-ac-muse` | Nemotron 3 Ultra, Gemma 4 31B, Muse Ember 1.1 | modèles `:free`, 10 requêtes par minute et 100 par jour pour le compte ; e-mail, sans carte | ? |
| `kenari`, `kenari-laguna`, `kenari-lightning` | Nemotron 3 Ultra, Laguna XS 2.1, Nemotron 3.5 Lightning | modèles `:free`, 5 requêtes par minute et 50 par jour pour un compte neuf ; e-mail, sans carte | ? |
| `nara`, `nara-subq`, `nara-mistral`, `nara-glm` | Muse Ember 1.1, SubQ Savant 1.4 (4 M de contexte), Mistral Medium, GLM 5.3 Flash | plan Free permanent, 7 millions de jetons par jour et 15 requêtes par minute pour le compte ; e-mail ou Google, sans carte | ? |
| `zylo-kimi`, `zylo-glm` | Kimi K3.1 Pro, GLM 5.3 Flash | plan Basic à 0 $ par mois, 10 requêtes par minute, 7 200 par jour et 200 000 jetons par jour pour le compte ; connexion Google, sans carte | ? |
| `septor-mistral` | Mistral Large (2512) | 50 requêtes et 250 000 jetons par jour, 20 par minute ; sans carte ; palier servi par des tiers | ? |
| `kiosapi`, `kiosapi-sealion` | Gemma 4 26B, SEA-LION 27B | 50 requêtes par jour et 5 par minute pour le compte, sortie de 2 048 jetons au plus ; Google ou e-mail vérifié | ? |
| `meldport`, `meldport-luna`, `meldport-minimax` | DeepSeek V4.1 Flash, GPT-6 Luna, MiniMax M3.1 Flash | modèles `:free`, 3 millions de jetons par mois pour le compte ; e-mail vérifié, sans téléphone | ? |
| `anyapi` | Qwen 3.8 27B | 100 000 jetons maison par jour, usage d'évaluation à faible volume ; modèles `:free` à confirmer ; e-mail, sans carte | ? |
| `mixlayer` | Qwen 3.5 4B | un modèle gratuit sans crédit prépayé, limites non publiées ; petit modèle | non par défaut |
| `opper` | Gemma 4 31B | modèle gratuit sans plafond publié ; inscription sans carte | non (catalogue de l'API) |
| `tokenharbor`, `tokenharbor-mimo`, `tokenharbor-muse` | DeepSeek V4.1 Flash, MiMo V2.6 Flash, Muse Ember 1.1 | modèles `:free`, 60 requêtes par minute, allocation sur 7 jours glissants ; routes gratuites à activer dans le tableau de bord ; sans carte | oui (fournisseurs des modèles gratuits) |
| `gitlawb`, `gitlawb-nemotron` | MiMo V2.6 Pro, Nemotron 3.5 Super VL | 30 requêtes par fenêtre de 5 h pour MiMo, Nemotron `:free` ; e-mail, Google, GitHub ou X, sans carte | ? |
| `synap` | Qwen3 Coder 30B | 100 000 jetons et 50 requêtes par jour la première semaine, puis 50 000 et 10 ; 10 requêtes par minute ; sans carte | non (API) |
| `bee-heossi` | Bee Cell | 2 millions de jetons par mois par fenêtres de 5 h ; e-mail, sans carte | oui par défaut (désactivable) |
| `nabh-cloud` | gpt-oss-20b | 50 crédits par mois (environ 5 millions de jetons d'entrée), 500 requêtes par jour, 5 par minute ; e-mail, sans carte | non |
| `zro` | DeepSeek V4.1 Flash | usage quotidien gratuit, aucun plafond publié ; inscription et carte non précisées | ? (requêtes gratuites hors garantie) |
| `hanzo` | enso-auto (routeur) | 50 requêtes par jour ; API sur le plan Free à confirmer ; e-mail, sans carte | non par défaut |
| `llm7`, `pollinations` | sélecteur par défaut, GPT-5.4 nano | gratuité non confirmée ; désactivés | ? |
| `ovhcloud` | gpt-oss-120b | sans clé ni compte, 2 requêtes par minute annoncées ; désactivé (429 dès le premier appel) | non (données non stockées) |
| `free-ai`, `free-ai-raison` | alias auto-coding et auto-reasoning (moteur Qwen maison) | plan Free, 30 000 jetons par jour et 1 000 requêtes par mois ; clé sans achat à confirmer ; désactivé | non (CGU §6) |
| `llm-kiwi` | routeur auto | gratuit sans carte, aucun plafond publié ; hôte injoignable le 13/12 ; désactivé | ? |
| `bytez` | Qwen3 4B (petits modèles) | 1 $ de crédit renouvelé toutes les 4 semaines, 1 requête à la fois ; en-tête de clé à tester ; désactivé | ? |
| `dgrid` | routeur gratuit dgridai/free | 100 requêtes par jour et 10 par minute ; clé par portefeuille crypto ; désactivé | ? |
| `dreamprompting` | gpt-oss-120b (via Groq), 30 modèles gratuits | 500 000 jetons et 5 000 requêtes par jour, 100 par minute ; connexion Google ; désactivé (bots interdits sans permission) | ? |
| `alibaba`, `cohere`, `cerebras` | Qwen Plus, Command A, Qwen 3.8 27B | crédits d'essai ; désactivés | ? (cerebras : non) |

Les rechanges d'un fournisseur suivent son modèle principal dans les profils ; `or-toolcall`, `or-lfm`, `vercel-toolcall` et `sealion-llama` n'y figurent pas (à demander avec `--via`). Sans aucune clé, restent `kilo…`, `horde…`, `opencode-texte` et les agents `opencode` et `kilo-cli`. Sur les sites chinois, l'inscription peut exiger un numéro de téléphone local.

## Non retenus

Non retenus faute d'offre gratuite durable vérifiée :

- API Mistral : le mode gratuit n'ouvre aucun usage d'API (HTTP 402, code 2314, tant que le paiement à l'usage n'est pas activé) ; les conditions consommateurs hors EEE réservent Studio et l'API aux entreprises ; deux articles de blog citent un plan « Experiment » que la documentation ne confirme pas (lu le 13/12/2026) ; Codestral : modèle retiré le 31/12/2026. Mistral reste joignable par `vibe`, `cf-mistral`, `nara-mistral` et `septor-mistral`.
- GitHub Models : fermé le 30/07/2026.
- Hugging Face Inference Providers : aucun crédit mensuel pour un compte gratuit.
- Together : un seul modèle à 0 $, sans limites ni conditions publiées.
- Ollama Cloud, Chutes : paiement à l'usage ou prépaiement seulement.
- Kimi (API Moonshot, Kimi Code) : recharge minimale de 1 $ avant le premier appel et aucun palier gratuit permanent ; Kimi Code : aucun forfait gratuit, abonnements pour usage interactif seulement (lu le 13/12/2026). Kimi n'est joignable que par `zylo-kimi`.
- Scaleway, Novita, Alibaba (90 jours), Cerebras (5 $ sur 30 jours), Sarvam, Volcengine, PPIO, Inferbase : crédit ou essai unique.
- OpenAI : jetons quotidiens offerts contre le partage des données (250 000 ou 2,5 millions selon le modèle et le palier), mais seulement avec un solde prépayé positif.
- xAI : 150 $ par mois contre le partage des données, mais seulement après 5 $ déjà dépensés (offre peut-être close).
- Spark (iFlytek) : conditions limitées à la Chine continentale, l'Union européenne citée (lu le 13/12/2026) ; `spark` désactivé et retiré des profils.
- Cohere : clé d'essai, 1 000 appels par mois en tout ; `cohere` reste désactivé.
- OVHcloud : la clé exige un moyen de paiement ; l'accès anonyme répond 429 (`ovhcloud` désactivé).
- AIHubMix, Fireworks, MiniMax, StepFun, Infini-AI, Gitee AI : recharge, prépaiement ou aucun quota gratuit publié ; watsonx : API non compatible OpenAI.
- DeepInfra : paiement au jeton, aucun quota gratuit publié (tarifs et documentation lus le 13/12/2026). Featherless : crédits prépayés dès 5 $, ou forfait de 25 $ par mois réservé au chat humain (trafic d'API exclu), aucun palier gratuit.
- Baidu ERNIE : aucun modèle gratuit durable confirmé ; Tencent Hunyuan : forfait gratuit unique d'un an.
- Onomeo : site officiel mort (404), seuls des annuaires tiers parlent d'un palier gratuit.
- MegaNova AI : palier gratuit récurrent, mais ses conditions le limitent à l'évaluation et à l'usage interactif (appels par script interdits).
- NavyAI : pages officielles inaccessibles (403), palier gratuit non vérifié, clé derrière une connexion Discord.
- Logfare : fermeture annoncée pour le 17/12/2026 ; compte Discord obligatoire.
- Lucidity : ses conditions (art. 4) interdisent l'usage avec un éditeur, un IDE ou un agent de code.
- Empirio Labs : modèles affichés « Free » mais démarrage par crédits prépayés ou plan, aucun palier sans crédit publié.
- Morph : le palier gratuit (200 requêtes par mois) couvre Fast Apply, WarpGrep et Compact ; les modèles de chat sont facturés au jeton en prépayé.
- MiAPI : 100 requêtes par mois, mais des réponses ancrées sur le web seulement, inadaptées au résumé et à la relecture de code.
- Infron : les modèles :free exigent un solde positif obtenu par recharge (5 USD ou plus).
- Jamai Base : aucune API de chat compatible OpenAI documentée.
- Rewind : aucune page officielle accessible ni API d'inférence prouvée.
- Aion : le palier gratuit exige une carte bancaire vérifiée par Stripe.
- OpenCode Zen en API : réservé au client OpenCode, déjà couvert par `opencode`.
- Agents : Kiro (mode non interactif réservé aux plans payants), Amp (gratuit en interactif seulement), Cursor CLI, Rovo Dev, Droid, Continue, Kimi, Junie, Auggie, Warp, Trae, OpenHands (aucun accès gratuit durable en mode non interactif), iFlow (fermé), Freebuff 0.2.39 (gratuit financé par la publicité, mais interface de terminal seulement : aucune option ni commande non interactive, connexion exigée ; ses conditions disent que certains modèles collectent des données pour la publicité et l'entraînement).

## Installer les agents

Installer les agents voulus (voir le site de chacun), par exemple `npm i -g @openai/codex` puis `codex` une fois pour se connecter. Paquets npm : `@kilocode/cli` (`kilo`, sans connexion), `@qwen-code/qwen-code` (`qwen`), `cline` (puis `cline auth -p gemini -k <clé>`), `@qoder-ai/qodercli` (`qoder`, puis `/login`), `@tencent-ai/codebuddy-code` (`codebuddy`, connexion au premier lancement) ; Crush et Goose : archive ou script de leur page GitHub ; Aider : `uv tool install --python 3.12 aider-chat`. Un agent désactivé s'active (`"actif": false` retiré) après un `agir` réel réussi.

## Clés d'API

À copier dans `.env` (voir [Installation](../README.md#installation)) ; ne remplir que les clés voulues.

| Variable | Où la créer (gratuit) | Travailleurs |
|---|---|---|
| `GEMINI_API_KEY` | https://aistudio.google.com/apikey | `gemini…`, `gemma`, `gemini-cli`, `qwen-code`, `aider`, `goose`, `crush`, `cline` |
| `GROQ_API_KEY` | https://console.groq.com/keys | `groq…` |
| `ZAI_API_KEY` | https://z.ai/manage-apikey/apikey-list | `zai`, `zai-45` |
| `OPENROUTER_API_KEY` | https://openrouter.ai/settings/keys | `openrouter`, `or-…` |
| `CLOUDFLARE_API_TOKEN` | https://dash.cloudflare.com/profile/api-tokens (droit Workers AI) | `cloudflare`, `cf-…` |
| `CLOUDFLARE_ACCOUNT_ID` | identifiant du compte, affiché sur https://dash.cloudflare.com/ | `cloudflare`, `cf-…` |
| `AI_GATEWAY_API_KEY` | https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway (clés d'API) | `vercel…` |
| `NVIDIA_API_KEY` | https://build.nvidia.com/settings/api-keys | `nvidia`, `nvidia-qwen` |
| `SAMBANOVA_API_KEY` | https://cloud.sambanova.ai/apis | `sambanova`, `samba-gemma` |
| `REQUESTY_API_KEY` | https://app.requesty.ai/api-keys | `requesty…` |
| `ROUTEWAY_API_KEY` | https://routeway.ai/dashboard | `routeway…` |
| `TYPHOON_API_KEY` | https://playground.opentyphoon.ai/api-key | `typhoon…` |
| `SEALION_API_KEY` | https://playground.sea-lion.ai/api-key (clé d'essai) | `sealion…` |
| `PLUGSKY_API_KEY` | https://plugsky.com/?start=1 | `plugsky…` |
| `MODELSCOPE_API_KEY` | https://modelscope.cn/my/myaccesstoken | `modelscope…` |
| `SILICONFLOW_API_KEY` | https://cloud.siliconflow.cn/account/ak | `siliconflow…` |
| `SPARK_API_KEY` | https://console.xfyun.cn/services/cbm (APIPassword de Spark Lite) | `spark` |
| `BAZAARLINK_API_KEY` | https://bazaarlink.ai/keys | `bazaarlink`, `bazaarlink-qwen`, `bazaarlink-nemo` |
| `NAGA_API_KEY` | https://naga.ac/dashboard/api-keys | `naga-ac`, `naga-ac-gemma`, `naga-ac-muse` |
| `KENARI_API_KEY` | https://kenari.id/login | `kenari`, `kenari-laguna`, `kenari-lightning` |
| `NARA_API_KEY` | https://router.bynara.id/register | `nara`, `nara-subq`, `nara-mistral`, `nara-glm` |
| `ZYLO_API_KEY` | https://console.zyloai.net/ (connexion Google, plan Basic) | `zylo-kimi`, `zylo-glm` |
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
| `ZRO_API_KEY` | https://zro.moonmath.ai/api-keys (autre : compte sur zro.moonmath.ai, méthode et carte non précisées) | `zro` |
| `HANZO_API_KEY` | https://platform.hanzo.ai | `hanzo` |
| `LLM7_API_KEY` | https://dash.llm7.io/ | `llm7` |
| `POLLINATIONS_API_KEY` | https://enter.pollinations.ai/ | `pollinations` |
| `FREEAI_API_KEY` | https://free.ai/account/?tab=api (création de la clé sans achat à confirmer) | `free-ai`, `free-ai-raison` |
| `LLM_KIWI_API_KEY` | https://llm.kiwi/login (connexion Google ou GitHub) | `llm-kiwi` |
| `BYTEZ_API_KEY` | https://bytez.com/api | `bytez` |
| `DGRID_API_KEY` | https://dgrid.ai/api-keys (connexion par portefeuille crypto) | `dgrid` |
| `DREAMPROMPTING_API_KEY` | https://dreamprompting.com/account (connexion Google) | `dreamprompting` |
| `DASHSCOPE_API_KEY` | https://modelstudio.console.alibabacloud.com/ (crédit d'essai) | `alibaba` |
| `COHERE_API_KEY` | https://dashboard.cohere.com/api-keys (clé d'essai) | `cohere` |
| `CEREBRAS_API_KEY` | https://cloud.cerebras.ai/ (crédit d'essai) | `cerebras` |

Variables facultatives (tableau, crochet, alertes) : voir [Variables facultatives](../README.md#variables-facultatives).
