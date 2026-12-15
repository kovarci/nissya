# Tableau

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

`node nissya.mjs tableau` sert une page sur `http://127.0.0.1:4321/` (hôte local seulement), en un seul fichier sans ressource externe : thème clair ou sombre (suit le système, bouton pour changer), adaptée au téléphone. Sans `TABLEAU_JETON` dans `.env`, elle reste en lecture seule.

## Contenu

- Bandeau d'alerte si une décision attend, indicateurs du jour (appels, jetons, économie, fournisseurs disponibles).
- Décisions en attente (question, options, dossier, agent) avec un champ de réponse : la réponse est enregistrée, puis l'agent est relancé en arrière-plan (sortie dans `journal/decisions/<id>.log`) ; une décision peut aussi être close sans relance. Pause (durée, travailleurs visés) et reprise ; la pause en cours est affichée.
- Activité des 14 derniers jours par résultat (réussi, cache, quota, échec), économies estimées.
- La carte Économies affiche les jetons économisés (aujourd'hui, 7 jours, 30 jours, total), leur répartition par commande, par famille de filtre de `lancer` et par travailleur, le JSON compacté avant l'envoi aux travailleurs (compté à part, hors total) et, si HISTORIQUE_AGENT est défini, leur part de la consommation de l'orchestrateur sur 7 jours. Estimation : jetons traités par le travailleur moins ceux affichés à l'orchestrateur.
- Fournisseurs en cartes : état, pause et sa raison, jauges de requêtes et de jetons du jour, répartition des résultats, durée moyenne ; filtres (utilisables, disponibles, en pause, à configurer) et recherche.
- Dernières délégations ; « Sortie » ouvre la sortie complète dans un tiroir (Échap pour fermer, bouton Copier).
- Avec `HISTORIQUE_AGENT` (dans `.env`), consommation de l'orchestrateur par jour, par projet et par modèle (le cache lu n'est pas tracé, il écraserait l'échelle). Valeur pour l'orchestrateur pris en charge : voir [Variables facultatives](../README.md#variables-facultatives).

Actualisation toutes les 30 s ; le bouton du haut force un rafraîchissement.

## Écritures

Pause, reprise, réponse et clôture exigent `TABLEAU_JETON` (16 caractères au moins, à inventer) dans l'en-tête `Authorization: Bearer`, comparé en temps constant ; la page le demande une fois et le garde dans le navigateur, jamais dans l'adresse. Une écriture doit aussi venir de la même origine, en JSON, 16 Ko au plus ; au plus dix jetons faux par minute, ensuite code 429. Qui détient le jeton peut faire exécuter des instructions par des agents qui approuvent tout : le garder secret et ne l'utiliser qu'en HTTPS.

## Depuis le téléphone

nissya n'écoute que sur `127.0.0.1` et n'embarque aucun tunnel : il faut en fournir un (Tailscale, Cloudflare Tunnel…) vers `127.0.0.1:4321`, qui garde le nom d'hôte d'origine (ne pas le remplacer par `localhost`), puis déclarer ce nom dans `TABLEAU_HOTES` (séparés par des virgules ; ignoré sans jeton valide). Une requête qui n'est pas locale (autre nom d'hôte, ou en-têtes de proxy) exige le jeton, lectures comprises ; la page elle-même ne contient aucune donnée.
