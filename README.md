# nissya

[![Licence Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
![Node 18 ou plus](https://img.shields.io/badge/node-%E2%89%A5%2018-339933.svg)
![Zéro dépendance](https://img.shields.io/badge/d%C3%A9pendances-0-brightgreen.svg)

Outil en ligne de commande qui confie à des modèles et agents de code gratuits le travail lourd d'un agent de code payant, pour les développeurs qui veulent économiser son quota.

Claude Code reste le chef : il découpe, écrit le brief, vérifie et décide. Des modèles gratuits exécutent les tranches mécaniques, résument les longs journaux, relisent les diffs, dressent la carte d'un projet et regardent les vidéos. Le quota Claude sert à la conception.

- **Économie de jetons mesurée.** Les filtres de `lancer` réduisent de 81 % la sortie lue par le chef (28 sorties réelles ou documentées, 110 049 jetons estimés ramenés à 21 360, mesure du 15/12/2026). Chaque appel note au journal les jetons épargnés.
- **Utilisable sans aucune clé.** Sans clé restent `kilo…`, `horde…`, `opencode-texte` et les agents `opencode` et `kilo-cli` ; des dizaines d'autres travailleurs gratuits s'ajoutent avec une clé. L'ordre suit les réussites mesurées et saute ceux qui sont à leur limite.
- **Crochet sans appel de modèle.** Les tests, builds, linters et installations de l'agent passent par `lancer` : code de sortie, erreurs et fin de sortie seulement ; la sortie complète reste dans le journal local.
- **Tableau de bord local.** Économies, fournisseurs, activité et dernières délégations sur `127.0.0.1`, en un seul fichier sans ressource externe.
- **Pause et décisions.** Un agent gratuit qui a besoin d'un choix s'arrête à sa question ; la réponse, en ligne de commande ou depuis le tableau, relance sa conversation.

## Exemple

```console
$ node nissya.mjs statut
Travailleurs (ordre de priorité : voir les profils) :
  opencode         agent  ok                             opencode/deepseek-v4.1-flash-free
  opencode-texte   texte  ok                             opencode/deepseek-v4.1-flash-free réussite 2/2
  kilo-cli         agent  ok                             kilo/kilo-auto/free      réussite 1/1
  gemini           texte  clé GEMINI_API_KEY absente     gemini-3.8-flash
  groq             texte  clé GROQ_API_KEY absente       openai/gpt-oss-120b      reste ~1000/jour (rpj)
  …

$ node nissya.mjs lancer -- git log -n 60
code 0, 0,1 s, 661 lignes, sortie complète : journal/2026-12-15/161013-lancer.txt
84ace3b 2026-12-15 Documente les conditions des passerelles et les filtres go, dotnet et maven dans le README
283d20a 2026-12-15 Consigne les conditions d'utilisation des passerelles restantes et exige le champ dans les essais
…
… 620 lignes omises (filtre git-log), voir journal/2026-12-15/161013-lancer.txt

$ node nissya.mjs agir --brief brief.md --dans . --critere "node test/essai.mjs" --essais 2
```

Avec `agir`, un agent gratuit modifie le dossier et la commande du critère décide du succès (code 0, ou 2 si le critère échoue).

## Sommaire

- [Installation](#installation)
- [Commandes](#commandes)
- [Fonctionnement en bref](#fonctionnement-en-bref)
- [Crochet](#crochet)
- [Variables facultatives](#variables-facultatives)
- [Documentation](#documentation)
- [Sécurité](#sécurité)
- [Limites](#limites)
- [Licence](#licence)

## Installation

`nissya.mjs` (le cœur) et les modules de `lib/` (tableau, file, meilleur de N), sans dépendance : Node 18 ou plus ; Windows, macOS, Linux. Aucune installation npm : cloner le dépôt suffit.

1. Copier `env.exemple` en `.env` (ignoré par git) et ne remplir que les clés voulues, d'après le tableau des [clés d'API](docs/travailleurs.md#clés-dapi).
2. Installer les agents voulus (voir le site de chacun), par exemple `npm i -g @openai/codex` puis `codex` une fois pour se connecter. Paquets et connexion de chaque agent : [Installer les agents](docs/travailleurs.md#installer-les-agents). Un agent désactivé s'active (`"actif": false` retiré) après un `agir` réel réussi.
3. `node nissya.mjs statut`, puis `node nissya.mjs sonder` : une ligne par travailleur texte, ok ou l'erreur reçue (clé refusée, modèle inconnu, quota).
4. `node nissya.mjs competence ~/.claude/skills` (dossier des compétences de Claude Code) : installe la compétence `deleguer`.
5. Facultatif : `node nissya.mjs crochet installer --reglages ~/.claude/settings.json` (voir [Crochet](#crochet)).
6. Essais sans aucun modèle : `node test/essai.mjs`.

## Commandes

| Commande | Rôle |
|---|---|
| `statut` | travailleurs disponibles, reste du jour, réussites, ordre effectif |
| `sonder [--via a,b] [--delai s]` | une question neutre à chaque travailleur texte : valide les clés |
| `banc [--via a,b] [--taches t1,t2] [--agents]` | tâches courtes vérifiées localement, une ligne par travailleur |
| `agir --brief b.md [--dans <dossier>] --critere "<cmd>"` | un agent gratuit modifie le dossier ; le critère décide |
| `meilleur --brief b.md --dans <dépôt> --critere "<cmd>" [--n 3]` | N agents en parallèle dans des worktrees ; le premier qui passe gagne |
| `texte "question" --fichier a.md` | réponse texte : gros documents, traductions |
| `resumer <fichier \| ->` | journal ou sortie longue en 15 lignes |
| `lancer -- <commande…>` | exécute, garde la sortie au journal, n'affiche que l'utile |
| `crochet installer \| retirer \| etat --reglages <fichier>` | crochet `PreToolUse` de Claude Code (voir [Crochet](#crochet)) |
| `relire [--dans <dépôt>]` | relecture du diff : `fichier:ligne — problème` ou « RAS » |
| `carte <dossier>` | carte du projet en 200 lignes au plus |
| `hote ajouter \| retirer \| etat` | hôte GPU éphémère compatible OpenAI |
| `manuel "tâche"` | relais par le presse-papiers vers un chat web gratuit |
| `video <url \| fichier> "question"` | Gemini regarde la vidéo |
| `brief nouveau [code\|doc\|essais]` | gabarit de brief |
| `file ajouter \| executer \| etat \| relancer` | file d'attente de commandes nissya |
| `pause [--duree 2h]`, `reprendre` | suspend ou rétablit les appels aux travailleurs |
| `decisions`, `repondre <id> <choix>`, `reveiller` | décisions en attente des agents |
| `tableau [--port 4321]` | tableau de bord local |
| `journal [n]` | dernières délégations, compte du jour |
| `competence ~/.claude/skills` | installe la compétence `deleguer` pour Claude Code |

Toutes les commandes se lancent par `node nissya.mjs <commande>` ; `node nissya.mjs aide` les affiche. Options, codes de sortie et rôle détaillé de chaque commande : [docs/commandes.md](docs/commandes.md).

Codes de sortie : 0 succès, 1 erreur, 2 critère en échec, 3 décision requise, 4 aucun travailleur, 5 pause globale.

## Fonctionnement en bref

- Les profils de `nissya.config.json` (`agir`, `texte`, `resumer`, `relire`, `carte`, `video`) donnent l'ordre des travailleurs ; les réussites des 30 derniers jours le corrigent.
- Limites de requêtes et de jetons comptées dans le journal local ; un quota atteint met le travailleur en pause et le suivant prend la main.
- Réponses texte en cache 24 h ; `journal/journal.jsonl` garde une ligne par appel (jetons, durée, économie estimée).

Détail (routage, limites, comptes, cache, `agir`, `video`, `file`, journal) : [docs/fonctionnement.md](docs/fonctionnement.md).

## Crochet

`node nissya.mjs crochet installer --reglages ~/.claude/settings.json` ajoute à ce fichier de réglages de Claude Code un crochet `PreToolUse` sur l'outil Bash : une commande bruyante est réécrite en `node …/nissya.mjs lancer --crochet -- '<commande>'`. Le chef lit le code de sortie, les lignes d'erreur et la fin ; la sortie complète reste dans le journal ; aucun modèle n'est appelé. Idée de RTK (rtk-ai/rtk, Apache-2.0), recodée sans dépendance.

- Fichier de réglages : `--reglages <fichier>`, ou `REGLAGES_AGENT` dans `.env` (`~` développé), pour `installer`, `retirer` et `etat` ; nissya ne devine aucun chemin. Le dossier du fichier doit exister (une faute de frappe est refusée), le fichier est créé s'il manque. Sans fichier connu, `installer` et `retirer` refusent, `etat` le dit et le crochet ne réécrit rien. La commande installée est `node …/nissya.mjs crochet reecrire --reglages "<fichier>"`.
- `installer` fusionne sans rien détruire (autres réglages et crochets intacts), garde une copie `<fichier>.bak-AAAA-MM-JJ-HHMMSS`, ne fait rien si le crochet est déjà là et met la commande à jour si nissya a changé de dossier. `retirer` n'enlève que ce crochet. `etat` dit s'il est installé, les règles de permission lues, la taille de la liste blanche et les jetons épargnés ; `etat "npm test"` dit, à blanc, ce qu'il ferait d'une commande. Les sessions déjà ouvertes gardent leurs crochets : les relancer.
- Liste blanche : `crochet.commandes` de `nissya.config.json`, des débuts de commande mot à mot (`cargo test`) ; un mot qui finit par `*` est un début de mot (`npm run build*`). Livrée : npm, pnpm, yarn et bun (test, build, lint, install), `git status`, `git diff` et `git log`, ls, tree, tsc, eslint, jest, vitest run, playwright test, pytest, pip install, ruff, mypy, cargo, go, dotnet, mvn, gradle, make, cmake, docker build. `crochet.exclure` ajoute des options exclues ; `crochet.actif: false` ou `NISSYA_CROCHET=0` coupent le crochet.
- Jamais réécrites : tube, redirection (sauf `2>&1` final), `&&`, `||`, `;`, `&`, substitution, variable, guillemet simple (seul `cd dossier && commande` passe) ; affectation en tête (`NISSYA_BRUT=1 npm test` la laisse brute) ou chemin comme premier mot ; `git` sauf `status`, `diff` et `log` (sans option globale ni `--output`, `--ext-diff`, `--open-files-in-pager`, `--exec`, abréviations comprises), suppression, copie, écriture, réseau, élévation, interpréteurs, éditeurs ; un mot `publish`, `deploy`, `login` ou `push`, même entre guillemets ; un programme écrit avec son extension (`git.exe`), un lanceur (`env`, `nohup`, `time`, `timeout`, `start`, `call`, `wsl`…), une commande interne de cmd qui écrit (`mklink`, `attrib`, `icacls`…), `tree -o` (même groupée : `tree -ao`) ; entre guillemets, tout caractère hors ASCII imprimable (accents, guillemets typographiques, pleine chasse, tabulation : `cd "été" && …` reste brute) ; une option interactive ou de surveillance (`--watch`, tout mot contenant `watch`, `--inspect`, `--ui`…) ; une commande déjà passée par nissya, lancée en arrière-plan ou hors de la liste.
- Permissions : Claude Code évalue `allow`, `deny` et `ask` sur la commande réécrite, pas sur l'originale. Une commande visée par une règle `deny` ou `ask` n'est donc jamais réécrite, et le crochet ne donne aucune décision de permission. Les règles sont lues dans le fichier indiqué, puis, pour le dossier courant et chacun de ses parents, dans `<dossier>/<nom du dossier du fichier indiqué>/settings.json` et `settings.local.json` (`.claude` pour `~/.claude/settings.json`), enfin dans les fichiers de `REGLAGES_AGENT_AUTRES` (liste séparée par `;` sous Windows, `:` ailleurs : réglages gérés par exemple). Un fichier de règles illisible ou mal formé, ou le fichier indiqué introuvable : rien n'est réécrit. Limite : le dossier de réglages du projet est déduit du nom du dossier du fichier indiqué ; un projet qui en utilise un autre, ou une commande lancée hors du projet, échappe à cette lecture : indiquer leurs fichiers par `REGLAGES_AGENT_AUTRES`. Une règle `allow` sur `npm test` ne couvre pas la commande réécrite : en mode `default`, elle demande une approbation. N'autorisez pas `node …/nissya.mjs lancer` en bloc : ce serait autoriser n'importe quelle commande.
- Délai : celui de l'outil Bash (120 s par défaut, `BASH_DEFAULT_TIMEOUT_MS` ou le délai demandé) moins 5 s ; `lancer` arrête alors la commande (code 124) et sa fin reste visible. Le code de sortie est toujours celui de la commande.
- Économies : `lancer --crochet` note `crochet` au journal ; la carte Économies du tableau les compte à part dans « Par commande », et par famille de filtre. Un filtre peut cacher une ligne utile : `NISSYA_BRUT=1` devant la commande la laisse brute.
- Vérification (Claude Code 2.1.345, contre un faux serveur d'API local : ni modèle ni quota) : `hookSpecificOutput.updatedInput` est appliqué à l'outil Bash, et les règles de permission sont évaluées sur la commande réécrite. Une version qui ignorerait `updatedInput` laisserait le crochet sans effet, la commande s'exécutant telle quelle ; la compétence `deleguer` (point 6) demande de toute façon au chef de passer ses commandes bruyantes par `lancer`. Un autre crochet qui réécrit les commandes Bash (RTK par exemple) : un seul l'emporte.

Familles de filtres et mesures : [docs/filtres.md](docs/filtres.md).

## Variables facultatives

À mettre dans `.env`. Les clés des travailleurs sont listées dans [docs/travailleurs.md](docs/travailleurs.md#clés-dapi).

| Variable | Rôle | Travailleurs |
|---|---|---|
| `HISTORIQUE_AGENT` | facultatif : dossier lu par le tableau (voir [Tableau](docs/tableau.md)) ; pour Claude Code : `HISTORIQUE_AGENT=~/.claude/projects` | — |
| `REGLAGES_AGENT` | facultatif : fichier de réglages de l'agent, à la place de `--reglages` (voir [Crochet](#crochet)) | — |
| `REGLAGES_AGENT_AUTRES` | facultatif : autres fichiers de règles de permission, séparés par `;` sous Windows, `:` ailleurs (voir [Crochet](#crochet)) | — |
| `TABLEAU_JETON` | facultatif : 16 caractères au moins, à inventer ; active les écritures du tableau (voir [Tableau](docs/tableau.md#écritures)) | — |
| `TABLEAU_HOTES` | facultatif : noms d'hôte d'un tunnel, séparés par des virgules (voir [Tableau](docs/tableau.md#depuis-le-téléphone)) | — |
| `NTFY_SUJET` | facultatif : sujet ntfy des alertes de décision (voir [Escalade](docs/pause-decisions.md#escalade)) | — |
| `REVEIL_COMMANDE` | facultatif : commande de l'agent de pilotage ouverte par `reveiller` (voir [Escalade](docs/pause-decisions.md#escalade)) | — |

Avec `HISTORIQUE_AGENT`, le tableau affiche la consommation de l'orchestrateur par jour, par projet et par modèle, et la part économisée sur 7 jours.

## Documentation

| Page | Contenu |
|---|---|
| [Commandes](docs/commandes.md) | toutes les commandes et leurs options, codes de sortie |
| [Fonctionnement](docs/fonctionnement.md) | profils, routage, limites, comptes, contexte, `--discret`, cache, `agir`, `lancer`, `meilleur`, `video`, `file`, journal, économie estimée |
| [Travailleurs](docs/travailleurs.md) | travailleurs disponibles (décembre 2026), offres non retenues, installation des agents, clés d'API |
| [Conditions d'utilisation](docs/conditions.md) | verdict par fournisseur : conforme, zone grise, interdit |
| [Filtres de lancer](docs/filtres.md) | familles de filtres, compactage JSON, mesures |
| [Tableau](docs/tableau.md) | tableau de bord, écritures protégées, accès depuis le téléphone |
| [Pause et décisions](docs/pause-decisions.md) | pause globale, boîte de décisions, notifications et réveil |
| [Hôtes GPU](docs/hotes-gpu.md) | notebook GPU comme travailleur, conditions des plates-formes |
| [Relais manuel](docs/relais-manuel.md) | aller-retour par le presse-papiers avec un chat web gratuit |

## Sécurité

- **Ce qui reste sur la machine.** `.env` et le journal (`journal/` : appels, sorties complètes, cache, décisions, hôtes éphémères) restent locaux et sont ignorés par git. Ne partent que les demandes et fichiers envoyés aux travailleurs, et les notifications ntfy si `NTFY_SUJET` est défini.
- **Ce qui part chez les travailleurs.** La plupart des offres gratuites entraînent leurs modèles sur les données reçues ou n'en disent rien : aucun secret ni code confidentiel. `--discret` ne garde que les travailleurs marqués `"entraine": false`. Le relais manuel refuse un prompt qui contient une valeur secrète connue de nissya.
- **Tableau.** Il n'écoute que sur `127.0.0.1` ; sans `TABLEAU_JETON`, il reste en lecture seule. Les écritures exigent le jeton (16 caractères au moins) dans l'en-tête `Authorization: Bearer`, comparé en temps constant, depuis la même origine ; au plus dix jetons faux par minute. Qui détient le jeton peut faire exécuter des instructions par des agents qui approuvent tout : le garder secret et ne l'utiliser qu'en HTTPS. Détail : [Tableau](docs/tableau.md#écritures).
- **Crochet.** Il n'appelle aucun modèle et ne donne aucune décision de permission ; une commande visée par une règle `deny` ou `ask` n'est jamais réécrite ; il ne réécrit que la liste blanche et jamais une commande composée, destructrice, réseau ou de publication. Ne pas autoriser `node …/nissya.mjs lancer` en bloc.
- **Notifications.** Les messages de bureau et ntfy disent seulement « N décision(s) en attente », jamais la question ni un chemin. Le sujet ntfy fait office de mot de passe : le mettre dans `.env`.
- **Hôtes GPU.** Le serveur exige une clé générée ; la plate-forme du notebook et Cloudflare voient le trafic.

## Limites

- nissya ne fait jamais passer un abonnement Claude par un proxy : les conditions d'Anthropic l'interdisent depuis février 2026. Claude Code garde son abonnement ; seuls les travailleurs sont externes.
- Limites et économies sont estimées à partir du journal local.
- Hôtes GPU gratuits : héberger un serveur d'inférence derrière un tunnel est exclu sur Colab, Kaggle, SageMaker Studio Lab et Hugging Face ZeroGPU ; permis sur Lightning AI et Modal, sans GPU gratuit durable. Détail et sources : [Conditions des plates-formes](docs/hotes-gpu.md#conditions-des-plates-formes).
- Vidéo locale : 2 Go au plus (limite de l'API Files) ; au-delà, la découper ou la compresser.
- Conditions des fournisseurs : lecture à une date donnée, pas un avis juridique (voir [Conditions d'utilisation](docs/conditions.md)).

## Licence

Apache-2.0 : voir [LICENSE](LICENSE) et [NOTICE](NOTICE).
