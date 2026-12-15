# Conditions d'utilisation

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

Lecture des conditions publiées à la date indiquée (13/12/2026 ; 15/12/2026 pour les passerelles de la fin du tableau), pas un avis juridique. Chaque travailleur de `nissya.config.json` porte l'URL lue (`conditions`) et la date (`verifie`). `conforme` : l'usage par API ou par l'agent officiel est prévu ; `zone grise` : la page ne le dit pas ou une clause pose question (reprise dans `note`) ; `interdit` : clause contraire, le travailleur est désactivé et absent des profils.

| Fournisseur | Verdict | Point d'attention |
|---|---|---|
| Google (`gemini…`, `gemma`) | zone grise | dans l'EEE, au Royaume-Uni et en Suisse les termes des services payants (pas d'entraînement) s'appliquent au quota gratuit, la page des tarifs dit encore oui ; pas de client mis à disposition de tiers avec le palier gratuit |
| Antigravity (`agy`) | conforme | mode headless et appel comme sous-agent permis ; Google peut relire les interactions (réglage) |
| Groq, Cloudflare | conforme | pas d'entraînement sur les entrées et sorties ; plusieurs comptes pour contourner les limites interdit |
| OpenRouter | conforme | l'entraînement dépend du fournisseur du modèle gratuit ; les conditions parlent de crédits achetés |
| Z.ai | conforme | entraînement exclu sauf abus et sécurité ; le forfait de code est réservé aux outils officiels (non utilisé) |
| Kilo, OpenCode, Requesty | conforme | passerelle anonyme de Kilo documentée ; modèles gratuits d'OpenCode réservés à son client ; Requesty : entraînement possible sur les modèles « Training Permitted » du forfait gratuit |
| Copilot CLI, Cerebras | conforme | Copilot : mode programmatique du plan Free, entraînement par défaut (retrait possible) ; Cerebras : essai de 5 $ sur 30 jours (désactivé) |
| NVIDIA, Vercel, SambaNova | zone grise | NVIDIA : essai « internal testing and evaluation », palier non chiffré ; Vercel : plan Hobby, contenu utilisable pour entraîner ses modèles ; SambaNova : conditions muettes sur le gratuit, modèles « Preview » |
| Mistral Vibe, Codex, Qoder, CodeBuddy | zone grise | quota gratuit non chiffré ; le mode non interactif n'est pas prévu pour le plan gratuit (Codex : Plus et au-dessus) ou l'extraction automatisée est interdite |
| ModelScope, SiliconFlow | zone grise | ModelScope : compte Alibaba Cloud vérifié, produit « non commercial » ; SiliconFlow : le `.cn` exige identité chinoise et Alipay |
| Alibaba, Cohere | zone grise | crédit unique ; clé d'essai non commerciale (désactivés) |
| Routeway, OpenTyphoon, SEA-LION, Plugsky, AI Horde, LLM7, Pollinations, OVHcloud | zone grise | gratuit pour le développement et les essais, conditions muettes ou illisibles, hébergeur amont non cadré ; AI Horde : des bénévoles peuvent lire les prompts |
| BazaarLink, NagaAI, kenari, Kiosapi, Meldport, LLM.Kiwi, Zylo, Septor | conforme | passerelles à clé ; selon la page : comptes multiples, partage ou revente des clés, contournement des limites interdits ; aucune n'entraîne ou la page n'en dit rien, l'amont n'est pas garanti ; Zylo : comptes « liés » par usage corrélé ; LLM.Kiwi désactivé |
| Free.ai, Mixlayer, Opper, Synap, Hanzo, nabh.cloud | conforme | la page dit ne pas entraîner sur les prompts (par défaut ou sans consentement) ; selon la page : partage de compte, comptes multiples ou contournement des limites interdits ; Free.ai désactivé |
| Token Harbor, Heossi Bee, Zro, DGrid | conforme | entraînement possible : routes gratuites de Token Harbor, « Improve Bee » actif par défaut (désactivable), plan Free de Zro hors des clauses de non-entraînement, contenu traité par DGrid pour améliorer le service (désactivé) ; Bee : bancs d'essai interdits sans accord écrit, `banc` le saute |
| AnyAPI, Twigpine (`gitlawb`), NaraRouter, Bytez, DreamPrompting | zone grise | AnyAPI : licence pour les besoins professionnels internes, plan Free pour l'évaluation et le faible volume ; Twigpine : page provisoire ; NaraRouter : seule la page de confidentialité lue, muette sur l'entraînement ; Bytez : aucune page de conditions chargée ; DreamPrompting : systèmes automatisés interdits sans permission (ces deux derniers désactivés) |
| Spark | interdit | conditions limitées à la Chine continentale, l'Union européenne citée (désactivé) |

Familles demandées : GLM par `zai`, `zai-45`, `cf-glm`, `nara-glm` et `zylo-glm` ; Mistral par `cf-mistral`, `nara-mistral`, `septor-mistral` et l'agent `vibe` ; Kimi par `zylo-kimi` seulement.
