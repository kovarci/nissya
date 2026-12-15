# Hôtes GPU

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

Un notebook GPU peut servir de travailleur texte : un serveur compatible OpenAI derrière un tunnel, inscrit pour la durée de la session. Aucun GPU gratuit durable n'est promis : Lightning AI et Modal permettent d'héberger ce serveur, mais leur GPU est un crédit, pas un droit (conditions de chaque palier : [Conditions des plates-formes](#conditions-des-plates-formes)).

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

## Conditions des plates-formes

Hôtes GPU gratuits (conditions officielles lues le 13/12/2026) : héberger un serveur d'inférence derrière un tunnel est exclu sur Colab (sa FAQ interdit les services web sans rapport avec le calcul interactif, les shells distants, les proxys distants et le contournement de l'interface du notebook), sur Kaggle (usage personnel ; la politique d'usage vise toute activité sans rapport avec la science des données), sur SageMaker Studio Lab (formation et enseignement, pas de charge de production) et sur Hugging Face ZeroGPU (Gradio seul, GPU seulement dans une fonction décorée, 5 minutes par jour). Permis : Lightning AI (ports publics à jeton et serveur vLLM documentés ; mais le plan gratuit n'a pas de GPU durable : crédits d'inscription uniques, un compte par personne, téléphone non virtuel) et Modal (l'inférence est le produit ; 30 $ de crédit par mois, mais moyen de paiement exigé et dépassement facturé : fixer un budget). Sans GPU gratuit durable : Oracle (Always Free sans GPU), Azure pour étudiants (100 $ pour 12 mois) et Google Cloud (300 $ pour 90 jours) ; Paperspace : GPU gratuit réservé aux projets publics, sans garantie, conditions muettes sur l'hébergement, non retenu.
