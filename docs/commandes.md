# Commandes

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

| Commande | Rôle |
|---|---|
| `node nissya.mjs statut` | travailleurs disponibles, reste estimé du jour, réussites mesurées, ordre effectif des profils |
| `node nissya.mjs banc [--via a,b] [--taches t1,t2] [--agents]` | tâches courtes vérifiées localement, sans cache : `calcul`, `json`, `code` (exécuté dans `node:vm`, une seconde au plus), `erreur` (première erreur d'un journal), `relecture` (ligne d'un bogue dans un diff) ; `--agents` : chaque agent fait un `agir` dans un dossier temporaire (créer `somme.mjs`, critère `node -e`) ; travailleurs en parallèle ; une ligne par travailleur (réussites, durée moyenne, tâches ratées) ; dernier résultat par travailleur et tâche dans `journal/banc.json` |
| `node nissya.mjs sonder [--via a,b] [--delai s]` | une question neutre à chaque travailleur texte configuré, sans cache : une ligne chacun, ok ou erreur et durée (valide les clés d'un coup) |
| `node nissya.mjs agir --brief b.md [--dans <dossier>] --critere "<cmd>" [--essais 2]` | un agent gratuit modifie le dossier ; le critère décide du succès |
| `node nissya.mjs meilleur --brief b.md --dans <dépôt> --critere "<cmd>" [--n 3]` | N agents en parallèle, chacun dans un worktree ; le diff du premier qui passe le critère est appliqué |
| `node nissya.mjs texte "question" --fichier a.md [--sortie r.md]` | réponse texte : gros documents, traductions ; `--fichier -` lit l'entrée standard |
| `node nissya.mjs resumer <fichier \| -> [--consigne "…"]` | journal ou sortie longue en 15 lignes : état final, erreurs avec leurs lignes, essais en échec |
| `node nissya.mjs lancer [--delai s] [--lignes n] [--resumer] [--brut] -- <commande…>` | exécute la commande, garde toute sa sortie dans le journal et n'affiche que le code, la durée et, selon la commande, un filtre (tests, builds, installations, git, listings, JSON : voir [Filtres de lancer](filtres.md)) ou les lignes d'erreur et les 15 dernières lignes (ou la sortie entière si elle tient en 40 lignes) ; `--resumer` : résumé par un travailleur à la place des erreurs ; `--brut` : sortie entière ; code de sortie = celui de la commande |
| `node nissya.mjs crochet installer \| retirer \| etat ["commande"] --reglages <fichier>` | crochet `PreToolUse` de l'orchestrateur : les tests, builds, linters et installations de la liste blanche passent par `lancer`, sans appel de modèle ; le fichier de réglages de l'agent est indiqué par vous (voir [Crochet](../README.md#crochet)) |
| `node nissya.mjs relire [--dans <dépôt>] [--base <ref>]` | diff et fichiers non suivis : points douteux en `fichier:ligne — problème`, sinon « RAS » |
| `node nissya.mjs carte <dossier> [--sortie carte.md]` | carte du projet en 200 lignes au plus |
| `node nissya.mjs hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n]`, `hote retirer <nom>`, `hote etat` | hôte GPU éphémère : un point d'accès compatible OpenAI (serveur d'un notebook derrière un tunnel, voir [Hôtes GPU](hotes-gpu.md)), en dernier des profils texte, resumer et carte |
| `node nissya.mjs manuel "tâche" [--fichier f]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f]`, `manuel --reprendre`, `manuel --stdin` | relais semi-manuel pour les chats web et applications gratuits sans API : le prompt de `texte` est copié dans le presse-papiers, tu le colles dans le chat de ton choix et tu copies la réponse, que nissya prend (voir [Relais manuel](relais-manuel.md)) |
| `node nissya.mjs video <url YouTube publique \| fichier> "question"` | Gemini regarde la vidéo (fichier local jusqu'à 2 Go) |
| `node nissya.mjs brief nouveau [code\|doc\|essais]` | gabarit de brief dans `brief.md`, sans écraser |
| `node nissya.mjs file ajouter <commande…>`, `file executer`, `file etat`, `file relancer <id>` | file d'attente de commandes nissya, exécutées une à une ; les options de la commande mise en file sont gardées (`file ajouter lancer -- npm test`) |
| `node nissya.mjs pause [--duree 2h] [--via a,b]`, `reprendre` | suspend ou rétablit les appels aux travailleurs (tous, ou ceux de `--via`) ; code 5 pendant la pause |
| `node nissya.mjs decisions [--tout]`, `decisions clore <id>` | décisions en attente : un agent s'est arrêté à sa question |
| `node nissya.mjs repondre <id> <choix\|texte> [--attendre]` | relance l'agent avec la réponse |
| `node nissya.mjs reveiller [--encore] [--dans dossier]` | ouvre l'agent de pilotage dans un terminal, seulement s'il y a des décisions en attente |
| `node nissya.mjs tableau [--port 4321]` | tableau de bord local, décisions et pause comprises ; écritures protégées par un jeton |
| `node nissya.mjs journal [n]` | dernières délégations, compte du jour |
| `node nissya.mjs competence <dossier des compétences>` | installe la compétence `deleguer` dans le dossier des compétences de l'orchestrateur (chemin : voir [Installation](../README.md#installation)) |

`node nissya.mjs aide` affiche toutes les commandes ; une option inconnue ou sans valeur est refusée (code 1), comme une valeur numérique illisible ou négative (`--delai 30s`, `--essais`, `--lignes`, `--n`, `--delai-critere`).

Options : `--via a,b` (travailleurs imposés), `--discret` (seulement ceux qui n'entraînent pas sur les données), `--sans-cache`, `--sortie f`.

Codes de sortie : 0 succès, 1 erreur, 2 critère en échec, 3 décision requise (voir [Pause et décisions](pause-decisions.md)), 4 aucun travailleur, 5 pause globale (attendre `reprendre`, ne pas contourner).
