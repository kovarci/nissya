---
name: deleguer
description: Déléguer à des modèles gratuits (OpenCode, Codex, Gemini, Groq…) par nissya : tranches mécaniques à critère vérifiable, essais en boucle (tests, compilation, preuve qui doit passer), résumé de longs journaux, relecture de diff, carte d'un projet, gros documents, vidéos YouTube. À préférer à un sous-agent pour ces tâches ; ton propre quota reste pour la conception et les décisions.
---

# Déléguer avec nissya

Tu restes le chef : tu découpes, tu écris le brief, tu vérifies, tu décides. nissya fait travailler des modèles gratuits.

1. `node <NISSYA>/nissya.mjs statut` : qui est disponible. Aucun agent `ok` : sous-agent `mecanique` comme avant.
2. À déléguer : tranche à périmètre fermé dont le succès se vérifie par une commande ; lecture, résumé ou relecture de gros textes ; vidéo ; essais répétés. À garder : conception, décisions, relecture critique finale, tout ce qui touche à des secrets.
3. Confidentialité : la plupart des offres gratuites entraînent sur les données ou n'en disent rien. Projet marqué confidentiel : ajoute `--discret` (seulement les travailleurs qui n'entraînent pas), sinon garde la tâche. Jamais de `.env`, clé ni identifiant dans un brief.
4. Code : `node <NISSYA>/nissya.mjs brief nouveau code` écrit un gabarit (but, fichiers autorisés, critère, interdits, contexte). Puis, dans un worktree ou un arbre git propre :
   `node <NISSYA>/nissya.mjs agir --brief brief.md --dans <dossier> --critere "<commande>" --essais 2`
   Code 0 : critère passé. 2 : échec. 3 : décision requise : la question est dans la boîte (`node <NISSYA>/nissya.mjs decisions`) ; tranche si le choix est technique, puis `repondre <id> <choix|texte>` relance l'agent avec la réponse (reprise de sa session ou nouveau brief ; ne relance pas à la main). 4 : aucun travailleur. 5 : pause globale (`pause`) : ne la contourne pas, par un sous-agent payant non plus, attends `reprendre`.
   Tranche difficile : `meilleur` (mêmes options, `--n 3`) lance plusieurs agents en parallèle et applique le diff du premier qui passe le critère.
5. Vérifie toujours : `git diff --stat`, relance le critère toi-même, lis le diff des fichiers sensibles. Un modèle gratuit se trompe plus souvent que toi.
6. Lire moins : avant de lire un long texte toi-même, prends l'outil qui le réduit.
   - Commande qui peut produire une longue sortie (tests, build, installation, linter) : `node <NISSYA>/nissya.mjs lancer -- <commande>`. Aucun appel de modèle : seuls le code (celui de la commande), la durée et, selon la commande, un filtre (tests : les échecs et le résumé ; build et lint : diagnostics regroupés ; installation ; `git status`, `git diff`, `git log` ; listings ; JSON compacté) ou les lignes d'erreur et les 15 dernières lignes s'affichent (toute la sortie si elle tient en 40 lignes) ; la sortie complète reste dans le journal, la dernière ligne dit combien de lignes manquent. `--brut` donne la sortie entière ; `--resumer` ajoute un résumé par un travailleur.
   - Journal ou sortie déjà sur disque, de plus d'une centaine de lignes : `node <NISSYA>/nissya.mjs resumer build.log` (15 lignes : état final, erreurs avec leurs lignes).
   - Diff à relire : `relire --dans <dépôt>` donne des points douteux en `fichier:ligne — problème`, ou « RAS ». C'est un premier tri avant ta relecture, pas un remplacement.
   - Projet inconnu : `carte <dossier> --sortie carte.md` (200 lignes au plus), au lieu de parcourir les fichiers.
   - Lis toi-même, sans passer par un résumé, quand le détail exact compte (but d'une preuve, erreur à comprendre mot à mot) : le fichier complet du journal est là pour ça ; quand la sortie est courte ; quand le contenu est confidentiel (`resumer`, `relire`, `carte` envoient le texte à un modèle gratuit : `--discret`, sinon lis-le toi-même).
   - Ne passe pas par `lancer` une commande qui ne rend pas la main (serveur, `watch`) : elle ne serait arrêtée qu'après `--delai` (1800 s par défaut).
   - `resumer`, `relire` et `carte` rendent 4 sans travailleur et 5 pendant une pause : lis alors toi-même (`tail -n 80`, recherche des lignes d'erreur), sans sous-agent payant.
   - Si le crochet est installé (`crochet etat`), les tests, builds et installations usuels passent déjà par `lancer` : l'en-tête « sortie complète : <fichier> » indique où lire le détail ; `NISSYA_BRUT=1 <commande>` la lance brute (et `git status`, `git diff`, `git log`, `ls` y passent aussi : relire la sortie complète si un diff compact ne suffit pas).
7. Texte : `node <NISSYA>/nissya.mjs texte "question" --fichier a.md --fichier b.txt --sortie reponse.md`
   Tâche rare, lourde ou à long contexte, quand un chat web ou une application gratuite sans API est à disposition : `node <NISSYA>/nissya.mjs manuel "question" --fichier a.md --site gemini [--verifier "<commande>"]` copie le prompt dans le presse-papiers ; l'utilisateur le colle dans le chat et copie la réponse, que nissya rend (10 minutes d'attente, `--attendre s` ; si elle expire : `manuel --reprendre` ; `--stdin` sans presse-papiers). Il faut un humain devant l'écran : une seule demande groupée, jamais dans une boucle ni dans `file`, jamais avec un secret (le garde-fou refuse, code 1). Code 2 : le critère `--verifier` a échoué (la commande reçoit le chemin de la réponse dans `NISSYA_REPONSE`) ; 5 : pause globale. Dès qu'un travailleur à API est disponible, `texte` est préférable.
8. Vidéo : `node <NISSYA>/nissya.mjs video "https://www.youtube.com/watch?v=…" "Résume et liste les outils cités"` ; une vidéo locale marche aussi (`video fichier.mp4 "question"`, 2 Go au plus : au-delà de 18 Mo elle est envoyée à l'API de Gemini, puis supprimée).
9. Longue série : `file ajouter <commande nissya…>` pour chaque tâche, puis `file executer` en arrière-plan ; `file etat` pour suivre. Une tâche `interrompue` (exécuteur arrêté en cours de route) n'est jamais relancée seule : vérifie son dossier, puis `file relancer <id>`.
10. La sortie complète est dans le journal de nissya ; n'en lis que ce qu'il faut. `journal` montre l'usage du jour ; `tableau` sert le tableau de bord local.
