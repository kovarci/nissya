# Pause et décisions

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

- [Pause](#pause)
- [Décisions](#décisions)
- [Escalade](#escalade)

Principe repris d'Agent Autoloop (MIT) : l'agent s'arrête à sa question, aucun processus n'attend, la réponse relance sa conversation.

## Pause

`node nissya.mjs pause [--duree 2h] [--via a,b]` pose un drapeau dans `journal/etat.json` (clé `_pause`) ; `reprendre` le lève. Durées : `30m`, `2h`, `1h30`, `1j` (un nombre seul compte en minutes, 30 jours au plus) ; sans durée, la pause dure jusqu'à `reprendre`. Tant qu'elle dure, aucun appel ne part vers un travailleur (texte, vidéo, agent) : `agir`, `meilleur` et les commandes texte rendent le code 5, sans retomber sur un autre travailleur ; une réponse déjà en cache reste servie ; les appels en cours se terminent. Avec `--via`, seuls ces travailleurs sont sautés. `file executer` attend la reprise au lieu de sortir, puis continue. `statut` et le tableau montrent la pause. Les pauses de quota (`pause_quota_min`) sont distinctes et restent intactes.

## Décisions

Un agent qui écrit `## Décision requise` dans son rapport, puis sa question et `Options :` (une ligne `- libellé` par option), s'arrête. `agir`, `meilleur` ou une tâche de `file` rendent alors le code 3 et la question entre dans `journal/decisions.json` : identifiant, question, options, dossier, travailleur, tâche de la file, session de l'agent quand sa ligne de commande sait la lister. `node nissya.mjs decisions` les liste ; `repondre <id> <numéro | lettre | libellé d'une option | texte libre>` enregistre la réponse et relance l'agent. Si la configuration du travailleur a un champ `reprise` (OpenCode) et que la session est connue, sa conversation reprend (`reprise.args`, où `{session}` est remplacé ; `reprise.session` liste les sessions en JSON) ; sinon un nouveau brief reprend l'ancien et ajoute la question et la réponse. La relance garde les options de la commande d'origine (`--critere`, `--via`…) ; une tâche de `file` passe de `decision` à `fini`. Si la relance n'a pas pu avoir lieu (dossier absent, arbre non propre, aucun travailleur disponible), la réponse reste enregistrée : `repondre <id>` réessaie. `decisions clore <id>` abandonne une décision ; les décisions closes sont purgées après `journal_jours` jours. Pendant une pause, la réponse est enregistrée et la relance attend la reprise (`--attendre`) ou est refusée avec le code 5.

## Escalade

À la création d'une décision : notification de bureau (PowerShell sur Windows, `osascript` sur macOS, `notify-send` ailleurs ; `"notif_bureau": false` la coupe) et, si `NTFY_SUJET` (ou `ntfy_sujet`) est défini, un POST vers ntfy (`ntfy_serveur`, `https://ntfy.sh` par défaut). Les messages disent seulement « N décision(s) en attente », jamais la question ni un chemin, et au plus un par `notif_espacement_s` secondes (60). Le sujet ntfy fait office de mot de passe : le mettre dans `.env` plutôt que dans la configuration, que git suit. `node nissya.mjs reveiller` ouvre un terminal avec la commande `REVEIL_COMMANDE` (dans `.env` : la ligne de lancement de l'agent de pilotage) et un prompt qui résume les décisions en attente ; sans décision en attente, il ne fait rien ; pour les mêmes décisions, il ne rouvre pas avant `reveil_min` minutes (60), sauf avec `--encore`. Le texte des questions vient des agents : le prompt le donne comme données, pas comme instructions ; ses caractères de contrôle sont retirés (comme dans la sortie de `decisions`) et, sous Windows, il tient sur une ligne et chaque `%` devient `％` (aucune variable développée par `cmd.exe`). Le terminal ouvert ne reçoit ni `TABLEAU_JETON` ni `NTFY_SUJET`.
