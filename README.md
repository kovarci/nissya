# nissya

Claude Code reste le chef : il découpe, écrit le brief, vérifie et décide. Des modèles gratuits exécutent les tranches mécaniques, résument les longs journaux, relisent les diffs, dressent la carte d'un projet et regardent les vidéos. Le quota Claude sert à la conception.

`nissya.mjs` (le cœur) et les modules de `lib/` (tableau, file, meilleur de N), sans dépendance : Node 18 ou plus ; Windows, macOS, Linux.

## Commandes

| Commande | Rôle |
|---|---|
| `node nissya.mjs statut` | travailleurs disponibles, reste estimé du jour, réussites mesurées, ordre effectif des profils |
| `node nissya.mjs banc [--via a,b] [--taches t1,t2] [--agents]` | tâches courtes vérifiées localement, sans cache : `calcul`, `json`, `code` (exécuté dans `node:vm`, une seconde au plus), `erreur` (première erreur d'un journal), `relecture` (ligne d'un bogue dans un diff) ; `--agents` : chaque agent fait un `agir` dans un dossier temporaire (créer `somme.mjs`, critère `node -e`) ; travailleurs en parallèle ; une ligne par travailleur (réussites, durée moyenne, tâches ratées) ; dernier résultat par travailleur et tâche dans `journal/banc.json` |
| `node nissya.mjs sonder [--via a,b]` | une question neutre à chaque travailleur texte configuré, sans cache : une ligne chacun, ok ou erreur et durée (valide les clés d'un coup) |
| `node nissya.mjs agir --brief b.md --dans <dossier> --critere "<cmd>" --essais 2` | un agent gratuit modifie le dossier ; le critère décide du succès |
| `node nissya.mjs meilleur --brief b.md --dans <dépôt> --critere "<cmd>" [--n 3]` | N agents en parallèle, chacun dans un worktree ; le diff du premier qui passe le critère est appliqué |
| `node nissya.mjs texte "question" --fichier a.md [--sortie r.md]` | réponse texte : gros documents, traductions ; `--fichier -` lit l'entrée standard |
| `node nissya.mjs resumer <fichier \| -> [--consigne "…"]` | journal ou sortie longue en 15 lignes : état final, erreurs avec leurs lignes, essais en échec |
| `node nissya.mjs lancer [--delai s] [--lignes n] [--resumer] [--brut] -- <commande…>` | exécute la commande, garde toute sa sortie dans le journal et n'affiche que le code, la durée et, selon la commande, un filtre (tests, builds, installations, git, listings, JSON : voir Filtres de lancer) ou les lignes d'erreur et les 15 dernières lignes (ou la sortie entière si elle tient en 40 lignes) ; `--resumer` : résumé par un travailleur à la place des erreurs ; `--brut` : sortie entière ; code de sortie = celui de la commande |
| `node nissya.mjs crochet installer \| retirer \| etat ["commande"] --reglages <fichier>` | crochet `PreToolUse` de Claude Code : les tests, builds, linters et installations de la liste blanche passent par `lancer`, sans appel de modèle ; le fichier de réglages de l'agent est indiqué par vous (voir Crochet) |
| `node nissya.mjs relire [--dans <dépôt>] [--base <ref>]` | diff et fichiers non suivis : points douteux en `fichier:ligne — problème`, sinon « RAS » |
| `node nissya.mjs carte <dossier> [--sortie carte.md]` | carte du projet en 200 lignes au plus |
| `node nissya.mjs hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n]`, `hote retirer <nom>`, `hote etat` | hôte GPU éphémère : un point d'accès compatible OpenAI (serveur d'un notebook derrière un tunnel, voir Hôtes GPU), en dernier des profils texte, resumer et carte |
| `node nissya.mjs manuel "tâche" [--fichier f]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f]`, `manuel --reprendre`, `manuel --stdin` | relais semi-manuel pour les chats web et applications gratuits sans API : le prompt de `texte` est copié dans le presse-papiers, tu le colles dans le chat de ton choix et tu copies la réponse, que nissya prend (voir Relais manuel) |
| `node nissya.mjs video <url YouTube publique \| fichier> "question"` | Gemini regarde la vidéo (fichier local jusqu'à 2 Go) |
| `node nissya.mjs brief nouveau [code\|doc\|essais]` | gabarit de brief dans `brief.md`, sans écraser |
| `node nissya.mjs file ajouter <commande…>`, `file executer`, `file etat`, `file relancer <id>` | file d'attente de commandes nissya, exécutées une à une |
| `node nissya.mjs pause [--duree 2h] [--via a,b]`, `reprendre` | suspend ou rétablit les appels aux travailleurs (tous, ou ceux de `--via`) ; code 5 pendant la pause |
| `node nissya.mjs decisions [--tout]`, `decisions clore <id>` | décisions en attente : un agent s'est arrêté à sa question |
| `node nissya.mjs repondre <id> <choix\|texte> [--attendre]` | relance l'agent avec la réponse |
| `node nissya.mjs reveiller [--encore] [--dans dossier]` | ouvre l'agent de pilotage dans un terminal, seulement s'il y a des décisions en attente |
| `node nissya.mjs tableau [--port 4321]` | tableau de bord local, décisions et pause comprises ; écritures protégées par un jeton |
| `node nissya.mjs journal [n]` | dernières délégations, compte du jour |
| `node nissya.mjs competence ~/.claude/skills` | installe la compétence `deleguer` pour Claude Code |

`node nissya.mjs aide` affiche toutes les commandes ; une option inconnue ou sans valeur est refusée (code 1).

Options : `--via a,b` (travailleurs imposés), `--discret` (seulement ceux qui n'entraînent pas sur les données), `--sans-cache`, `--sortie f`.

Codes de sortie : 0 succès, 1 erreur, 2 critère en échec, 3 décision requise (voir Pause et décisions), 4 aucun travailleur, 5 pause globale (attendre `reprendre`, ne pas contourner).

## Fonctionnement

- Les profils de `nissya.config.json` (`agir`, `texte`, `resumer`, `relire`, `carte`, `video`) donnent l'ordre de priorité. Un travailleur désactivé, absent, sans clé, en pause ou à sa limite est sauté.
- Routage : sans `--via`, l'ordre d'un profil est corrigé par les réussites des `routage_jours` derniers jours (30) : score = (s + 4·p) / (n + 4), où s et n sont les réussites et les essais du travailleur et p, l'a priori, va de 0,9 (premier du profil) à 0,6 (dernier). Deux familles : `agir` (agir, banc des agents) et texte (texte, resumer, relire, carte, video, lancer, banc) ; quotas, cache et décisions ne comptent pas. Sans historique, un travailleur garde sa place ; une réussite le fait monter un peu, un échec isolé descendre d'environ la moitié du profil ; `banc` remesure chacun. `"routage": "ordre"` garde l'ordre de la config.
- Limites : `rpm`, `rpj`, `tpm` et `tpj` sont comptées dans le journal sur des fenêtres glissantes de 60 s et de 24 h ; une limite atteinte est sautée avant l'appel. C'est une estimation : le fournisseur peut compter autrement. Quota réel atteint (HTTP 429…) : pause de `pause_quota_min` minutes, ou du délai de l'en-tête `Retry-After` s'il est plus court (sauf message « par jour »), puis le suivant prend la main. Un HTTP 5xx ou une coupure réseau passagère est repris une fois après `reprise_ms` (2 000 par défaut) ; un serveur éteint ne l'est pas. Pour un agent, seules les dernières lignes de sa sortie comptent : son travail peut citer « quota » sans en être un.
- `compte` : les entrées d'un même compte (OpenCode, OpenRouter, Cloudflare, Vercel, NVIDIA) partagent leurs limites ; un quota du jour, du mois, de crédit ou de neurones met tout le compte en pause, un autre quota seulement l'entrée. Sans `compte` (Gemini, Groq), chaque modèle a son propre quota.
- `contexte` : une demande trop grosse pour le travailleur (caractères / 3,5) passe au suivant. `max_caracteres` borne toute demande ; `resumer` garde alors le début (20 %) et la fin (80 %).
- `--discret` ne garde que les travailleurs marqués `"entraine": false` : `opencode` et `opencode-texte` (modèle sans rétention), `zai` et `zai-45` (Z.ai exclut l'entraînement sur le contenu de l'API), `groq`, `groq-20b` et `groq-llama` (Groq s'interdit d'entraîner sur les entrées et sorties), `cloudflare` et les `cf-…` (pas d'entraînement, rétention nulle), `siliconflow` et `siliconflow-xing` (politique du site chinois), et `ovhcloud` ou `cerebras` s'ils sont réactivés ; les autres entraînent (`true`) ou ne le disent pas (`null`).
- Cache : la clé contient la commande, les modèles des travailleurs visés et la demande : changer un modèle dans la config sert une réponse neuve. Les réponses de `texte`, `resumer`, `relire`, `carte` et `video` sont gardées `cache_heures` heures (24 par défaut) dans `journal/cache/`, puis supprimées à la prochaine écriture ; `--sans-cache` force l'appel.
- `agir` écrit le brief dans `.nissya-brief.md`, lance l'agent en mode non interactif, lit son rapport `.nissya-rapport.md`, puis range les deux dans le journal. Avec `--critere`, un échec renvoie la fin de sortie au travailleur suivant. Un travailleur qui a besoin d'une décision écrit « Décision requise » : code 3. Champ `env` d'un agent : variables ajoutées à son environnement, `{VAR}` lue dans le nôtre (`goose` reçoit `GEMINI_API_KEY` sous le nom `GOOGLE_API_KEY`) ; une variable absente fait sauter l'agent.
- Travailleur texte en ligne de commande (`"type": "cli"`, `"mode": "texte"`, par exemple `opencode-texte`) : il sert `texte`, `resumer`, `relire` et `carte`, pas `video` ni `agir`. nissya crée un dossier temporaire vide, y écrit la demande complète dans `.nissya-demande.md`, lance la commande dans ce dossier, lit la réponse dans `.nissya-reponse.md` (à défaut, la sortie standard sans codes de couleur) puis supprime le dossier. Mêmes règles que les autres : absent = « non installé », délai (`delai`, 300 s par défaut), quota cherché dans les dernières lignes puis pause, jetons estimés (caractères / 4), cache, journal. `sonder` le sonde, `statut` l'affiche comme texte.
- `lancer` exécute une commande dans le dossier courant (shell ; une commande avec espaces ou opérateurs se passe en un seul argument entre guillemets) et garde sa sortie complète (stdout et stderr dans l'ordre) dans `journal/AAAA-MM-JJ/`. Lignes d'erreur : error, erreur, fail, échec, panic, exception, traceback, assert, ✗, ✖, not ok (numérotées, 20 au plus, répétitions consécutives fusionnées). Sans `--resumer`, aucun modèle n'est appelé : pas de clé nécessaire. Avec, le profil `resumer` lit la sortie complète ; sans travailleur disponible, rapport local. L'économie notée est celle des jetons de la sortie non affichés, avec la famille du filtre (voir Filtres de lancer).
- `meilleur` exige un arbre git propre ; ses worktrees temporaires sont retirés à la fin. Sans `--via`, il prend ses N agents dans l'ordre du profil `agir` corrigé par le routage (voir plus haut) ; avec `--via`, dans l'ordre donné.
- `video` : un fichier local de 18 Mo au plus part dans la requête ; au-delà, jusqu'à 2 Go, il passe par l'API Files de Gemini : envoi à reprise par morceaux, attente de l'état `ACTIVE`, puis suppression de l'API à la fin de la commande (sans elle, l'API l'efface seule après 48 h). Un fichier appartient au projet de la clé : un envoi par clé, et le travailleur suivant de la même clé le réutilise. Une réponse en cache évite tout envoi. Réglages facultatifs de `nissya.config.json` : `video_en_ligne` (18000000 octets), `video_max` (2000000000), `video_morceau` (33554432), `video_attente_s` (600), `video_delai_s` (600 par requête), `video_sonde_ms` (3000).
- `file` : une tâche restée en cours quand son exécuteur s'est arrêté (plantage, redémarrage) est notée `interrompue` et n'est jamais relancée seule ; `file relancer <id>` la remet en attente.
- `journal/journal.jsonl` garde une ligne par appel (jetons, durée, économie estimée ; `journal` en donne le total du jour, et ignore une ligne corrompue) ; la console n'affiche que l'essentiel. Les sorties complètes vont dans `journal/AAAA-MM-JJ/` : un dossier de plus de `journal_jours` jours (30 par défaut, `0` : jamais) est supprimé à la sortie suivante ; `journal.jsonl` est gardé.
- Économie estimée : jetons traités par le travailleur moins ceux affichés au chef (caractères / 4 quand le fournisseur ne renvoie pas `usage`).

## Pause et décisions

Principe repris d'Agent Autoloop (MIT) : l'agent s'arrête à sa question, aucun processus n'attend, la réponse relance sa conversation.

**Pause.** `node nissya.mjs pause [--duree 2h] [--via a,b]` pose un drapeau dans `journal/etat.json` (clé `_pause`) ; `reprendre` le lève. Durées : `30m`, `2h`, `1h30`, `1j` (un nombre seul compte en minutes, 30 jours au plus) ; sans durée, la pause dure jusqu'à `reprendre`. Tant qu'elle dure, aucun appel ne part vers un travailleur (texte, vidéo, agent) : `agir`, `meilleur` et les commandes texte rendent le code 5, sans retomber sur un autre travailleur ; une réponse déjà en cache reste servie ; les appels en cours se terminent. Avec `--via`, seuls ces travailleurs sont sautés. `file executer` attend la reprise au lieu de sortir, puis continue. `statut` et le tableau montrent la pause. Les pauses de quota (`pause_quota_min`) sont distinctes et restent intactes.

**Décisions.** Un agent qui écrit `## Décision requise` dans son rapport, puis sa question et `Options :` (une ligne `- libellé` par option), s'arrête. `agir`, `meilleur` ou une tâche de `file` rendent alors le code 3 et la question entre dans `journal/decisions.json` : identifiant, question, options, dossier, travailleur, tâche de la file, session de l'agent quand sa ligne de commande sait la lister. `node nissya.mjs decisions` les liste ; `repondre <id> <numéro | lettre | libellé d'une option | texte libre>` enregistre la réponse et relance l'agent. Si la configuration du travailleur a un champ `reprise` (OpenCode) et que la session est connue, sa conversation reprend (`reprise.args`, où `{session}` est remplacé ; `reprise.session` liste les sessions en JSON) ; sinon un nouveau brief reprend l'ancien et ajoute la question et la réponse. La relance garde les options de la commande d'origine (`--critere`, `--via`…) ; une tâche de `file` passe de `decision` à `fini`. Si la relance n'a pas pu avoir lieu (dossier absent, arbre non propre, aucun travailleur disponible), la réponse reste enregistrée : `repondre <id>` réessaie. `decisions clore <id>` abandonne une décision ; les décisions closes sont purgées après `journal_jours` jours. Pendant une pause, la réponse est enregistrée et la relance attend la reprise (`--attendre`) ou est refusée avec le code 5.

**Escalade.** À la création d'une décision : notification de bureau (PowerShell sur Windows, `osascript` sur macOS, `notify-send` ailleurs ; `"notif_bureau": false` la coupe) et, si `NTFY_SUJET` (ou `ntfy_sujet`) est défini, un POST vers ntfy (`ntfy_serveur`, `https://ntfy.sh` par défaut). Les messages disent seulement « N décision(s) en attente », jamais la question ni un chemin, et au plus un par `notif_espacement_s` secondes (60). Le sujet ntfy fait office de mot de passe : le mettre dans `.env` plutôt que dans la configuration, que git suit. `node nissya.mjs reveiller` ouvre un terminal avec la commande `REVEIL_COMMANDE` (dans `.env` : la ligne de lancement de l'agent de pilotage) et un prompt qui résume les décisions en attente ; sans décision en attente, il ne fait rien ; pour les mêmes décisions, il ne rouvre pas avant `reveil_min` minutes (60), sauf avec `--encore`. Le texte des questions vient des agents : le prompt le donne comme données, pas comme instructions.

## Tableau

`node nissya.mjs tableau` sert une page sur `http://127.0.0.1:4321/` (hôte local seulement), en un seul fichier sans ressource externe : thème clair ou sombre (suit le système, bouton pour changer), adaptée au téléphone. Sans `TABLEAU_JETON` dans `.env`, elle reste en lecture seule.

- Bandeau d'alerte si une décision attend, indicateurs du jour (appels, jetons, économie, fournisseurs disponibles).
- Décisions en attente (question, options, dossier, agent) avec un champ de réponse : la réponse est enregistrée, puis l'agent est relancé en arrière-plan (sortie dans `journal/decisions/<id>.log`) ; une décision peut aussi être close sans relance. Pause (durée, travailleurs visés) et reprise ; la pause en cours est affichée.
- Activité des 14 derniers jours par résultat (réussi, cache, quota, échec), économies estimées.
- La carte Économies affiche les jetons économisés (aujourd'hui, 7 jours, 30 jours, total), leur répartition par commande, par famille de filtre de `lancer` et par travailleur, le JSON compacté avant l'envoi aux travailleurs (compté à part, hors total) et, si HISTORIQUE_AGENT est défini, leur part de la consommation de l'orchestrateur sur 7 jours. Estimation : jetons traités par le travailleur moins ceux affichés à l'orchestrateur.
- Fournisseurs en cartes : état, pause et sa raison, jauges de requêtes et de jetons du jour, répartition des résultats, durée moyenne ; filtres (utilisables, disponibles, en pause, à configurer) et recherche.
- Dernières délégations ; « Sortie » ouvre la sortie complète dans un tiroir (Échap pour fermer, bouton Copier).
- Avec `HISTORIQUE_AGENT` (dans `.env`), consommation de l'orchestrateur par jour, par projet et par modèle (le cache lu n'est pas tracé, il écraserait l'échelle). Pour Claude Code : `HISTORIQUE_AGENT=~/.claude/projects`.

Actualisation toutes les 30 s ; le bouton du haut force un rafraîchissement.

**Écritures.** Pause, reprise, réponse et clôture exigent `TABLEAU_JETON` (16 caractères au moins, à inventer) dans l'en-tête `Authorization: Bearer`, comparé en temps constant ; la page le demande une fois et le garde dans le navigateur, jamais dans l'adresse. Une écriture doit aussi venir de la même origine, en JSON, 16 Ko au plus ; au plus dix jetons faux par minute, ensuite code 429. Qui détient le jeton peut faire exécuter des instructions par des agents qui approuvent tout : le garder secret et ne l'utiliser qu'en HTTPS.

**Depuis le téléphone.** nissya n'écoute que sur `127.0.0.1` et n'embarque aucun tunnel : il faut en fournir un (Tailscale, Cloudflare Tunnel…) vers `127.0.0.1:4321`, qui garde le nom d'hôte d'origine (ne pas le remplacer par `localhost`), puis déclarer ce nom dans `TABLEAU_HOTES` (séparés par des virgules ; ignoré sans jeton valide). Une requête qui n'est pas locale (autre nom d'hôte, ou en-têtes de proxy) exige le jeton, lectures comprises ; la page elle-même ne contient aucune donnée.

## Filtres de lancer

`lancer` choisit un filtre d'après la commande : dernier segment d'un `&&`, premier d'un tube ; affectations d'environnement, `npx`, `python -m` et `uv run` ignorés. Une sortie de 40 lignes et 1 500 caractères au plus est affichée telle quelle ; au-delà, le filtre de la famille remplace l'affichage par défaut, et la dernière ligne dit ce qui manque : `… n lignes omises (filtre testeur), voir <fichier>`.

| Famille | Commandes | Affiché |
|---|---|---|
| `testeur` | npm, pnpm, yarn et bun test, `node --test`, `node test/…`, pytest, cargo test, go test, jest, vitest, dotnet test | chaque échec avec sa suite, ses valeurs attendue et obtenue et trois lignes de trace, le résumé ; réussites et progression omises |
| `build` | tsc, eslint, cargo build, check et clippy, make, gcc, mvn, dotnet build, npm run build et lint | diagnostics regroupés par message avec leur nombre et leurs lieux ; bruit de compilation omis |
| `installation` | npm, pnpm et yarn install, pip install, cargo install, uv sync | avertissements dédoublonnés, erreurs, ligne finale |
| `git-status` | `git status` | forme courte avec la branche ; 25 entrées par groupe, le reste compté |
| `git-diff` | `git diff` | par fichier : chemin, `+ajouts -suppressions`, état, hunks à une ligne de contexte, 24 lignes modifiées au plus |
| `git-log` | `git log` | un commit par ligne : hash, date, sujet, décorations, fichiers et lignes modifiés ; 40 commits au plus |
| `listing` | ls, dir, tree, find, `git ls-files` | comptes par dossier, puis les noms |
| `json` | n'importe quelle commande dont la sortie est du JSON | voir ci-dessous |

- Aucune erreur ne disparaît : un diagnostic est affiché ou compté avec ses lieux (« aussi : … »). Le code de sortie est celui de la commande ; la sortie complète reste dans le journal. Format inconnu ou commande hors famille : affichage par défaut (lignes d'erreur et 15 dernières lignes). `--brut` : sortie entière, aucun filtre. Les commandes git tournent avec `LC_ALL=C` (les filtres lisent la forme anglaise).
- JSON (`lib/json.mjs`) : éléments identiques dédoublonnés (`{"×": n, "valeur": …}`), tableaux d'objets en `{colonnes, lignes}` (clé absente = `null`), tableaux de plus de 10 éléments réduits à 4 en tête, 2 en queue et leur nombre omis, chaînes de plus de 160 caractères coupées avec leur longueur, profondeur 7 au plus ; le résultat reste du JSON valide, précédé d'une légende. S'applique à la sortie de `lancer`, aux fichiers JSON ou JSONL de `texte --fichier` et `resumer` à partir de 4 000 caractères (`--brut` : envoyé tel quel ; le gain est noté au journal, champ `allege`) ; refusé si un entier dépasse 15 chiffres ou si le gain est inférieur à 15 %.
- Mesure : `node test/mesure-filtres.mjs` (jetons estimés = caractères / 4), sorties réelles de projets d'essai (node:test, pytest, cargo) et de ce dépôt, anonymisées dans `test/fixtures/filtres` ; tsc, eslint, gcc, go test, dotnet test et build, mvn test et compile et les traces Python suivent leurs formats documentés, essayés sur des exemples écrits à la main, pas sur de vraies sorties. Mesuré le 13/12/2026 sur 28 sorties :

| Famille | Cas | Avant | Après | Économie |
|---|---:|---:|---:|---:|
| `testeur` | 7 | 30 973 | 4 511 | 85 % |
| `git-diff` | 3 | 22 165 | 6 166 | 72 % |
| `git-log` | 4 | 9 147 | 2 470 | 73 % |
| `build` | 3 | 5 555 | 766 | 86 % |
| `listing` | 5 | 6 356 | 675 | 89 % |
| `installation` | 1 | 1 003 | 30 | 97 % |
| `git-status` | 2 | 569 | 419 | 26 % |
| `json` | 3 | 25 109 | 5 335 | 79 % |
| **tous** | 28 | 100 877 | 20 372 | 80 % |

  Les sorties courtes passent inchangées (`ls -la` de 17 lignes : 0 %) ; un catalogue de modèles JSON de 635 Ko tient en 5,8 Ko (99 %).

## Crochet

`node nissya.mjs crochet installer --reglages ~/.claude/settings.json` ajoute à ce fichier de réglages de Claude Code un crochet `PreToolUse` sur l'outil Bash : une commande bruyante est réécrite en `node …/nissya.mjs lancer --crochet -- '<commande>'`. Le chef lit le code de sortie, les lignes d'erreur et la fin ; la sortie complète reste dans le journal ; aucun modèle n'est appelé. Idée de RTK (rtk-ai/rtk, Apache-2.0), recodée sans dépendance.

- Fichier de réglages : `--reglages <fichier>`, ou `REGLAGES_AGENT` dans `.env` (`~` développé), pour `installer`, `retirer` et `etat` ; nissya ne devine aucun chemin. Le dossier du fichier doit exister (une faute de frappe est refusée), le fichier est créé s'il manque. Sans fichier connu, `installer` et `retirer` refusent, `etat` le dit et le crochet ne réécrit rien. La commande installée est `node …/nissya.mjs crochet reecrire --reglages "<fichier>"`.
- `installer` fusionne sans rien détruire (autres réglages et crochets intacts), garde une copie `<fichier>.bak-AAAA-MM-JJ-HHMMSS`, ne fait rien si le crochet est déjà là et met la commande à jour si nissya a changé de dossier. `retirer` n'enlève que ce crochet. `etat` dit s'il est installé, les règles de permission lues, la taille de la liste blanche et les jetons épargnés ; `etat "npm test"` dit, à blanc, ce qu'il ferait d'une commande. Les sessions déjà ouvertes gardent leurs crochets : les relancer.
- Liste blanche : `crochet.commandes` de `nissya.config.json`, des débuts de commande mot à mot (`cargo test`) ; un mot qui finit par `*` est un début de mot (`npm run build*`). Livrée : npm, pnpm, yarn et bun (test, build, lint, install), `git status`, `git diff` et `git log`, ls, tree, tsc, eslint, jest, vitest run, playwright test, pytest, pip install, ruff, mypy, cargo, go, dotnet, mvn, gradle, make, cmake, docker build. `crochet.exclure` ajoute des options exclues ; `crochet.actif: false` ou `NISSYA_CROCHET=0` coupent le crochet.
- Jamais réécrites : tube, redirection (sauf `2>&1` final), `&&`, `||`, `;`, `&`, substitution, variable, guillemet simple (seul `cd dossier && commande` passe) ; affectation en tête (`NISSYA_BRUT=1 npm test` la laisse brute) ou chemin comme premier mot ; `git` sauf `status`, `diff` et `log` (sans option globale ni `--output`, `--ext-diff`, `--open-files-in-pager`), suppression, copie, écriture, réseau, élévation, interpréteurs, éditeurs ; un mot `publish`, `deploy`, `login` ou `push` ; une option interactive ou de surveillance (`--watch`, tout mot contenant `watch`, `--inspect`, `--ui`…) ; une commande déjà passée par nissya, lancée en arrière-plan ou hors de la liste.
- Permissions : Claude Code évalue `allow`, `deny` et `ask` sur la commande réécrite, pas sur l'originale. Une commande visée par une règle `deny` ou `ask` n'est donc jamais réécrite, et le crochet ne donne aucune décision de permission. Les règles sont lues dans le fichier indiqué, puis, pour le dossier courant et chacun de ses parents, dans `<dossier>/<nom du dossier du fichier indiqué>/settings.json` et `settings.local.json` (`.claude` pour `~/.claude/settings.json`), enfin dans les fichiers de `REGLAGES_AGENT_AUTRES` (liste séparée par `;` sous Windows, `:` ailleurs : réglages gérés par exemple). Un fichier de règles illisible ou mal formé, ou le fichier indiqué introuvable : rien n'est réécrit. Limite : le dossier de réglages du projet est déduit du nom du dossier du fichier indiqué ; un projet qui en utilise un autre, ou une commande lancée hors du projet, échappe à cette lecture : indiquer leurs fichiers par `REGLAGES_AGENT_AUTRES`. Une règle `allow` sur `npm test` ne couvre pas la commande réécrite : en mode `default`, elle demande une approbation. N'autorisez pas `node …/nissya.mjs lancer` en bloc : ce serait autoriser n'importe quelle commande.
- Délai : celui de l'outil Bash (120 s par défaut, `BASH_DEFAULT_TIMEOUT_MS` ou le délai demandé) moins 5 s ; `lancer` arrête alors la commande (code 124) et sa fin reste visible. Le code de sortie est toujours celui de la commande.
- Économies : `lancer --crochet` note `crochet` au journal ; la carte Économies du tableau les compte à part dans « Par commande », et par famille de filtre. Un filtre peut cacher une ligne utile : `NISSYA_BRUT=1` devant la commande la laisse brute.
- Vérification (Claude Code 2.1.345, contre un faux serveur d'API local : ni modèle ni quota) : `hookSpecificOutput.updatedInput` est appliqué à l'outil Bash, et les règles de permission sont évaluées sur la commande réécrite. Une version qui ignorerait `updatedInput` laisserait le crochet sans effet, la commande s'exécutant telle quelle ; la compétence `deleguer` (point 6) demande de toute façon au chef de passer ses commandes bruyantes par `lancer`. Un autre crochet qui réécrit les commandes Bash (RTK par exemple) : un seul l'emporte.

## Hôtes GPU

Un notebook GPU peut servir de travailleur texte : un serveur compatible OpenAI derrière un tunnel, inscrit pour la durée de la session. Aucun GPU gratuit durable n'est promis : Lightning AI et Modal permettent d'héberger ce serveur, mais leur GPU est un crédit, pas un droit (conditions de chaque palier : Limites).

1. Dans le notebook, coller `scripts/hote-cellule.sh` dans une cellule `%%bash`, ou le lancer dans un terminal (`bash hote-cellule.sh`). Il détecte la VRAM (`nvidia-smi`, total des GPU), choisit le modèle GGUF qui y tient (tableau ci-dessous), prend `llama-server` du PATH ou le binaire CUDA précompilé de la dernière version de llama.cpp (à défaut, il le compile s'il trouve `nvcc`, `cmake` et `git`), télécharge le modèle, lance `llama-server` avec une clé générée (`--api-key`, `openssl rand -hex 24`), refuse d'ouvrir le tunnel si le serveur répond sans clé, ouvre un tunnel `cloudflared` sans compte (adresse `trycloudflare.com`) et affiche la commande à copier.
2. Sur la machine de nissya, coller cette commande : `node nissya.mjs hote ajouter gpu https://….trycloudflare.com/v1 --cle … --modele … --contexte …`.
3. `hote etat` sonde chaque hôte (joignable, échecs, modèle, contexte, clé oui ou non) ; `hote retirer gpu` l'enlève. Sans `--modele`, nissya lit celui que le serveur annonce.

| VRAM totale | Modèle (GGUF, dépôts unsloth) | Contexte |
|---|---|---|
| 3 800 à 7 000 Mio | gemma-4-E2B-it Q4_K_M (3,1 Go) | 8 192 |
| jusqu'à 11 000 Mio | gemma-4-E4B-it Q4_K_M (5,0 Go) | 8 192 |
| jusqu'à 22 000 Mio | gemma-4-12b-it Q4_K_M (7,1 Go) | 16 384 |
| jusqu'à 36 000 Mio | gemma-4-26B-A4B-it UD-Q4_K_M (17 Go) | 16 384 |
| 36 000 Mio et plus | gemma-4-26B-A4B-it UD-Q5_K_M (21 Go) | 32 768 |

- Éphémère : `journal/hotes.json` (ignoré par git ; la clé y est en clair, droits 0600 hors Windows). Chaque hôte devient le travailleur `hote-<nom>` (type `openai`, `entraine: false`), en dernier des profils texte, resumer et carte (pas relire) ; un travailleur de la configuration du même nom passe avant.
- Sondé avant chaque usage (`GET <url>/models` avec la clé, 8 s) : injoignable, clé refusée ou erreur serveur (un tunnel arrêté répond 530), il est sauté. Après 3 échecs de suite (sonde ou appel ; un quota n'en est pas un) il est retiré ; un appel réussi remet le compteur à zéro. L'adresse d'un tunnel rapide change à chaque lancement : l'hôte disparaît seul après la session du notebook.
- Mêmes limites, journal et quotas que les autres travailleurs : limites estimées (aucune tant qu'on n'en écrit pas), pause de quota, réponses en cache (la clé du cache ignore les hôtes), `--via hote-gpu`, `--discret`.
- Vie privée : `entraine: false` dit que le modèle n'apprend rien de tes données ; la plate-forme du notebook et Cloudflare voient le trafic, donc le code et les textes envoyés. Un tunnel rapide est « pour tester et développer », sans garantie de disponibilité (documentation Cloudflare, 13/12/2026). Pas de secret ni de code confidentiel.
- Verrou : llama-server exige la clé sur toutes ses routes sauf `/health` ; `--no-webui` retire l'interface de chat de l'adresse publique.
- Vérifié sans GPU (`test/essai-hotes.mjs`) : inscription, sonde, retrait après 3 échecs, quota, clé, cache, et le script avec de faux `nvidia-smi`, `llama-server`, `cloudflared` et `curl`. Non vérifié : le téléchargement du binaire et des modèles, le démarrage sur un vrai GPU, la tenue du tunnel.
- À faire par l'utilisateur : créer le compte de la plate-forme (Lightning AI : téléphone non virtuel ; Modal : moyen de paiement et budget fixé), lancer un notebook avec GPU, coller le script, copier la commande affichée.

## Relais manuel

Pour une tâche rare, lourde ou à long contexte, un chat web ou une application gratuite sans API peut faire le travail : `manuel` fait l'aller-retour par le presse-papiers, c'est toi qui colles et copies. Pas de boucle : une boucle se délègue à un travailleur à API (`texte`, `agir`).

- Pourquoi manuel : nissya n'ouvre, n'automatise et ne pilote aucun site ni application. Un chat web est fait pour un usage humain : ses conditions d'utilisation, sa détection de robot et le risque de suspension du compte écartent toute automatisation (même raison que pour l'abonnement Claude, voir Limites).
- `manuel "tâche" [--fichier f|-]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f]` : prompt construit comme celui de `texte` (question, puis fichiers sous leur en-tête, JSON volumineux compacté sauf `--brut`, `max_caracteres`), copié dans le presse-papiers ; trois lignes disent quoi faire ; nissya sonde le presse-papiers toutes les 500 ms (10 minutes au plus, `--attendre s` pour changer, `0` : copier sans attendre) et prend pour réponse la première valeur nouvelle, non vide, différente du prompt et stable sur deux lectures. La réponse sort comme celle de `texte` (`--sortie`, 150 lignes au plus, complète dans le journal).
- `manuel --reprendre` lit le presse-papiers sans rien envoyer (l'attente a expiré, ou `--attendre 0`) ; l'attente en cours est gardée dans `journal/manuel-attente.json`, avec son site, son critère et ses jetons d'entrée. `manuel --stdin` lit la réponse sur l'entrée standard (aucun presse-papiers : le prompt est alors écrit dans le journal, avec une tâche il est écrit puis la réponse est lue à la suite).
- Presse-papiers : PowerShell (Windows ; scripts passés en `-EncodedCommand`, texte échangé en UTF-8), `pbcopy` et `pbpaste` (macOS), `wl-copy` et `wl-paste`, `xclip` ou `xsel` (Linux). Aucun outil trouvé : le prompt est écrit dans le journal et la commande le dit (code 1).
- Garde-fou : le prompt est refusé (code 1, rien copié) s'il contient une valeur connue de nissya : le `.env` de nissya ou du dossier courant, une clé de travailleur lue dans l'environnement, un jeton d'hôte éphémère, ou la valeur d'une variable d'environnement nommée clé, jeton, secret ou mot de passe (8 caractères au moins, sans espace, ni adresse ni chemin). Le message donne le nom et la ligne, jamais la valeur. Seules les valeurs connues sont cherchées : un jeton collé à la main, ou d'un autre projet, n'est pas reconnu. Un chat web garde ce qu'on y colle et peut s'en servir pour entraîner : ni secret ni code confidentiel.
- `--verifier "cmd"` : commande lancée dans `--dans` (dossier courant par défaut) avec le chemin de la réponse dans `NISSYA_REPONSE` ; code 0 : passée, sinon code de sortie 2 (la réponse est quand même rendue). Gardée par `--reprendre` si elle a été donnée à l'envoi.
- Journal : travailleur `manuel:<site>` (`manuel:web` sans `--site`), `entraine: null`, jetons estimés (caractères / 4), durée mesurée depuis la copie du prompt, économie comptée comme pour `texte`. Codes de sortie : 0, 1 (délai, presse-papiers vide ou sans outil, secret), 2 (critère), 5 (pause globale : aucun envoi ; `--reprendre` et `--stdin` n'envoient rien et passent).
- `--site nom` : un nom libre. Les sites de la clé `manuel` de `nissya.config.json` (Gemini, ChatGPT, Le Chat, Kimi, DeepSeek, Qwen : nom, adresse, une ligne sur le gratuit) sont purement indicatifs, affichés avec `manuel` sans argument et rappelés avec les consignes ; leurs offres gratuites n'ont pas été relues : à vérifier sur chaque site.
- Essais : `node test/essai-manuel.mjs`, sans site ni presse-papiers réel (`NISSYA_PRESSE_PAPIERS=<fichier>` remplace le presse-papiers, `-` l'ôte). Le presse-papiers PowerShell a été essayé à la main sous Windows (accents, émojis, 180 000 caractères) ; pbcopy, wl-copy, xclip et xsel : commandes choisies par programme et essayées sur des faux, jamais lancées.

## Travailleurs (décembre 2026)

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
| `alibaba`, `cohere`, `cerebras` | Qwen Plus, Command A, Qwen 3.8 27B | crédits d'essai ; désactivés | ? |

Les rechanges d'un fournisseur suivent son modèle principal dans les profils ; `or-toolcall`, `or-lfm`, `vercel-toolcall` et `sealion-llama` n'y figurent pas (à demander avec `--via`). Sans aucune clé, restent `kilo…`, `horde…`, `opencode-texte` et les agents `opencode` et `kilo-cli`. Sur les sites chinois, l'inscription peut exiger un numéro de téléphone local.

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
- Logfare : service fermé le 17/12/2026 ; compte Discord obligatoire.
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

## Démarrage

1. Copier `env.exemple` en `.env` (ignoré par git) et ne remplir que les clés voulues, d'après le tableau ci-dessous.
2. Installer les agents voulus (voir le site de chacun), par exemple `npm i -g @openai/codex` puis `codex` une fois pour se connecter. Paquets npm : `@kilocode/cli` (`kilo`, sans connexion), `@qwen-code/qwen-code` (`qwen`), `cline` (puis `cline auth -p gemini -k <clé>`), `@qoder-ai/qodercli` (`qoder`, puis `/login`), `@tencent-ai/codebuddy-code` (`codebuddy`, connexion au premier lancement) ; Crush et Goose : archive ou script de leur page GitHub ; Aider : `uv tool install --python 3.12 aider-chat`. Un agent désactivé s'active (`"actif": false` retiré) après un `agir` réel réussi.
3. `node nissya.mjs statut`, puis `node nissya.mjs sonder` : une ligne par travailleur texte, ok ou l'erreur reçue (clé refusée, modèle inconnu, quota).
4. `node nissya.mjs competence ~/.claude/skills` (dossier des compétences de Claude Code).
5. Facultatif : `node nissya.mjs crochet installer --reglages ~/.claude/settings.json` (voir Crochet).
6. Essais sans aucun modèle : `node test/essai.mjs`.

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
| `HISTORIQUE_AGENT` | facultatif : dossier lu par le tableau (voir Tableau) | — |
| `REGLAGES_AGENT` | facultatif : fichier de réglages de l'agent, à la place de `--reglages` (voir Crochet) | — |
| `REGLAGES_AGENT_AUTRES` | facultatif : autres fichiers de règles de permission, séparés par `;` sous Windows, `:` ailleurs (voir Crochet) | — |
| `TABLEAU_JETON` | facultatif : 16 caractères au moins, à inventer ; active les écritures du tableau (voir Tableau) | — |
| `TABLEAU_HOTES` | facultatif : noms d'hôte d'un tunnel, séparés par des virgules (voir Tableau) | — |
| `NTFY_SUJET` | facultatif : sujet ntfy des alertes de décision (voir Pause et décisions) | — |
| `REVEIL_COMMANDE` | facultatif : commande de l'agent de pilotage ouverte par `reveiller` (voir Pause et décisions) | — |

## Conditions d'utilisation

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

## Limites

- nissya ne fait jamais passer un abonnement Claude par un proxy : les conditions d'Anthropic l'interdisent depuis février 2026. Claude Code garde son abonnement ; seuls les travailleurs sont externes.
- Limites et économies sont estimées à partir du journal local.
- Hôtes GPU gratuits (conditions officielles lues le 13/12/2026) : héberger un serveur d'inférence derrière un tunnel est exclu sur Colab (sa FAQ interdit les services web sans rapport avec le calcul interactif, les shells distants, les proxys distants et le contournement de l'interface du notebook), sur Kaggle (usage personnel ; la politique d'usage vise toute activité sans rapport avec la science des données), sur SageMaker Studio Lab (formation et enseignement, pas de charge de production) et sur Hugging Face ZeroGPU (Gradio seul, GPU seulement dans une fonction décorée, 5 minutes par jour). Permis : Lightning AI (ports publics à jeton et serveur vLLM documentés ; mais le plan gratuit n'a pas de GPU durable : crédits d'inscription uniques, un compte par personne, téléphone non virtuel) et Modal (l'inférence est le produit ; 30 $ de crédit par mois, mais moyen de paiement exigé et dépassement facturé : fixer un budget). Sans GPU gratuit durable : Oracle (Always Free sans GPU), Azure pour étudiants (100 $ pour 12 mois) et Google Cloud (300 $ pour 90 jours) ; Paperspace : GPU gratuit réservé aux projets publics, sans garantie, conditions muettes sur l'hébergement, non retenu.
- Vidéo locale : 2 Go au plus (limite de l'API Files) ; au-delà, la découper ou la compresser.

## Licence

Apache-2.0
