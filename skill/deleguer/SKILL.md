---
name: deleguer
description: Déléguer à des modèles gratuits ou locaux (OpenCode, Codex, Gemini, Ollama…) par le relais : tranches mécaniques à critère vérifiable, essais en boucle (tests, compilation, preuve qui doit passer), résumés de gros documents, lecture de vidéos YouTube. À préférer à un sous-agent Claude pour ces tâches ; le quota Claude reste pour la conception et les décisions.
---

# Déléguer avec le relais

Tu restes le chef : tu découpes, tu écris le brief, tu vérifies, tu décides. Le relais fait travailler des modèles gratuits.

1. `node <RELAIS>/relais.mjs statut` : qui est disponible. Aucun agent `ok` : sous-agent `mecanique` comme avant.
2. À déléguer : tranche à périmètre fermé dont le succès se vérifie par une commande ; lecture ou résumé de gros documents ; vidéo ; essais répétés. À garder : conception, décisions, relecture critique, tout ce qui touche à des secrets.
3. Confidentialité : les offres gratuites peuvent entraîner sur les données. Projet marqué confidentiel dans son CLAUDE.md : `texte --prive` (local) ou rester dans Claude. Jamais de `.env`, clé ni identifiant dans un brief.
4. Code : brief court (but, fichiers autorisés, critère, interdits), dans un worktree ou un arbre git propre :
   `node <RELAIS>/relais.mjs agir --brief brief.md --dans <dossier> --critere "<commande>" --essais 2`
   Code 0 : critère passé. 2 : échec. 3 : décision requise (lis le rapport, tranche, relance). 4 : aucun travailleur.
5. Vérifie toujours : `git diff --stat`, relance le critère toi-même, lis le diff des fichiers sensibles. Un modèle gratuit se trompe plus souvent que toi.
6. Texte : `node <RELAIS>/relais.mjs texte "question" --fichier a.md --fichier b.txt --sortie reponse.md`
7. Vidéo : `node <RELAIS>/relais.mjs video "https://www.youtube.com/watch?v=…" "Résume et liste les outils cités"`
8. La sortie complète est dans le journal du relais ; n'en lis que ce qu'il faut. `journal` montre l'usage du jour.
