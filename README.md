# relais

Claude Code reste le chef : il découpe, écrit le brief, vérifie et décide. Des modèles gratuits ou locaux exécutent les tranches mécaniques, lisent les vidéos et résument les gros documents. Le quota Claude sert à la conception.

Un seul fichier, `relais.mjs`, sans dépendance (Node 18 ou plus ; Windows, macOS, Linux).

## Commandes

| Commande | Rôle |
|---|---|
| `node relais.mjs statut` | travailleurs disponibles |
| `node relais.mjs agir --brief b.md --dans <dossier> --critere "<cmd>" --essais 2` | un agent gratuit modifie le dossier ; le critère décide du succès |
| `node relais.mjs texte "question" --fichier a.md [--prive] [--sortie r.md]` | réponse texte : gros documents, résumés, traductions |
| `node relais.mjs video <url YouTube publique \| fichier> "question"` | Gemini regarde la vidéo |
| `node relais.mjs journal [n]` | dernières délégations, compte du jour |
| `node relais.mjs competence ~/.claude/skills` | installe la compétence `deleguer` pour Claude Code |

Codes de sortie : 0 succès, 1 erreur, 2 critère en échec, 3 décision requise, 4 aucun travailleur.

## Fonctionnement

- Les profils de `relais.config.json` donnent l'ordre de priorité. Un travailleur désactivé, absent, sans clé ou en pause quota est sauté.
- Quota atteint (HTTP 429, « rate limit »…) : le travailleur passe en pause (`pause_quota_min`) et le suivant prend la main.
- `agir` écrit le brief dans `.relais-brief.md`, lance l'agent en mode non interactif, lit son rapport `.relais-rapport.md`, puis range les deux dans le journal. Avec `--critere`, un échec renvoie la fin de sortie au travailleur suivant.
- Un travailleur qui a besoin d'une décision s'arrête et écrit « Décision requise » : code 3, Claude tranche.
- Le journal complet est dans `journal/` ; la console n'affiche que la fin, pour économiser le contexte de Claude.
- `--prive` n'utilise que les travailleurs locaux (`"local": true`, par exemple Ollama).

## Travailleurs prévus

| Nom | Type | Accès gratuit (décembre 2026) |
|---|---|---|
| opencode | agent | modèles gratuits d'OpenCode Zen (liste tournante) |
| codex | agent | Codex CLI avec un compte ChatGPT Free ou Go |
| agy | agent | Antigravity CLI, successeur de Gemini CLI ; désactivé tant que son mode script n'est pas vérifié |
| copilot | agent | Copilot CLI, petite allocation du plan Free ; désactivé par défaut |
| gemini-cli | agent | seulement avec une clé API ; désactivé par défaut |
| gemini | texte, vidéo | clé gratuite Google AI Studio |
| nim | texte | NVIDIA NIM, modèles ouverts |
| openrouter | texte | modèles `:free` |
| mistral | texte | offre « Experiment » |
| ollama | texte, local | modèle local : rien ne sort de la machine |

Les offres gratuites changent souvent et certaines entraînent leurs modèles sur les données reçues : aucun secret ni code confidentiel (utiliser `--prive`).

## Installation

1. Copier `env.exemple` en `.env` et remplir les clés utiles (`.env` est ignoré par git).
2. Installer les agents voulus, par exemple `npm i -g opencode-ai @openai/codex`, puis `codex login`.
3. `node relais.mjs statut`
4. `node relais.mjs competence ~/.claude/skills` (dossier des compétences de Claude Code)
5. Essais sans aucun modèle : `node test/essai.mjs`

## Limites

- Le relais ne fait jamais passer un abonnement Claude par un proxy : les conditions d'Anthropic l'interdisent depuis février 2026. Claude Code garde son abonnement ; seuls les travailleurs sont externes.
- Pas encore d'agent local (`agir --prive`) ni de vidéo locale de plus de 18 Mo.

## Licence

Apache-2.0
