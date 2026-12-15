// Essai du crochet : node test/essai-crochet.mjs (aucun modèle, aucun agent réel ; réglages dans un dossier temporaire).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crochet, { analyser, fichierReglages, reecrire, reglesRefusees } from '../lib/crochet.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.join(ICI, '..'), NISSYA = path.join(RACINE, 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-crochet-'));
let echecs = 0;
const verifie = (nom, cond, info) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; if (info !== undefined) console.log(info); } };
const NI = '/opt/nissya', SEC = { commandes: ['npm test', 'npm run build*', 'npm install', 'cargo test', 'cargo build', 'pytest', 'tsc', 'go test', 'dotnet build', 'make'] };
const a = (c, sec = SEC, opt = {}) => analyser(c, sec, { ICI: NI, ...opt });
const enveloppe = c => `node "${NI}/nissya.mjs" lancer --crochet -- '${c}'`;
// Commande du crochet telle que « installer » l'écrit : chemin de nissya.mjs, puis le fichier de réglages (barres obliques, entre guillemets).
const cite = p => /^[A-Za-z0-9_@+=:,.\/ -]+$/.test(p) ? `"${p}"` : `'${p}'`;
const attendue = (nissyaMjs, f) => `node ${cite(nissyaMjs)} crochet reecrire --reglages ${cite(f.replace(/\\/g, '/'))}`;

// ---------- réécriture : ce qui l'est ----------
verifie('réécrit : npm test devient lancer', a('npm test').commande === enveloppe('npm test'), a('npm test'));
verifie('réécrit : arguments et -- conservés', a('cargo test -- --nocapture').commande === enveloppe('cargo test -- --nocapture') && a('npm run build:prod -- --mode x').commande === enveloppe('npm run build:prod -- --mode x'));
verifie('réécrit : entrée en début de mot (build*), sous-commande exacte sinon', !!a('npm run build').commande && !!a('npm run build:ci').commande && !!a('npm run builder').commande && !a('npm run dev').commande && !a('cargo run').commande && !a('npm tes').commande);
verifie('réécrit : guillemets doubles gardés tels quels', a('pytest -k "a and b"').commande === enveloppe('pytest -k "a and b"') && a('pytest -k "a|b"').commande === enveloppe('pytest -k "a|b"'));
verifie('réécrit : guillemet simple dans une chaîne protégé pour bash', a('pytest -k "it\'s"').commande === `node "${NI}/nissya.mjs" lancer --crochet -- 'pytest -k "it'\\''s"'`);
verifie('réécrit : 2>&1 final retiré (lancer réunit déjà les deux flux)', a('npm test 2>&1').commande === enveloppe('npm test') && a('make   2>&1').commande === enveloppe('make'));
verifie('réécrit : cd dossier && commande garde le cd dans le shell', a('cd sous && npm test').commande === `cd sous && ${enveloppe('npm test')}` && a('cd "mon dossier" && go test ./...').commande === `cd "mon dossier" && ${enveloppe('go test ./...')}`);
verifie('délai : un peu sous celui de l\'outil Bash, au moins 5 s', a('npm test', SEC, { timeoutMs: 600000 }).commande.includes('--delai 595 --') && a('npm test', SEC, { timeoutMs: 3000 }).commande.includes('--delai 5 --') && !a('npm test').commande.includes('--delai'));
verifie('chemin de nissya avec un caractère spécial : entre guillemets simples', analyser('npm test', SEC, { ICI: '/opt/n$issya' }).commande === `node '/opt/n$issya/nissya.mjs' lancer --crochet -- 'npm test'`);

// ---------- réécriture : ce qui ne l'est jamais ----------
const jamais = ['npm test | tail -5', 'npm test > out.log', 'npm test >> out.log', 'npm test 2> err.log', 'npm test < in.txt', 'npm run build && npm test', 'npm test || echo x', 'npm test; ls', 'npm test &',
  'cd a && cd b && npm test', 'cd a; npm test', 'cd a && npm test | tail', 'npm test $(whoami)', 'npm test `whoami`', 'npm test $HOME', "npm test 'a b'", 'npm test\nnpm test', 'npm test\\ x', 'npm test *.js', 'npm test ~/x',
  'npm test #x', 'npm test "a $B"', 'npm test "a`b`"', 'npm test "a\\b"', 'npm test "a !b"', 'npm test "50%"', 'npm test "non fermé', 'npm test é', 'CI=1 npm test', 'NISSYA_BRUT=1 npm test', './npm test', '/usr/bin/npm test',
  '', '   ', 'git commit -m x', 'git push', 'git add .', 'git checkout x', 'git reset --hard', 'git stash', 'git clean -fd', 'git branch -D x', 'git config user.name x', 'git -c core.pager=x status', 'git -C d log', 'git diff --output=x', 'git log --output x', 'git diff --ext-diff', 'git status | head', 'git ls-files', 'git', 'rm -rf x', 'cp a b', 'mv a b', 'mkdir x', 'touch x', 'sed -i x f', 'tee f', 'curl http://x', 'sudo npm test', 'ssh h', 'find . -delete', 'bash -c x',
  'npm test --watch', 'npm test --watch=true', 'npm test -- --watchAll', 'tsc -w', 'tsc --watch', 'pytest --pdb', 'npm test -- --inspect-brk', 'npm test --ui', 'npm run test:watch', 'npm run build:watch', 'dotnet watch test',
  'npm publish', 'cargo test publish', 'npm install login', 'npm run dev', 'npm start', 'cargo run', 'python script.py', 'node x.js', 'dotnet run',
  'node /opt/nissya/nissya.mjs lancer -- npm test', 'node "/opt/nissya/nissya.mjs" lancer --crochet -- \'npm test\'', 'nissya lancer -- npm test', 'npx nissya statut', 'node ../nissya.mjs journal'];
const refusees = jamais.filter(c => a(c).commande);
verifie('jamais réécrit : tube, redirection, chaîne, substitution, variable, git, rm, écriture, interactif, publication, déjà nissya', !refusees.length, refusees);
// Contournements : guillemets qui cachent un mot interdit, abréviations de git, Unicode ou contrôle entre guillemets, extension Windows, lanceurs.
const GITL = { commandes: ['git status', 'git diff', 'git log', 'git*', 'npm test', 'npm run build*', 'npm install', 'tree', 'env', 'time', 'start', 'wsl'] };
const contournes = ['git diff "--output=x"', 'git diff --outp=x', 'git diff --out=x', 'git log --o=x', 'git diff --ext', 'git diff --ex=x', 'git diff "--ext-diff"', 'git log --exe=x', 'git log --op',
  'npm test "-w"', 'npm test "--watch"', 'npm run build -- "pu"blish', 'npm run build "deploy"', 'npm test "a”; calc; “b"', 'npm test "＂ x"', 'npm test "a\tb"', 'npm test "a b"', 'npm test "é"',
  'git.exe commit -m x', 'GIT.EXE push', 'git.cmd add .', 'env rm -rf x', 'time npm test', 'start npm test', 'wsl rm -rf x', 'tree -o liste.txt', 'tree -L 2 -o x', 'tree -ao liste.txt', 'tree -fo x'];
const passes = contournes.filter(c => a(c, GITL).commande);
verifie('contournements refusés : guillemets, abréviations de git, Unicode et contrôle entre guillemets, extension Windows, lanceurs, tree -o', !passes.length, passes);
verifie('règle de l\'agent : la commande lue sans guillemets est visée aussi', !a('npm "install" x', GITL, { refus: ['npm install:*'] }).commande && !a('npm in"stall" x', GITL, { refus: ['npm install x'] }).commande);
verifie('git en lecture : options courantes toujours réécrites (--oneline, --exit-code, --stat)', ['git log --oneline', 'git diff --exit-code', 'git diff --stat', 'git log --no-ext-diff -p'].every(c => !!a(c, GITL).commande));
verifie('toutes les commandes refusées disent pourquoi', jamais.every(c => typeof a(c).raison === 'string' && a(c).raison.length > 5));
verifie('espaces autour : commande rognée', a('  npm test  ').commande === enveloppe('npm test'));
verifie('commande trop longue laissée', !a('npm test ' + 'x'.repeat(2100)).commande);

// ---------- configuration ----------
verifie('liste blanche vide ou absente : rien n\'est réécrit', !analyser('npm test', {}, { ICI: NI }).commande && !analyser('npm test', { commandes: [] }, { ICI: NI }).commande && !analyser('npm test', undefined, { ICI: NI }).commande);
verifie('crochet.actif false : rien n\'est réécrit', !a('npm test', { ...SEC, actif: false }).commande && /actif/.test(a('npm test', { ...SEC, actif: false }).raison));
verifie('liste blanche personnalisée (mot, plusieurs mots, début de mot)', !!a('make check', { commandes: ['make check'] }).commande && !a('make all', { commandes: ['make check'] }).commande && !!a('lake build', { commandes: ['lake build'] }).commande && !!a('npm run test:unit', { commandes: ['npm run test*'] }).commande);
verifie('une entrée plus longue que la commande ne la couvre pas', !a('npm', { commandes: ['npm test'] }).commande);
verifie('git (hors lecture), rm et le reste de la liste noire restent exclus même listés', !a('git commit -m x', { commandes: ['git'] }).commande && !a('git push', { commandes: ['*'] }).commande && !a('git reset --hard', { commandes: ['git reset'] }).commande && !a('rm -rf x', { commandes: ['rm', '*'] }).commande && !a('curl http://x', { commandes: ['*'] }).commande);
const GIT = { commandes: ['git status', 'git diff', 'git log'] };
verifie('git status, diff et log : réécrits quand la liste blanche les cite, arguments gardés', a('git status', GIT).commande === enveloppe('git status') && a('git diff --cached -- lib/x.mjs', GIT).commande === enveloppe('git diff --cached -- lib/x.mjs') && a('git log --oneline -20', GIT).commande === enveloppe('git log --oneline -20') && a('cd d && git status --short', GIT).commande === `cd d && ${enveloppe('git status --short')}` && !a('git show', GIT).commande && !a('git diff', { commandes: ['git status'] }).commande);
verifie('git : une règle deny ou ask sur git laisse la commande telle quelle', !a('git diff', GIT, { refus: ['git diff:*'] }).commande && !a('git log', GIT, { refus: ['git *'] }).commande && !!a('git log', GIT, { refus: ['git push:*'] }).commande);
verifie('crochet.exclure ajoute des options exclues', !a('npm test --maintenant', { ...SEC, exclure: ['--maintenant'] }).commande && !!a('npm test --maintenant', SEC).commande);
// La configuration livrée : tests, builds, linters, installations ; et rien de ce qui doit rester brut.
const vraie = JSON.parse(fs.readFileSync(path.join(RACINE, 'nissya.config.json'), 'utf8')).crochet;
verifie('configuration livrée : section crochet avec une liste blanche', Array.isArray(vraie?.commandes) && vraie.commandes.length > 20 && vraie.commandes.every(c => typeof c === 'string' && c.trim() === c), vraie);
if (vraie) {
  const v = c => !!analyser(c, vraie, { ICI: NI }).commande;
  verifie('configuration livrée : npm test, build, install, cargo, pytest, tsc, go test, dotnet', ['npm test', 'npm run build', 'npm install', 'npm ci', 'cargo test', 'cargo build', 'cargo clippy', 'pytest -x', 'python -m pytest', 'tsc --noEmit', 'npx tsc',
    'go test ./...', 'dotnet build', 'dotnet test', 'pnpm test', 'yarn build', 'pip install -r requirements.txt', 'mvn test', 'make', 'ruff check .'].every(v), ['npm test', 'cargo test', 'pytest', 'tsc', 'go test', 'dotnet build'].filter(c => !v(c)));
  verifie('configuration livrée : git status, diff, log, ls, tree réécrits (lecture seule) ; git hors lecture jamais', ['git status', 'git status --short', 'git diff', 'git diff --cached', 'git diff main..HEAD -- lib/x.mjs', 'git log', 'git log --oneline -20', 'ls', 'ls -la lib', 'tree', 'tree -L 2'].every(v)
    && !['git commit', 'git push', 'git checkout main', 'git reset --hard', 'git stash', 'git -C x status', 'git diff --output=f', 'git log --output=f', 'git diff -w', 'git status | head'].some(v), ['git status', 'git diff', 'git log', 'ls', 'tree'].filter(c => !v(c)));
  verifie('configuration livrée : ni serveur, ni exécution, ni surveillance, ni git hors lecture', ['npm start', 'npm run dev', 'cargo run', 'dotnet run', 'dotnet watch', 'go run main.go', 'python app.py', 'node server.js', 'npx vite', 'git commit -m x', 'git push', 'git add .', 'git checkout x', 'git ls-files', 'rm -rf x', 'find . -name x', 'npm publish', 'tsc --watch', 'vitest'].every(c => !v(c)),
    ['npm start', 'npm run dev', 'cargo run', 'dotnet run', 'go run main.go', 'node server.js', 'vitest'].filter(v));
}

// ---------- fichier de réglages de l'agent : indiqué par l'utilisateur, jamais deviné ----------
// Disposition d'essai : réglages indiqués dans maison/agent/, règles du projet dans projet/agent/ (dossier de même nom).
const maison = path.join(tmp, 'maison'), agentDir = path.join(maison, 'agent'), projet = path.join(tmp, 'projet'), settings = path.join(agentDir, 'settings.json'), local = path.join(projet, 'agent', 'settings.local.json');
fs.mkdirSync(agentDir, { recursive: true }); fs.mkdirSync(path.join(projet, 'agent'), { recursive: true });
const envAvant = Object.fromEntries(['REGLAGES_AGENT', 'REGLAGES_AGENT_AUTRES', 'NISSYA_CROCHET', 'BASH_DEFAULT_TIMEOUT_MS'].map(k => [k, process.env[k]]));
for (const k of Object.keys(envAvant)) delete process.env[k];
const ecrire = (f, o) => fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o));
const home = os.homedir();
verifie('fichier de réglages : --reglages, sinon REGLAGES_AGENT ; ~ développé ; chemin absolu ; aucune valeur par défaut',
  fichierReglages({}) === null && fichierReglages(undefined) === null && fichierReglages({ reglages: '  ' }) === null
  && fichierReglages({ reglages: '~/.essai/settings.json' }) === path.join(home, '.essai', 'settings.json') && fichierReglages({ reglages: '~' }) === path.resolve(home)
  && fichierReglages({ reglages: 'dossier/settings.json' }) === path.resolve('dossier', 'settings.json') && fichierReglages({ reglages: settings }) === settings
  && (() => { process.env.REGLAGES_AGENT = '~/.autre/settings.json'; try { return fichierReglages({}) === path.join(home, '.autre', 'settings.json') && fichierReglages({ reglages: settings }) === settings; } finally { delete process.env.REGLAGES_AGENT; } })(),
  [fichierReglages({}), fichierReglages({ reglages: '~/.essai/settings.json' })]);

// ---------- règles de permission de l'agent : une commande visée n'est pas réécrite ----------
ecrire(settings, { permissions: { allow: ['Bash(npm test:*)'], deny: ['Read(.env)', 'Bash(cargo install:*)'], ask: ['Bash(npm install *)'] } });
ecrire(local, { permissions: { deny: ['Bash(pytest:*)'] } });
verifie('règles lues : deny et ask de Bash (fichier indiqué et local du projet), pas allow ni les autres outils ; le fichier indiqué compte une seule fois',
  JSON.stringify(reglesRefusees(projet, settings).sort()) === JSON.stringify(['cargo install:*', 'npm install *', 'pytest:*']) && reglesRefusees(maison, settings).length === 2 && reglesRefusees(agentDir, settings).length === 2, reglesRefusees(projet, settings));
const sec2 = { commandes: ['npm test', 'npm install', 'cargo install', 'cargo test', 'pytest', 'make', 'go test'] };
const via = (c, cwd = projet, reglages = settings) => JSON.parse(reecrire(JSON.stringify({ tool_name: 'Bash', tool_input: { command: c }, cwd }), { cfg: { crochet: sec2 }, ICI: NI, reglages }) || 'null');
verifie('deny « cargo install:* » : cargo install laissé (même avec des espaces en trop), cargo test réécrit', !via('cargo install x') && !via('cargo   install x') && !via('cd sous && cargo install x') && !!via('cargo test'));
verifie('ask « npm install * » : npm install laissé ; npm test (allow) réécrit', !via('npm install') && !via('npm install lodash') && !!via('npm test'));
verifie('deny du projet (pytest) : laissé, même depuis un sous-dossier ; hors du projet : réécrit', !via('pytest') && !via('pytest', path.join(projet, 'sous', 'profond')) && !!via('pytest', path.join(tmp, 'ailleurs')));
// Le dossier des règles du projet porte le nom du dossier du fichier indiqué (agent ici, autre là).
const autre = path.join(maison, 'autre', 'settings.json');
fs.mkdirSync(path.dirname(autre)); ecrire(autre, {}); fs.mkdirSync(path.join(projet, 'autre')); ecrire(path.join(projet, 'autre', 'settings.json'), { permissions: { ask: ['Bash(make:*)'] } });
verifie('règles du projet : dossier de même nom que celui du fichier indiqué (autre : make visé, pytest non ; agent : l\'inverse)', !via('make', projet, autre) && !!via('pytest', projet, autre) && !!via('make') && !via('pytest'));
fs.rmSync(path.join(projet, 'autre'), { recursive: true }); fs.rmSync(path.dirname(autre), { recursive: true });
// Fichiers supplémentaires (réglages gérés par exemple) : REGLAGES_AGENT_AUTRES, liste au séparateur du système.
const geres = path.join(tmp, 'geres.json'), geres2 = path.join(tmp, 'geres2.json');
ecrire(geres, { permissions: { deny: ['Bash(make:*)'] } }); ecrire(geres2, { permissions: { ask: ['Bash(go test:*)'] } });
process.env.REGLAGES_AGENT_AUTRES = [geres, path.join(tmp, 'absent.json'), geres2].join(path.delimiter);
verifie('REGLAGES_AGENT_AUTRES : règles de ces fichiers aussi (un fichier absent est ignoré)', !via('make') && !via('go test ./...') && !!via('cargo test') && reglesRefusees(projet, settings).includes('make:*'));
ecrire(geres2, '{ cassé');
verifie('REGLAGES_AGENT_AUTRES : un fichier illisible : rien n\'est réécrit', !via('cargo test') && !via('npm test'));
delete process.env.REGLAGES_AGENT_AUTRES;
verifie('sans REGLAGES_AGENT_AUTRES : seules les règles du fichier indiqué et du projet', !!via('make') && !!via('go test ./...'));
ecrire(settings, { permissions: { deny: ['Bash'] } });
verifie('règle « Bash » seule : rien n\'est réécrit', !via('npm test'));
ecrire(settings, { permissions: { ask: ['Bash(*)'] } });
verifie('règle Bash(*) : rien n\'est réécrit', !via('npm test'));
ecrire(settings, { permissions: { deny: ['Bash(np*:*)'] } });
verifie('joker dans le premier mot : npm visé', !via('npm test') && !!via('cargo test'));
ecrire(settings, { permissions: { deny: ['Bash(npm test)', 'Bash(cargo * x)'] } });
verifie('règle sans « :* » : commande entière ; joker au milieu', !via('npm test') && !!via('npm test --coverage') && !via('cargo install x') && !!via('cargo install y'));
// Sans fichier connu, ou avec des règles qu'on ne peut pas lire : rien n'est réécrit (jamais une règle ignorée en silence).
ecrire(settings, {}); ecrire(local, {});
const sansFichier = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npm test' }, cwd: projet });
verifie('sans fichier de réglages connu : rien n\'est réécrit, les règles ne se lisent pas', reecrire(sansFichier, { cfg: { crochet: SEC }, ICI: NI }) === null && reecrire(sansFichier, { cfg: { crochet: SEC }, ICI: NI, reglages: null }) === null
  && !!via('npm test') && (() => { try { reglesRefusees(projet); return false; } catch (e) { return /--reglages/.test(e.message); } })());
const cas = [['fichier indiqué : JSON invalide', settings, '{ pas du json'], ['fichier indiqué : racine inattendue', settings, '[]'], ['fichier indiqué : permissions inattendu', settings, '{"permissions": []}'],
  ['fichier indiqué : deny inattendu', settings, '{"permissions": {"deny": "Bash(npm test)"}}'], ['fichier indiqué : règle qui n\'est pas une chaîne', settings, '{"permissions": {"ask": [3]}}'],
  ['fichier indiqué : dossier à la place du fichier', null, null], ['règles du projet : JSON invalide', local, '{ cassé'], ['règles du projet : racine inattendue', local, '[]']];
const ratees = cas.filter(([, f, contenu]) => {
  fs.rmSync(settings, { recursive: true, force: true }); ecrire(settings, {}); ecrire(local, {});
  if (f) ecrire(f, contenu); else { fs.rmSync(settings); fs.mkdirSync(settings); }
  let leve = false; try { reglesRefusees(projet, settings); } catch { leve = true; }
  return !leve || !!via('npm test');
}).map(c => c[0]);
verifie('règles illisibles ou mal formées : erreur de lecture, et rien n\'est réécrit', !ratees.length, ratees);
fs.rmSync(settings, { recursive: true, force: true });
verifie('fichier indiqué introuvable : rien n\'est réécrit', !via('npm test') && (() => { try { reglesRefusees(projet, settings); return false; } catch (e) { return /introuvable/.test(e.message); } })());
ecrire(settings, '  \n'); ecrire(local, '');
verifie('fichiers vides : aucune règle, la commande est réécrite', !!via('npm test') && reglesRefusees(projet, settings).length === 0);
fs.rmSync(settings); fs.rmSync(path.join(projet, 'agent'), { recursive: true });

// ---------- réponse du crochet (JSON de l'agent en entrée) ----------
ecrire(settings, {});
const entree = (o = {}) => JSON.stringify({ session_id: 's', cwd: projet, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 't', tool_input: { command: 'npm test', description: 'essais', timeout: 60000 }, ...o });
const ctxH = { cfg: { crochet: SEC }, ICI: NI, reglages: settings };
const rep = JSON.parse(reecrire(entree(), ctxH));
verifie('crochet : hookSpecificOutput.updatedInput.command, autres champs gardés, aucune décision de permission',
  rep.hookSpecificOutput.hookEventName === 'PreToolUse' && rep.hookSpecificOutput.updatedInput.command === enveloppe('npm test').replace('--crochet --', '--crochet --delai 55 --')
  && rep.hookSpecificOutput.updatedInput.description === 'essais' && rep.hookSpecificOutput.updatedInput.timeout === 60000 && !('permissionDecision' in rep.hookSpecificOutput) && Object.keys(rep).length === 1, rep);
verifie('crochet : rien pour un autre outil, une commande hors liste, un arrière-plan, un autre événement',
  reecrire(entree({ tool_name: 'Edit' }), ctxH) === null && reecrire(entree({ tool_input: { command: 'ls' } }), ctxH) === null && reecrire(entree({ tool_input: { command: 'npm test', run_in_background: true } }), ctxH) === null
  && reecrire(entree({ hook_event_name: 'PostToolUse' }), ctxH) === null);
verifie('crochet : entrée vide, illisible ou sans commande : rien, sans erreur', ['', 'pas du json', '{}', 'null', '[]', '{"tool_name":"Bash"}', '{"tool_name":"Bash","tool_input":{"command":3}}'].every(x => reecrire(x, ctxH) === null));
verifie('crochet : délai de l\'outil Bash par défaut (120 s) ou BASH_DEFAULT_TIMEOUT_MS', JSON.parse(reecrire(entree({ tool_input: { command: 'npm test' } }), ctxH)).hookSpecificOutput.updatedInput.command.includes('--delai 115 --')
  && (() => { process.env.BASH_DEFAULT_TIMEOUT_MS = '300000'; try { return JSON.parse(reecrire(entree({ tool_input: { command: 'npm test' } }), ctxH)).hookSpecificOutput.updatedInput.command.includes('--delai 295 --'); } finally { delete process.env.BASH_DEFAULT_TIMEOUT_MS; } })());
process.env.NISSYA_CROCHET = '0';
verifie('crochet : NISSYA_CROCHET=0 coupe tout', reecrire(entree(), ctxH) === null);
delete process.env.NISSYA_CROCHET;
verifie('crochet : configuration absente : rien', reecrire(entree(), { ICI: NI, reglages: settings }) === null && reecrire(entree(), { cfg: {}, ICI: NI, reglages: settings }) === null);
fs.rmSync(settings);

// ---------- installer, retirer, état (réglages dans un dossier temporaire) ----------
const sorties = [];
const ctx = (extra = {}) => ({ cfg: { crochet: SEC }, ICI: NI, JOURNAL: path.join(tmp, 'journal'), log: (...x) => sorties.push(x.join(' ')), lire: f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, jour: d => d.toLocaleDateString('sv-SE'), ...extra });
const lance = async (sous, ...reste) => { sorties.length = 0; const code = await crochet('crochet', [sous, ...reste], { reglages: settings }, ctx()); return { code, texte: sorties.join('\n') }; };
const lireJ = () => JSON.parse(fs.readFileSync(settings, 'utf8'));
const sauvegardes = () => fs.readdirSync(agentDir).filter(f => f.startsWith('settings.json.bak-'));
const notres = o => (o.hooks?.PreToolUse || []).flatMap(e => e.hooks || []).filter(h => /crochet reecrire/.test(h.command));
const COMMANDE = attendue(`${NI}/nissya.mjs`, settings);
let r = await lance('installer');
let o = lireJ();
verifie('installer : sans réglages, crée l\'entrée PreToolUse (matcher Bash) avec --reglages, sans sauvegarde', r.code === 0 && o.hooks.PreToolUse.length === 1 && o.hooks.PreToolUse[0].matcher === 'Bash' && o.hooks.PreToolUse[0].hooks[0].type === 'command'
  && o.hooks.PreToolUse[0].hooks[0].command === COMMANDE && o.hooks.PreToolUse[0].hooks[0].timeout === 10 && !sauvegardes().length && !fs.readdirSync(agentDir).some(f => f.endsWith('.tmp')), r.texte + JSON.stringify(o));
const avant = fs.readFileSync(settings, 'utf8');
r = await lance('installer');
verifie('installer : déjà installé, rien réécrit, pas de sauvegarde', r.code === 0 && /déjà installé/.test(r.texte) && fs.readFileSync(settings, 'utf8') === avant && !sauvegardes().length, r.texte);
r = await lance('retirer');
verifie('retirer : ne laisse ni entrée ni hooks vide, sauvegarde faite', r.code === 0 && JSON.stringify(lireJ()) === '{}' && sauvegardes().length === 1 && fs.readFileSync(path.join(agentDir, sauvegardes()[0]), 'utf8') === avant, r.texte);
r = await lance('retirer');
verifie('retirer : absent, rien à faire, pas de nouvelle sauvegarde', r.code === 0 && /absent/.test(r.texte) && sauvegardes().length === 1, r.texte);
// Fusion non destructive : le reste des réglages (autres clés, autres crochets, même matcher) est conservé tel quel.
const original = { env: { A: '1' }, permissions: { deny: ['Read(.env)'], allow: ['Bash(ls:*)'] }, model: 'x',
  hooks: { PreToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'echo edit' }] }, { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo autre-bash' }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'echo stop' }] }] }, statusLine: { type: 'command', command: 'echo s' } };
const texteOriginal = JSON.stringify(original, null, 4) + '\n';
fs.writeFileSync(settings, texteOriginal);
r = await lance('installer');
o = lireJ();
const sansNotre = JSON.parse(JSON.stringify(o)); sansNotre.hooks.PreToolUse = sansNotre.hooks.PreToolUse.filter(e => !(e.hooks || []).some(h => /crochet reecrire/.test(h.command)));
verifie('installer : réglages existants conservés (clés, crochets Edit, Bash et Stop), un crochet de plus', r.code === 0 && JSON.stringify(sansNotre) === JSON.stringify(original) && o.hooks.PreToolUse.length === 3 && notres(o).length === 1, r.texte);
verifie('installer : retrait de 4 espaces conservé, sauvegarde identique à l\'original, avis sur l\'autre crochet Bash', fs.readFileSync(settings, 'utf8').startsWith('{\n    "env"') && sauvegardes().length === 2
  && sauvegardes().some(f => fs.readFileSync(path.join(agentDir, f), 'utf8') === texteOriginal) && /1 autre\(s\) crochet\(s\) PreToolUse sur Bash/.test(r.texte), r.texte);
r = await lance('retirer');
verifie('retirer : revient exactement aux réglages d\'origine, sans toucher aux autres crochets', r.code === 0 && JSON.stringify(lireJ()) === JSON.stringify(original), JSON.stringify(lireJ()));
// Déplacement de nissya : le chemin est mis à jour, pas d'entrée en double.
await lance('installer');
const ctxB = { ...ctx(), ICI: '/ailleurs/nissya' };
sorties.length = 0;
const etatAutre = await crochet('crochet', ['etat'], { reglages: settings }, ctxB), texteAutre = sorties.join('\n');
sorties.length = 0; await crochet('crochet', ['installer'], { reglages: settings }, ctxB);
o = lireJ();
verifie('installer : nissya déplacé, chemin mis à jour sans doublon ; état signalait l\'ancien chemin', etatAutre === 0 && /autre chemin/.test(texteAutre) && notres(o).length === 1 && notres(o)[0].command === attendue('/ailleurs/nissya/nissya.mjs', settings), texteAutre + JSON.stringify(notres(o)));
// Une installation sans --reglages (ancienne forme) est complétée, pas doublée.
o = lireJ(); notres(o)[0].command = `node "${NI}/nissya.mjs" crochet reecrire`; ecrire(settings, o);
r = await lance('etat');
const etatAncien = r.texte;
r = await lance('installer');
verifie('installer : ancienne commande sans --reglages mise à jour sans doublon ; état la signalait', /autre chemin/.test(etatAncien) && r.code === 0 && notres(lireJ()).length === 1 && notres(lireJ())[0].command === COMMANDE, etatAncien + r.texte);
// Fin de ligne CRLF conservée, JSON invalide refusé sans rien écrire.
await lance('retirer');
fs.writeFileSync(settings, '{\r\n  "model": "x"\r\n}\r\n');
await lance('installer');
verifie('installer : fins de ligne CRLF conservées', /\r\n/.test(fs.readFileSync(settings, 'utf8')) && !/[^\r]\n/.test(fs.readFileSync(settings, 'utf8')) && lireJ().model === 'x' && notres(lireJ()).length === 1);
await lance('retirer');
for (const [nom, contenu] of [['JSON invalide', '{ "hooks": '], ['hooks mal formé', '{"hooks": []}'], ['PreToolUse mal formé', '{"hooks": {"PreToolUse": {}}}'], ['racine inattendue', '[1]']]) {
  fs.writeFileSync(settings, contenu); const nb = sauvegardes().length;
  let err = null; try { await lance('installer'); } catch (e) { err = e; }
  verifie(`installer : ${nom} refusé, réglages et sauvegardes intacts`, err && fs.readFileSync(settings, 'utf8') === contenu && sauvegardes().length === nb, err?.message);
}
let err = null; fs.writeFileSync(settings, '{ cassé'); try { await lance('retirer'); } catch (e) { err = e; }
verifie('retirer : JSON invalide refusé, intact', err && fs.readFileSync(settings, 'utf8') === '{ cassé');
fs.rmSync(settings);
// Fichier indiqué : le dossier doit exister (faute de frappe), le fichier est créé s'il manque, un dossier n'est pas un fichier.
const absent = path.join(tmp, 'dossier-absent', 'settings.json');
for (const f of sauvegardes()) fs.rmSync(path.join(agentDir, f));
err = null; try { await crochet('crochet', ['installer'], { reglages: absent }, ctx()); } catch (e) { err = e; }
verifie('installer : dossier du fichier indiqué absent : refusé, rien créé', err && /n'existe pas/.test(err.message) && !fs.existsSync(path.dirname(absent)), err?.message);
err = null; try { await crochet('crochet', ['installer'], { reglages: agentDir }, ctx()); } catch (e) { err = e; }
verifie('installer : un dossier à la place du fichier : refusé', err && /est un dossier/.test(err.message) && !sauvegardes().length, err?.message);
r = await lance('installer');
verifie('installer : fichier absent dans un dossier existant : créé', r.code === 0 && notres(lireJ()).length === 1 && !sauvegardes().length, r.texte);
await lance('retirer'); fs.rmSync(settings);
// Sans fichier connu : installer et retirer refusent avec l'usage, état le dit et continue.
for (const sous of ['installer', 'retirer']) {
  sorties.length = 0; const code = await crochet('crochet', [sous], {}, ctx());
  verifie(`${sous} sans fichier de réglages : refus (code 1), message d'usage, rien écrit`, code === 1 && /--reglages/.test(sorties.join('\n')) && /REGLAGES_AGENT/.test(sorties.join('\n')) && !fs.existsSync(settings), sorties.join('\n'));
}
sorties.length = 0;
const codeEtat = await crochet('crochet', ['etat'], {}, ctx());
verifie('état sans fichier de réglages : le dit, continue (liste blanche, économies), code 0', codeEtat === 0 && /fichier de réglages de l'agent inconnu/.test(sorties.join('\n')) && /liste blanche : 10 entrée/.test(sorties.join('\n')) && /économies/.test(sorties.join('\n')), sorties.join('\n'));
// REGLAGES_AGENT remplace --reglages ; l'option l'emporte.
process.env.REGLAGES_AGENT = settings;
sorties.length = 0; const codeVar = await crochet('crochet', ['installer'], {}, ctx());
verifie('REGLAGES_AGENT : installer l\'utilise quand --reglages manque', codeVar === 0 && notres(lireJ()).length === 1 && lireJ().hooks.PreToolUse[0].hooks[0].command === COMMANDE, sorties.join('\n'));
const optionSeule = path.join(agentDir, 'option.json');
sorties.length = 0; await crochet('crochet', ['installer'], { reglages: optionSeule }, ctx());
verifie('--reglages l\'emporte sur REGLAGES_AGENT', fs.existsSync(optionSeule) && JSON.parse(fs.readFileSync(optionSeule, 'utf8')).hooks.PreToolUse[0].hooks[0].command === attendue(`${NI}/nissya.mjs`, optionSeule));
delete process.env.REGLAGES_AGENT; fs.rmSync(optionSeule); fs.rmSync(settings);
// État : installé ou non, liste blanche, règles, économies du journal, essai à blanc d'une commande (depuis un dossier sans règles).
const cwd0 = process.cwd(); process.chdir(projet);
r = await lance('etat');
verifie('état : absent des réglages, liste blanche comptée, aucune économie', r.code === 0 && /absent de .*settings\.json/.test(r.texte) && /liste blanche : 10 entrée/.test(r.texte) && /aucune commande réécrite/.test(r.texte), r.texte);
await lance('installer');
fs.mkdirSync(path.join(tmp, 'journal'), { recursive: true });
const maint = new Date().toISOString(), vieux = new Date(Date.now() - 3 * 864e5).toISOString();
fs.writeFileSync(path.join(tmp, 'journal', 'journal.jsonl'), [{ quand: vieux, cmd: 'crochet', economise: 1000 }, { quand: maint, cmd: 'crochet', economise: 250 }, { quand: maint, cmd: 'crochet', economise: -5 }, { quand: maint, cmd: 'lancer', economise: 9999 }]
  .map(x => JSON.stringify(x)).join('\n') + '\npas du json\n');
r = await lance('etat');
verifie('état : installé, aucune règle de permission, économies du crochet seulement (total et jour)', r.code === 0 && /crochet : installé dans/.test(r.texte) && /règles de permission : 0 règle/.test(r.texte) && /3 commande\(s\), ~1250 jetons épargnés au chef \(aujourd'hui : 2, ~250\)/.test(r.texte), r.texte);
r = await lance('etat', 'npm test -- --coverage');
verifie('état « commande » : essai à blanc, réécrite', r.code === 0 && r.texte.includes(`serait réécrite : ${enveloppe('npm test -- --coverage')}`), r.texte);
r = await lance('etat', 'git commit -m x');
verifie('état « commande » : essai à blanc, laissée avec sa raison', r.code === 0 && /resterait telle quelle : exclue pour toujours/.test(r.texte), r.texte);
ecrire(settings, { permissions: { deny: ['Bash(npm test:*)'] } });
r = await lance('etat', 'npm test');
const r2 = await lance('etat');
verifie('état : une règle deny est vue (commande laissée, règle comptée)', /resterait telle quelle : visée par la règle Bash\(npm test:\*\)/.test(r.texte) && /règles de permission : 1 règle/.test(r2.texte), r.texte + r2.texte);
ecrire(settings, '{ cassé');
r = await lance('etat', 'npm test');
verifie('état « commande » : règles illisibles, le dit et ne réécrit rien', r.code === 0 && /règles de permission inconnues .*JSON invalide/.test(r.texte) && /resterait telle quelle/.test(r.texte), r.texte);
sorties.length = 0; const codeSans = await crochet('crochet', ['etat', 'npm', 'test'], {}, ctx());
verifie('état « commande » sans fichier de réglages : resterait telle quelle', codeSans === 0 && /resterait telle quelle : règles de permission inconnues/.test(sorties.join('\n')), sorties.join('\n'));
process.chdir(cwd0);
r = await lance('inconnu');
verifie('sous-commande inconnue ou absente : usage, code 1', r.code === 1 && /usage : crochet/.test(r.texte) && (await lance()).code === 1);
fs.rmSync(settings, { force: true });
for (const [k, v] of Object.entries(envAvant)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }

// ---------- par la ligne de commande : crochet de bout en bout, économies au tableau ----------
const cfgCli = path.join(tmp, 'cfg.json'), journalCli = path.join(tmp, 'journal-cli'), agentCli = path.join(tmp, 'agent-cli'), reglagesCli = path.join(agentCli, 'settings.json'), reglagesRefus = path.join(tmp, 'refus.json');
fs.writeFileSync(cfgCli, JSON.stringify({ profils: {}, workers: {}, crochet: { commandes: ['node bruit.mjs', 'node vide.mjs'] } }));
fs.mkdirSync(agentCli); fs.writeFileSync(reglagesCli, '{}\n'); fs.writeFileSync(reglagesRefus, JSON.stringify({ permissions: { deny: ['Bash(node bruit.mjs:*)'] } }));
const projetCli = path.join(tmp, 'projet-cli'); fs.mkdirSync(projetCli, { recursive: true });
fs.writeFileSync(path.join(projetCli, 'bruit.mjs'), "const n = Number(process.argv[2] || 100);\nfor (let i = 1; i <= n; i++) console.log(i === 7 ? 'ERREUR: boum' : 'ligne ' + i);\nprocess.exit(Number(process.argv[3] || 0));");
// HISTORIQUE_AGENT : un chemin qui n'existe pas, pour que le tableau ne lise pas les transcriptions de la machine.
// REGLAGES_AGENT et REGLAGES_AGENT_AUTRES sont fixés ici : ni l'environnement ni un fichier .env de la machine n'entrent dans l'essai.
const envCli = { ...process.env, NISSYA_CONFIG: cfgCli, NISSYA_JOURNAL: journalCli, HISTORIQUE_AGENT: path.join(tmp, 'pas-d-historique'), REGLAGES_AGENT: reglagesCli, REGLAGES_AGENT_AUTRES: path.join(tmp, 'pas-de-regles.json') };
delete envCli.NISSYA_CROCHET; delete envCli.BASH_DEFAULT_TIMEOUT_MS;
const lireOu = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const lireJournalCli = () => lireOu(path.join(journalCli, 'journal.jsonl')).split('\n').filter(Boolean).map(l => JSON.parse(l));
const nissya = (args, stdin = '', cwd = projetCli) => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env: envCli, cwd });
  let out = '', er = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => er += d);
  p.stdin.on('error', () => {}); p.stdin.end(stdin);
  p.on('close', code => res({ code, out, err: er }));
});
const entreeCli = c => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd: projetCli, tool_input: { command: c, timeout: 120000 } });
const hook = (c, ...args) => nissya(['crochet', 'reecrire', ...args], entreeCli(c));
let h = await hook('node bruit.mjs 100 3', '--reglages', reglagesCli);
let j = null; try { j = JSON.parse(h.out); } catch {}
const reecrite = j?.hookSpecificOutput?.updatedInput?.command || '';
verifie('ligne de commande : crochet reecrire --reglages répond le JSON attendu, rien d\'autre sur stdout', h.code === 0 && j?.hookSpecificOutput?.hookEventName === 'PreToolUse' && reecrite.startsWith('node ') && reecrite.includes(' lancer --crochet --delai 115 -- \'node bruit.mjs 100 3\'')
  && h.out.trim() === JSON.stringify(j), h.out + h.err);
h = await hook('node bruit.mjs 100 3');
verifie('ligne de commande : sans --reglages, REGLAGES_AGENT désigne le fichier', h.code === 0 && JSON.parse(h.out || 'null')?.hookSpecificOutput?.updatedInput?.command === reecrite, h.out + h.err);
h = await hook('node bruit.mjs 100 3', '--reglages', reglagesRefus);
verifie('ligne de commande : --reglages l\'emporte ; une règle deny dans ce fichier : stdout vide, code 0', h.code === 0 && h.out === '', h.out + h.err);
h = await hook('node bruit.mjs 100 3', '--reglages', path.join(tmp, 'absent', 'settings.json'));
verifie('ligne de commande : fichier de réglages introuvable : rien n\'est réécrit, stdout vide, code 0', h.code === 0 && h.out === '', h.out + h.err);
h = await hook('node autre.mjs', '--reglages', reglagesCli);
verifie('ligne de commande : commande hors liste, entrée illisible ou vide : stdout vide, code 0', h.code === 0 && h.out === '' && (await nissya(['crochet', 'reecrire', '--reglages', reglagesCli], 'pas du json')).out === '' && (await nissya(['crochet', 'reecrire', '--reglages', reglagesCli], '')).code === 0, h.out + h.err);
r = await nissya(['crochet', 'installer', '--reglages']);
verifie('ligne de commande : --reglages sans valeur : erreur, code 1', r.code === 1 && /--reglages attend une valeur/.test(r.out + r.err), r.out + r.err);
// La commande réécrite, lancée par bash comme le fait l'outil Bash : code de sortie conservé, sortie réduite, économie au journal et au tableau.
// bash : sous Windows, celui de Git (le « bash » du PATH peut être celui de WSL) ; ailleurs, celui du PATH.
const gitExec = process.platform === 'win32' ? spawnSync('git', ['--exec-path'], { encoding: 'utf8' }) : null;
const candidats = process.platform === 'win32'
  ? [...[['ProgramFiles', ''], ['ProgramFiles(x86)', ''], ['LOCALAPPDATA', 'Programs']].map(([v, d]) => process.env[v] && path.join(process.env[v], d, 'Git', 'bin', 'bash.exe')),
    gitExec?.status === 0 && gitExec.stdout.trim() && path.join(gitExec.stdout.trim(), '..', '..', '..', 'bin', 'bash.exe')]
  : ['bash'];
const BASH = candidats.filter(Boolean).find(b => { const t = spawnSync(b, ['-c', 'echo ok'], { encoding: 'utf8' }); return t.status === 0 && t.stdout.trim() === 'ok'; });
const exec = (c, input) => spawnSync(BASH, ['-c', c], { cwd: projetCli, env: envCli, encoding: 'utf8', input });
if (!BASH) console.log('OK   (ignoré : bash introuvable, commande réécrite non exécutée)');
else {
  let x = exec(reecrite);
  verifie('commande réécrite exécutée par bash : code de la commande, en-tête, erreurs, fin de sortie, sortie complète au journal',
    x.status === 3 && /^code 3, \d+,\d s, 100 lignes, sortie complète : /.test(x.stdout) && /erreurs :\n7: ERREUR: boum/.test(x.stdout) && /15 dernières lignes :\nligne 86/.test(x.stdout) && !/^ligne 50$/m.test(x.stdout), x.stdout + x.stderr);
  const f = /sortie complète : (.+)/.exec(x.stdout)?.[1].trim();
  verifie('sortie complète gardée dans le journal du jour', !!f && f.startsWith(journalCli) && lireOu(f).includes('ligne 50'), f);
  const lj = lireJournalCli();
  verifie('journal : une ligne « crochet » (pas « lancer »), code, économie positive, aucun appel de modèle', lj.length === 1 && lj[0].cmd === 'crochet' && lj[0].travailleur === 'local' && lj[0].code === 3 && lj[0].economise > 0, lj);
  fs.mkdirSync(path.join(projetCli, 'sous'));
  fs.writeFileSync(path.join(projetCli, 'sous', 'vide.mjs'), 'console.log("depuis le sous-dossier", process.cwd().split(/[\\\\/]/).pop());');
  const rc = JSON.parse((await hook('cd sous && node vide.mjs', '--reglages', reglagesCli)).out).hookSpecificOutput.updatedInput.command;
  x = exec(rc);
  verifie('cd dossier && commande : la commande tourne dans le dossier, sortie courte entière', rc.startsWith('cd sous && node ') && x.status === 0 && /depuis le sous-dossier sous/.test(x.stdout), rc + x.stdout + x.stderr);
  // Économies au tableau : la carte « Par commande » compte le crochet.
  const tab = spawn(process.execPath, [NISSYA, 'tableau', '--port', '0'], { env: envCli });
  const base = await new Promise((ok, ko) => { let s = ''; const t = setTimeout(() => ko(new Error('pas d\'URL : ' + s)), 15000); const lit = d => { s += d; const m = s.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); ok(m[0]); } }; tab.stdout.on('data', lit); tab.stderr.on('data', lit); }).catch(e => { console.log(e.message); return null; });
  if (base) {
    const e = JSON.parse(await (await fetch(base + 'api/etat')).text());
    verifie('tableau : économies par commande « crochet », total et jour comptés', e.economies.par_commande.crochet > 0 && e.economies.total >= e.economies.par_commande.crochet && e.economies.jour > 0, e.economies);
  } else verifie('tableau démarré', false);
  tab.kill();
  r = await nissya(['crochet', 'etat', '--reglages', reglagesCli]);
  verifie('ligne de commande : crochet etat compte les économies du crochet', r.code === 0 && /économies : 2 commande\(s\), ~\d+ jetons épargnés/.test(r.out) && /absent de /.test(r.out), r.out + r.err);
}
// installer et retirer par la ligne de commande, dans le dossier de réglages temporaire.
r = await nissya(['crochet', 'installer', '--reglages', reglagesCli]);
const posee = lireOu(reglagesCli) ? JSON.parse(lireOu(reglagesCli)).hooks?.PreToolUse?.[0]?.hooks?.[0]?.command : '';
verifie('ligne de commande : crochet installer --reglages écrit les réglages (chemins de nissya.mjs et du fichier, sans antislash)', r.code === 0 && posee === attendue(NISSYA.replace(/\\/g, '/'), reglagesCli), r.out + r.err + posee);
if (BASH) {
  // Le crochet installé, tel que l'hôte le lance : la commande des réglages exécutée par bash, le JSON de l'outil sur l'entrée standard.
  const x = exec(posee, entreeCli('node bruit.mjs 100 3'));
  verifie('commande installée exécutée par bash : répond la même réécriture, rien d\'autre sur stdout', x.status === 0 && x.stdout === JSON.stringify(j) && JSON.parse(x.stdout).hookSpecificOutput.updatedInput.command === reecrite, x.stdout + x.stderr);
}
r = await nissya(['crochet', 'retirer', '--reglages', reglagesCli]);
verifie('ligne de commande : crochet retirer', r.code === 0 && JSON.stringify(JSON.parse(fs.readFileSync(reglagesCli, 'utf8'))) === '{}', r.out + r.err);
r = await nissya(['crochet']);
verifie('ligne de commande : crochet seul affiche l\'usage, code 1', r.code === 1 && /usage : crochet/.test(r.out), r.out);
r = await nissya(['lancer', '--', 'node', '-e', '"console.log(1)"']);
verifie('lancer sans --crochet : toujours noté « lancer »', r.code === 0 && lireJournalCli().at(-1)?.cmd === 'lancer', r.out + r.err);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
