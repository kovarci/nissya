# Filtres de lancer

[README](../README.md) · [Commandes](commandes.md) · [Fonctionnement](fonctionnement.md) · [Travailleurs](travailleurs.md) · [Conditions](conditions.md) · [Filtres](filtres.md) · [Tableau](tableau.md) · [Pause et décisions](pause-decisions.md) · [Hôtes GPU](hotes-gpu.md) · [Relais manuel](relais-manuel.md)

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

- Aucune erreur ne disparaît : un diagnostic est affiché ou compté avec ses lieux (« aussi : … »). Les lignes `warning:`, `error:` et `fatal:` de git, les refus de `ls`, `find` et `tree` et une ligne de progression qui annonce une erreur (pip) sont toujours affichés, regroupés avec leur compte quand seul un nom change. Le code de sortie est celui de la commande ; la sortie complète reste dans le journal. Format inconnu ou commande hors famille : affichage par défaut (lignes d'erreur et 15 dernières lignes). `--brut` : sortie entière, aucun filtre. Les commandes git tournent avec `LC_ALL=C` (les filtres lisent la forme anglaise).
- JSON (`lib/json.mjs`) : éléments identiques dédoublonnés (`{"×": n, "valeur": …}`), tableaux d'objets en `{colonnes, lignes}` (clé absente = `null`), tableaux de plus de 10 éléments réduits à 4 en tête, 2 en queue et leur nombre omis, chaînes de plus de 160 caractères coupées avec leur longueur, profondeur 7 au plus ; le résultat reste du JSON valide, précédé d'une légende. S'applique à la sortie de `lancer`, aux fichiers JSON ou JSONL de `texte --fichier` et `resumer` à partir de 4 000 caractères (`--brut` : envoyé tel quel ; le gain est noté au journal, champ `allege`) ; refusé si un entier dépasse 15 chiffres ou si le gain est inférieur à 15 %.
- Mesure : `node test/mesure-filtres.mjs` (jetons estimés = caractères / 4), sorties réelles de projets d'essai (node:test, pytest, cargo) et de ce dépôt, anonymisées dans `test/fixtures/filtres` ; tsc, eslint, gcc, go test, dotnet test et build, mvn test et compile et les traces Python suivent leurs formats documentés, essayés sur des exemples écrits à la main, pas sur de vraies sorties. Mesuré le 13/12/2026 sur 28 sorties :

| Famille | Cas | Avant | Après | Économie |
|---|---:|---:|---:|---:|
| `testeur` | 7 | 30 973 | 4 511 | 85 % |
| `git-diff` | 3 | 22 165 | 6 201 | 72 % |
| `git-log` | 4 | 9 147 | 2 470 | 73 % |
| `build` | 3 | 5 555 | 766 | 86 % |
| `listing` | 5 | 6 356 | 675 | 89 % |
| `installation` | 1 | 1 003 | 30 | 97 % |
| `git-status` | 2 | 569 | 419 | 26 % |
| `json` | 3 | 34 281 | 6 288 | 82 % |
| **tous** | 28 | 110 049 | 21 360 | 81 % |

  Les sorties courtes passent inchangées (`ls -la` de 17 lignes : 0 %) ; un catalogue de modèles JSON de 635 Ko tient en 5,8 Ko (99 %).
