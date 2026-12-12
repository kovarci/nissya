// Essai du crochet Claude Code : node test/essai-crochet.mjs (aucun modèle, aucun vrai Claude Code ; réglages dans un dossier temporaire).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crochet, { analyser, reecrire, reglesRefusees } from '../lib/crochet.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.join(ICI, '..'), NISSYA = path.join(RACINE, 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-crochet-'));
let echecs = 0;
const verifie = (nom, cond, info) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; if (info !== undefined) console.log(info); } };
const NI = '/opt/nissya', SEC = { commandes: ['npm test', 'npm run build*', 'npm install', 'cargo test', 'cargo build', 'pytest', 'tsc', 'go test', 'dotnet build', 'make'] };
const a = (c, sec = SEC, opt = {}) => analyser(c, sec, { ICI: NI, ...opt });
const enveloppe = c => `node "${NI}/nissya.mjs" lancer --crochet -- '${c}'`;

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
  '', '   ', 'git status', 'git log', 'rm -rf x', 'cp a b', 'mv a b', 'mkdir x', 'touch x', 'sed -i x f', 'tee f', 'curl http://x', 'sudo npm test', 'ssh h', 'find . -delete', 'bash -c x',
  'npm test --watch', 'npm test --watch=true', 'npm test -- --watchAll', 'tsc -w', 'tsc --watch', 'pytest --pdb', 'npm test -- --inspect-brk', 'npm test --ui', 'npm run test:watch', 'npm run build:watch', 'dotnet watch test',
  'npm publish', 'cargo test publish', 'npm install login', 'npm run dev', 'npm start', 'cargo run', 'python script.py', 'node x.js', 'dotnet run',
  'node /opt/nissya/nissya.mjs lancer -- npm test', 'node "/opt/nissya/nissya.mjs" lancer --crochet -- \'npm test\'', 'nissya lancer -- npm test', 'npx nissya statut', 'node ../nissya.mjs journal'];
const refusees = jamais.filter(c => a(c).commande);
verifie('jamais réécrit : tube, redirection, chaîne, substitution, variable, git, rm, écriture, interactif, publication, déjà nissya', !refusees.length, refusees);
verifie('toutes les commandes refusées disent pourquoi', jamais.every(c => typeof a(c).raison === 'string' && a(c).raison.length > 5));
verifie('espaces autour : commande rognée', a('  npm test  ').commande === enveloppe('npm test'));
verifie('commande trop longue laissée', !a('npm test ' + 'x'.repeat(2100)).commande);

// ---------- configuration ----------
verifie('liste blanche vide ou absente : rien n\'est réécrit', !analyser('npm test', {}, { ICI: NI }).commande && !analyser('npm test', { commandes: [] }, { ICI: NI }).commande && !analyser('npm test', undefined, { ICI: NI }).commande);
verifie('crochet.actif false : rien n\'est réécrit', !a('npm test', { ...SEC, actif: false }).commande && /actif/.test(a('npm test', { ...SEC, actif: false }).raison));
verifie('liste blanche personnalisée (mot, plusieurs mots, début de mot)', !!a('make check', { commandes: ['make check'] }).commande && !a('make all', { commandes: ['make check'] }).commande && !!a('lake build', { commandes: ['lake build'] }).commande && !!a('npm run test:unit', { commandes: ['npm run test*'] }).commande);
verifie('une entrée plus longue que la commande ne la couvre pas', !a('npm', { commandes: ['npm test'] }).commande);
verifie('git, rm et le reste de la liste noire restent exclus même listés', !a('git status', { commandes: ['git'] }).commande && !a('rm -rf x', { commandes: ['rm', '*'] }).commande && !a('curl http://x', { commandes: ['*'] }).commande);
verifie('crochet.exclure ajoute des options exclues', !a('npm test --maintenant', { ...SEC, exclure: ['--maintenant'] }).commande && !!a('npm test --maintenant', SEC).commande);
// La configuration livrée : tests, builds, linters, installations ; et rien de ce qui doit rester brut.
const vraie = JSON.parse(fs.readFileSync(path.join(RACINE, 'nissya.config.json'), 'utf8')).crochet;
verifie('configuration livrée : section crochet avec une liste blanche', Array.isArray(vraie?.commandes) && vraie.commandes.length > 20 && vraie.commandes.every(c => typeof c === 'string' && c.trim() === c), vraie);
if (vraie) {
  const v = c => !!analyser(c, vraie, { ICI: NI }).commande;
  verifie('configuration livrée : npm test, build, install, cargo, pytest, tsc, go test, dotnet', ['npm test', 'npm run build', 'npm install', 'npm ci', 'cargo test', 'cargo build', 'cargo clippy', 'pytest -x', 'python -m pytest', 'tsc --noEmit', 'npx tsc',
    'go test ./...', 'dotnet build', 'dotnet test', 'pnpm test', 'yarn build', 'pip install -r requirements.txt', 'mvn test', 'make', 'ruff check .'].every(v), ['npm test', 'cargo test', 'pytest', 'tsc', 'go test', 'dotnet build'].filter(c => !v(c)));
  verifie('configuration livrée : ni serveur, ni exécution, ni surveillance, ni git', ['npm start', 'npm run dev', 'cargo run', 'dotnet run', 'dotnet watch', 'go run main.go', 'python app.py', 'node server.js', 'npx vite', 'git status', 'rm -rf x', 'npm publish', 'tsc --watch', 'vitest'].every(c => !v(c)),
    ['npm start', 'npm run dev', 'cargo run', 'dotnet run', 'go run main.go', 'node server.js', 'vitest'].filter(v));
}

// ---------- règles de permission de Claude Code : une commande visée n'est pas réécrite ----------
const cfgDir = path.join(tmp, 'claude'), projet = path.join(tmp, 'projet');
fs.mkdirSync(cfgDir, { recursive: true }); fs.mkdirSync(path.join(projet, '.claude'), { recursive: true });
const envAvant = { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, CLAUDE_PROJECT_DIR: process.env.CLAUDE_PROJECT_DIR, NISSYA_CROCHET: process.env.NISSYA_CROCHET, BASH_DEFAULT_TIMEOUT_MS: process.env.BASH_DEFAULT_TIMEOUT_MS };
process.env.CLAUDE_CONFIG_DIR = cfgDir; delete process.env.CLAUDE_PROJECT_DIR; delete process.env.NISSYA_CROCHET; delete process.env.BASH_DEFAULT_TIMEOUT_MS;
const settings = path.join(cfgDir, 'settings.json');
fs.writeFileSync(settings, JSON.stringify({ permissions: { allow: ['Bash(npm test:*)'], deny: ['Read(.env)', 'Bash(cargo install:*)'], ask: ['Bash(npm install *)'] } }));
fs.writeFileSync(path.join(projet, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { deny: ['Bash(pytest:*)'] } }));
verifie('règles lues : deny et ask de Bash (réglages utilisateur et local du projet), pas allow ni les autres outils', JSON.stringify(reglesRefusees(projet).sort()) === JSON.stringify(['cargo install:*', 'npm install *', 'pytest:*']), reglesRefusees(projet));
const sec2 = { commandes: ['npm test', 'npm install', 'cargo install', 'cargo test', 'pytest'] };
const via = (c, cwd = projet) => JSON.parse(reecrire(JSON.stringify({ tool_name: 'Bash', tool_input: { command: c }, cwd }), { cfg: { crochet: sec2 }, ICI: NI }) || 'null');
verifie('deny « cargo install:* » : cargo install laissé (même avec des espaces en trop), cargo test réécrit', !via('cargo install x') && !via('cargo   install x') && !via('cd sous && cargo install x') && !!via('cargo test'));
verifie('ask « npm install * » : npm install laissé ; npm test (allow) réécrit', !via('npm install') && !via('npm install lodash') && !!via('npm test'));
verifie('deny du projet (pytest) : laissé, même depuis un sous-dossier ; hors du projet : réécrit', !via('pytest') && !via('pytest', path.join(projet, 'sous', 'profond')) && !!via('pytest', path.join(tmp, 'ailleurs')));
process.env.CLAUDE_PROJECT_DIR = projet;
verifie('dossier du projet annoncé à l\'agent : ses règles comptent aussi depuis un autre dossier', !via('pytest', path.join(tmp, 'ailleurs')));
delete process.env.CLAUDE_PROJECT_DIR;
fs.writeFileSync(settings, JSON.stringify({ permissions: { deny: ['Bash'] } }));
verifie('règle « Bash » seule : rien n\'est réécrit', !via('npm test'));
fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: ['Bash(*)'] } }));
verifie('règle Bash(*) : rien n\'est réécrit', !via('npm test'));
fs.writeFileSync(settings, JSON.stringify({ permissions: { deny: ['Bash(np*:*)'] } }));
verifie('joker dans le premier mot : npm visé', !via('npm test') && !!via('cargo test'));
fs.writeFileSync(settings, JSON.stringify({ permissions: { deny: ['Bash(npm test)', 'Bash(cargo * x)'] } }));
verifie('règle sans « :* » : commande entière ; joker au milieu', !via('npm test') && !!via('npm test --coverage') && !via('cargo install x') && !!via('cargo install y'));
fs.writeFileSync(settings, '{ pas du json'); fs.writeFileSync(path.join(projet, '.claude', 'settings.local.json'), '[]');
verifie('réglages illisibles ou inattendus : ignorés, pas d\'erreur', !!via('npm test') && reglesRefusees(projet).length === 0);
fs.rmSync(settings); fs.rmSync(path.join(projet, '.claude'), { recursive: true });

// ---------- réponse du crochet (JSON de Claude Code en entrée) ----------
const entree = (o = {}) => JSON.stringify({ session_id: 's', cwd: projet, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 't', tool_input: { command: 'npm test', description: 'essais', timeout: 60000 }, ...o });
const ctxH = { cfg: { crochet: SEC }, ICI: NI };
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
verifie('crochet : configuration absente : rien', reecrire(entree(), { ICI: NI }) === null && reecrire(entree(), { cfg: {}, ICI: NI }) === null);

// ---------- installer, retirer, état (réglages dans un dossier temporaire) ----------
const sorties = [];
const ctx = (extra = {}) => ({ cfg: { crochet: SEC }, ICI: NI, JOURNAL: path.join(tmp, 'journal'), log: (...x) => sorties.push(x.join(' ')), lire: f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, jour: d => d.toLocaleDateString('sv-SE'), ...extra });
const lance = async (sous, ...reste) => { sorties.length = 0; const code = await crochet('crochet', [sous, ...reste], {}, ctx()); return { code, texte: sorties.join('\n') }; };
const lireJ = () => JSON.parse(fs.readFileSync(settings, 'utf8'));
const sauvegardes = () => fs.readdirSync(cfgDir).filter(f => f.startsWith('settings.json.bak-'));
const notres = o => (o.hooks?.PreToolUse || []).flatMap(e => e.hooks || []).filter(h => /crochet reecrire/.test(h.command));
let r = await lance('installer');
let o = lireJ();
verifie('installer : sans réglages, crée l\'entrée PreToolUse (matcher Bash), sans sauvegarde', r.code === 0 && o.hooks.PreToolUse.length === 1 && o.hooks.PreToolUse[0].matcher === 'Bash' && o.hooks.PreToolUse[0].hooks[0].type === 'command'
  && o.hooks.PreToolUse[0].hooks[0].command === `node "${NI}/nissya.mjs" crochet reecrire` && o.hooks.PreToolUse[0].hooks[0].timeout === 10 && !sauvegardes().length && !fs.readdirSync(cfgDir).some(f => f.endsWith('.tmp')), r.texte + JSON.stringify(o));
const avant = fs.readFileSync(settings, 'utf8');
r = await lance('installer');
verifie('installer : déjà installé, rien réécrit, pas de sauvegarde', r.code === 0 && /déjà installé/.test(r.texte) && fs.readFileSync(settings, 'utf8') === avant && !sauvegardes().length, r.texte);
r = await lance('retirer');
verifie('retirer : ne laisse ni entrée ni hooks vide, sauvegarde faite', r.code === 0 && JSON.stringify(lireJ()) === '{}' && sauvegardes().length === 1 && fs.readFileSync(path.join(cfgDir, sauvegardes()[0]), 'utf8') === avant, r.texte);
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
  && sauvegardes().some(f => fs.readFileSync(path.join(cfgDir, f), 'utf8') === texteOriginal) && /1 autre\(s\) crochet\(s\) PreToolUse sur Bash/.test(r.texte), r.texte);
r = await lance('retirer');
verifie('retirer : revient exactement aux réglages d\'origine, sans toucher aux autres crochets', r.code === 0 && JSON.stringify(lireJ()) === JSON.stringify(original), JSON.stringify(lireJ()));
// Déplacement de nissya : le chemin est mis à jour, pas d'entrée en double.
await lance('installer');
const ctxB = { ...ctx(), ICI: '/ailleurs/nissya' };
sorties.length = 0;
const etatAutre = await crochet('crochet', ['etat'], {}, ctxB), texteAutre = sorties.join('\n');
sorties.length = 0; await crochet('crochet', ['installer'], {}, ctxB);
o = lireJ();
verifie('installer : nissya déplacé, chemin mis à jour sans doublon ; état signalait l\'ancien chemin', etatAutre === 0 && /autre chemin/.test(texteAutre) && notres(o).length === 1 && notres(o)[0].command === 'node "/ailleurs/nissya/nissya.mjs" crochet reecrire', texteAutre + JSON.stringify(notres(o)));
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
// État : installé ou non, liste blanche, économies du journal, essai à blanc d'une commande.
r = await lance('etat');
verifie('état : absent des réglages, liste blanche comptée, aucune économie', r.code === 0 && /absent de .*settings\.json/.test(r.texte) && /liste blanche : 10 entrée/.test(r.texte) && /aucune commande réécrite/.test(r.texte), r.texte);
await lance('installer');
fs.mkdirSync(path.join(tmp, 'journal'), { recursive: true });
const maint = new Date().toISOString(), vieux = new Date(Date.now() - 3 * 864e5).toISOString();
fs.writeFileSync(path.join(tmp, 'journal', 'journal.jsonl'), [{ quand: vieux, cmd: 'crochet', economise: 1000 }, { quand: maint, cmd: 'crochet', economise: 250 }, { quand: maint, cmd: 'crochet', economise: -5 }, { quand: maint, cmd: 'lancer', economise: 9999 }]
  .map(x => JSON.stringify(x)).join('\n') + '\npas du json\n');
r = await lance('etat');
verifie('état : installé, économies du crochet seulement (total et jour)', r.code === 0 && /crochet : installé dans/.test(r.texte) && /3 commande\(s\), ~1250 jetons épargnés au chef \(aujourd'hui : 2, ~250\)/.test(r.texte), r.texte);
r = await lance('etat', 'npm test -- --coverage');
verifie('état « commande » : essai à blanc, réécrite', r.code === 0 && r.texte.includes(`serait réécrite : ${enveloppe('npm test -- --coverage')}`), r.texte);
r = await lance('etat', 'git status');
verifie('état « commande » : essai à blanc, laissée avec sa raison', r.code === 0 && /resterait telle quelle : exclue pour toujours/.test(r.texte), r.texte);
r = await lance('inconnu');
verifie('sous-commande inconnue ou absente : usage, code 1', r.code === 1 && /usage : crochet/.test(r.texte) && (await lance()).code === 1);
fs.rmSync(settings, { force: true });
for (const [k, v] of Object.entries(envAvant)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }

// ---------- par la ligne de commande : crochet de bout en bout, économies au tableau ----------
const cfgCli = path.join(tmp, 'cfg.json'), journalCli = path.join(tmp, 'journal-cli'), claudeCli = path.join(tmp, 'claude-cli');
fs.writeFileSync(cfgCli, JSON.stringify({ profils: {}, workers: {}, crochet: { commandes: ['node bruit.mjs', 'node vide.mjs'] } }));
const projetCli = path.join(tmp, 'projet-cli'); fs.mkdirSync(projetCli, { recursive: true });
fs.writeFileSync(path.join(projetCli, 'bruit.mjs'), "const n = Number(process.argv[2] || 100);\nfor (let i = 1; i <= n; i++) console.log(i === 7 ? 'ERREUR: boum' : 'ligne ' + i);\nprocess.exit(Number(process.argv[3] || 0));");
// HISTORIQUE_AGENT : un chemin qui n'existe pas, pour que le tableau ne lise pas les transcriptions de la machine.
const envCli = { ...process.env, NISSYA_CONFIG: cfgCli, NISSYA_JOURNAL: journalCli, CLAUDE_CONFIG_DIR: claudeCli, HISTORIQUE_AGENT: path.join(tmp, 'pas-d-historique') };
delete envCli.NISSYA_CROCHET; delete envCli.BASH_DEFAULT_TIMEOUT_MS; delete envCli.CLAUDE_PROJECT_DIR;
const lireOu = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const lireJournalCli = () => lireOu(path.join(journalCli, 'journal.jsonl')).split('\n').filter(Boolean).map(l => JSON.parse(l));
const nissya = (args, stdin = '', cwd = projetCli) => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env: envCli, cwd });
  let out = '', er = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => er += d);
  p.stdin.on('error', () => {}); p.stdin.end(stdin);
  p.on('close', code => res({ code, out, err: er }));
});
const hook = c => nissya(['crochet', 'reecrire'], JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd: projetCli, tool_input: { command: c, timeout: 120000 } }));
let h = await hook('node bruit.mjs 100 3');
let j = null; try { j = JSON.parse(h.out); } catch {}
const reecrite = j?.hookSpecificOutput?.updatedInput?.command || '';
verifie('ligne de commande : crochet reecrire répond le JSON attendu, rien d\'autre sur stdout', h.code === 0 && j?.hookSpecificOutput?.hookEventName === 'PreToolUse' && reecrite.startsWith('node ') && reecrite.includes(' lancer --crochet --delai 115 -- \'node bruit.mjs 100 3\'')
  && h.out.trim() === JSON.stringify(j), h.out + h.err);
h = await hook('node autre.mjs');
verifie('ligne de commande : commande hors liste, entrée illisible ou vide : stdout vide, code 0', h.code === 0 && h.out === '' && (await nissya(['crochet', 'reecrire'], 'pas du json')).out === '' && (await nissya(['crochet', 'reecrire'], '')).code === 0, h.out + h.err);
// La commande réécrite, lancée par bash comme le fait l'outil Bash : code de sortie conservé, sortie réduite, économie au journal et au tableau.
// bash : sous Windows, celui de Git (le « bash » du PATH peut être celui de WSL) ; ailleurs, celui du PATH.
const candidats = process.platform === 'win32'
  ? [process.env.CLAUDE_CODE_GIT_BASH_PATH, ...[['ProgramFiles', ''], ['ProgramFiles(x86)', ''], ['LOCALAPPDATA', 'Programs']].map(([v, d]) => process.env[v] && path.join(process.env[v], d, 'Git', 'bin', 'bash.exe'))]
  : ['bash'];
const BASH = candidats.filter(Boolean).find(b => { const t = spawnSync(b, ['-c', 'echo ok'], { encoding: 'utf8' }); return t.status === 0 && t.stdout.trim() === 'ok'; });
if (!BASH) console.log('OK   (ignoré : bash introuvable, commande réécrite non exécutée)');
else {
  const exec = c => spawnSync(BASH, ['-c', c], { cwd: projetCli, env: envCli, encoding: 'utf8' });
  let x = exec(reecrite);
  verifie('commande réécrite exécutée par bash : code de la commande, en-tête, erreurs, fin de sortie, sortie complète au journal',
    x.status === 3 && /^code 3, \d+,\d s, 100 lignes, sortie complète : /.test(x.stdout) && /erreurs :\n7: ERREUR: boum/.test(x.stdout) && /15 dernières lignes :\nligne 86/.test(x.stdout) && !/^ligne 50$/m.test(x.stdout), x.stdout + x.stderr);
  const f = /sortie complète : (.+)/.exec(x.stdout)?.[1].trim();
  verifie('sortie complète gardée dans le journal du jour', !!f && f.startsWith(journalCli) && lireOu(f).includes('ligne 50'), f);
  const lj = lireJournalCli();
  verifie('journal : une ligne « crochet » (pas « lancer »), code, économie positive, aucun appel de modèle', lj.length === 1 && lj[0].cmd === 'crochet' && lj[0].travailleur === 'local' && lj[0].code === 3 && lj[0].economise > 0, lj);
  fs.mkdirSync(path.join(projetCli, 'sous'));
  fs.writeFileSync(path.join(projetCli, 'sous', 'vide.mjs'), 'console.log("depuis le sous-dossier", process.cwd().split(/[\\\\/]/).pop());');
  const rc = JSON.parse((await hook('cd sous && node vide.mjs')).out).hookSpecificOutput.updatedInput.command;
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
  r = await nissya(['crochet', 'etat']);
  verifie('ligne de commande : crochet etat compte les économies du crochet', r.code === 0 && /économies : 2 commande\(s\), ~\d+ jetons épargnés/.test(r.out), r.out + r.err);
}
// installer et retirer par la ligne de commande, dans le dossier de réglages temporaire.
r = await nissya(['crochet', 'installer']);
verifie('ligne de commande : crochet installer écrit les réglages (chemin de nissya.mjs, sans antislash)', r.code === 0 && fs.existsSync(path.join(claudeCli, 'settings.json'))
  && JSON.parse(fs.readFileSync(path.join(claudeCli, 'settings.json'), 'utf8')).hooks.PreToolUse[0].hooks[0].command === `node "${NISSYA.replace(/\\/g, '/')}" crochet reecrire`, r.out + r.err);
r = await nissya(['crochet', 'retirer']);
verifie('ligne de commande : crochet retirer', r.code === 0 && JSON.stringify(JSON.parse(fs.readFileSync(path.join(claudeCli, 'settings.json'), 'utf8'))) === '{}', r.out + r.err);
r = await nissya(['crochet']);
verifie('ligne de commande : crochet seul affiche l\'usage, code 1', r.code === 1 && /usage : crochet/.test(r.out), r.out);
r = await nissya(['lancer', '--', 'node', '-e', '"console.log(1)"']);
verifie('lancer sans --crochet : toujours noté « lancer »', r.code === 0 && lireJournalCli().at(-1)?.cmd === 'lancer', r.out + r.err);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
