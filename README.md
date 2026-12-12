# nissya

Claude Code reste le chef : il découpe, écrit le brief, vérifie et décide. Des modèles gratuits exécutent les tranches mécaniques, résument les longs journaux, relisent les diffs, dressent la carte d'un projet et regardent les vidéos. Le quota Claude sert à la conception.

`nissya.mjs` (le cœur) et les modules de `lib/` (tableau, file, meilleur de N), sans dépendance : Node 18 ou plus ; Windows, macOS, Linux.

## Commandes

| Commande | Rôle |
|---|---|
| `node nissya.mjs statut` | travailleurs disponibles, reste estimé du jour |
| `node nissya.mjs sonder [--via a,b]` | une question neutre à chaque travailleur texte configuré, sans cache : une ligne chacun, ok ou erreur et durée (valide les clés d'un coup) |
| `node nissya.mjs agir --brief b.md --dans <dossier> --critere "<cmd>" --essais 2` | un agent gratuit modifie le dossier ; le critère décide du succès |
| `node nissya.mjs meilleur --brief b.md --dans <dépôt> --critere "<cmd>" [--n 3]` | N agents en parallèle, chacun dans un worktree ; le diff du premier qui passe le critère est appliqué |
| `node nissya.mjs texte "question" --fichier a.md [--sortie r.md]` | réponse texte : gros documents, traductions ; `--fichier -` lit l'entrée standard |
| `node nissya.mjs resumer <fichier \| -> [--consigne "…"]` | journal ou sortie longue en 15 lignes : état final, erreurs avec leurs lignes, essais en échec |
| `node nissya.mjs relire [--dans <dépôt>] [--base <ref>]` | diff et fichiers non suivis : points douteux en `fichier:ligne — problème`, sinon « RAS » |
| `node nissya.mjs carte <dossier> [--sortie carte.md]` | carte du projet en 200 lignes au plus |
| `node nissya.mjs video <url YouTube publique \| fichier> "question"` | Gemini regarde la vidéo |
| `node nissya.mjs brief nouveau [code\|doc\|essais]` | gabarit de brief dans `brief.md`, sans écraser |
| `node nissya.mjs file ajouter <commande…>`, `file executer`, `file etat`, `file relancer <id>` | file d'attente de commandes nissya, exécutées une à une |
| `node nissya.mjs tableau [--port 4321]` | tableau de bord local |
| `node nissya.mjs journal [n]` | dernières délégations, compte du jour |
| `node nissya.mjs competence ~/.claude/skills` | installe la compétence `deleguer` pour Claude Code |

`node nissya.mjs aide` affiche toutes les commandes ; une option inconnue ou sans valeur est refusée (code 1).

Options : `--via a,b` (travailleurs imposés), `--discret` (seulement ceux qui n'entraînent pas sur les données), `--sans-cache`, `--sortie f`.

Codes de sortie : 0 succès, 1 erreur, 2 critère en échec, 3 décision requise, 4 aucun travailleur.

## Fonctionnement

- Les profils de `nissya.config.json` (`agir`, `texte`, `resumer`, `relire`, `carte`, `video`) donnent l'ordre de priorité. Un travailleur désactivé, absent, sans clé, en pause ou à sa limite est sauté.
- Limites : `rpm`, `rpj`, `tpm` et `tpj` sont comptées dans le journal sur des fenêtres glissantes de 60 s et de 24 h ; une limite atteinte est sautée avant l'appel. C'est une estimation : le fournisseur peut compter autrement. Quota réel atteint (HTTP 429…) : pause de `pause_quota_min` minutes, ou du délai de l'en-tête `Retry-After` s'il est plus court (sauf message « par jour »), puis le suivant prend la main. Un HTTP 5xx ou une coupure réseau passagère est repris une fois après `reprise_ms` (2 000 par défaut) ; un serveur éteint ne l'est pas. Pour un agent, seules les dernières lignes de sa sortie comptent : son travail peut citer « quota » sans en être un.
- `contexte` : une demande trop grosse pour le travailleur (caractères / 3,5) passe au suivant. `max_caracteres` borne toute demande ; `resumer` garde alors le début (20 %) et la fin (80 %).
- `--discret` ne garde que les travailleurs marqués `"entraine": false`. Par défaut : `opencode` (modèle sans rétention), et `ovhcloud` s'il est réactivé ; les autres entraînent (`true`) ou ne le disent pas (`null`).
- Cache : la clé contient la commande, les modèles des travailleurs visés et la demande : changer un modèle dans la config sert une réponse neuve. Les réponses de `texte`, `resumer`, `relire`, `carte` et `video` sont gardées `cache_heures` heures (24 par défaut) dans `journal/cache/`, puis supprimées à la prochaine écriture ; `--sans-cache` force l'appel.
- `agir` écrit le brief dans `.nissya-brief.md`, lance l'agent en mode non interactif, lit son rapport `.nissya-rapport.md`, puis range les deux dans le journal. Avec `--critere`, un échec renvoie la fin de sortie au travailleur suivant. Un travailleur qui a besoin d'une décision écrit « Décision requise » : code 3.
- `meilleur` exige un arbre git propre ; ses worktrees temporaires sont retirés à la fin.
- `file` : une tâche restée en cours quand son exécuteur s'est arrêté (plantage, redémarrage) est notée `interrompue` et n'est jamais relancée seule ; `file relancer <id>` la remet en attente.
- `journal/journal.jsonl` garde une ligne par appel (jetons, durée, économie estimée ; `journal` en donne le total du jour, et ignore une ligne corrompue) ; la console n'affiche que l'essentiel. Les sorties complètes vont dans `journal/AAAA-MM-JJ/` : un dossier de plus de `journal_jours` jours (30 par défaut, `0` : jamais) est supprimé à la sortie suivante ; `journal.jsonl` est gardé.
- Économie estimée : jetons traités par le travailleur moins ceux affichés au chef (caractères / 4 quand le fournisseur ne renvoie pas `usage`).

## Tableau

`node nissya.mjs tableau` sert une page en lecture seule sur `http://127.0.0.1:4321/` (hôte local seulement), en un seul fichier sans ressource externe : thème clair ou sombre (suit le système, bouton pour changer), adaptée au téléphone.

- Bandeau d'alerte si une décision attend, indicateurs du jour (appels, jetons, économie, fournisseurs disponibles).
- Activité des 14 derniers jours par résultat (réussi, cache, quota, échec), économies estimées.
- Fournisseurs en cartes : état, pause et sa raison, jauges de requêtes et de jetons du jour, répartition des résultats, durée moyenne ; filtres (utilisables, disponibles, en pause, à configurer) et recherche.
- Dernières délégations ; « Sortie » ouvre la sortie complète dans un tiroir (Échap pour fermer, bouton Copier).
- Avec `HISTORIQUE_AGENT` (dans `.env`), consommation de l'orchestrateur par jour, par projet et par modèle (le cache lu n'est pas tracé, il écraserait l'échelle). Pour Claude Code : `HISTORIQUE_AGENT=~/.claude/projects`.

Actualisation toutes les 30 s ; le bouton du haut force un rafraîchissement.

## Travailleurs (décembre 2026)

Les offres gratuites changent souvent et la plupart entraînent leurs modèles sur les données reçues ou n'en disent rien : aucun secret ni code confidentiel. Limites, modèles de rechange et sources : champs `note` et `source` de chaque travailleur dans `nissya.config.json`.

| Nom | Type | Accès gratuit | Entraîne |
|---|---|---|---|
| opencode | agent | modèles gratuits d'OpenCode Zen (liste tournante), sans connexion | non pour le modèle choisi (sans rétention) |
| codex | agent | Codex CLI avec un compte ChatGPT Free ou Go | ? |
| agy | agent | Antigravity CLI, successeur de Gemini CLI, compte Google personnel | ? |
| vibe | agent | Mistral Vibe, plan gratuit | oui |
| copilot | agent | Copilot CLI, une cinquantaine de requêtes par mois ; désactivé | ? |
| gemini-cli | agent | seulement avec une clé API ; désactivé | oui |
| gemini | texte, vidéo | clé Google AI Studio | oui |
| groq | texte | 1 000 requêtes par jour, 8 000 jetons par minute | ? |
| zai | texte | modèles GLM Flash | ? |
| openrouter | texte | modèles `:free`, 50 requêtes par jour | selon le modèle |
| cloudflare | texte | 10 000 neurones par jour | ? |
| vercel | texte | crédit mensuel, modèles à prix nul | ? |
| sambanova | texte | 20 requêtes par jour | ? |
| ovhcloud | texte | sans clé ni compte, 2 requêtes par minute annoncées ; désactivé (429 dès le premier appel) | non (données non stockées) |
| alibaba, cohere, cerebras | texte | crédits d'essai ; désactivés | ? |

Non retenus faute d'offre gratuite vérifiée : API Mistral (payante), GitHub Models (fermé le 30/07/2026), Hugging Face, Together, Ollama Cloud, NVIDIA NIM, Codestral, Scaleway, SiliconFlow, Chutes, LLM7, Pollinations.

## Installation

1. Copier `env.exemple` en `.env` et remplir les clés utiles (`.env` est ignoré par git).
2. Installer les agents voulus (voir le site de chacun), par exemple `npm i -g @openai/codex` puis `codex` une fois pour se connecter.
3. `node nissya.mjs statut`, puis `node nissya.mjs sonder` : une ligne par travailleur texte, ok ou l'erreur reçue (clé refusée, modèle inconnu, quota)
4. `node nissya.mjs competence ~/.claude/skills` (dossier des compétences de Claude Code)
5. Essais sans aucun modèle : `node test/essai.mjs`

## Limites

- nissya ne fait jamais passer un abonnement Claude par un proxy : les conditions d'Anthropic l'interdisent depuis février 2026. Claude Code garde son abonnement ; seuls les travailleurs sont externes.
- Limites et économies sont estimées à partir du journal local.
- Pas encore de vidéo locale de plus de 18 Mo.

## Licence

Apache-2.0
