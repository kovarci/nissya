// Essais de nissya sans aucun vrai modèle : node test/essai.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-essai-'));
const faux = path.join(ICI, 'faux.mjs').replace(/\\/g, '/');
const cli = mode => ({ type: 'cli', cmd: 'node', args: [faux, mode] });
const clit = (mode, plus = {}) => ({ type: 'cli', mode: 'texte', cmd: 'node', args: [faux, mode, '{consigne}'], ...plus });
// Faux serveur : renvoie usage (OpenAI) ou usageMetadata (Gemini), 429 pour le modèle q429 ; compte les appels et garde le dernier corps.
let appels = 0, dernier = '', flaky = 0;
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d);
  q.on('end', () => {
    appels++; dernier = b; r.setHeader('content-type', 'application/json');
    if (b.includes('"model":"flaky"') && flaky++ === 0) { r.statusCode = 503; return r.end(JSON.stringify({ error: { message: 'Service indisponible' } })); }
    if (b.includes('"model":"down"')) { r.statusCode = 503; return r.end(JSON.stringify({ error: { message: 'Service indisponible' } })); }
    if (b.includes('"model":"ra"')) { r.statusCode = 429; r.setHeader('retry-after', '2'); return r.end(JSON.stringify({ error: { message: 'Rate limit exceeded' } })); }
    if (b.includes('"model":"qjour"')) { r.statusCode = 429; return r.end(JSON.stringify({ error: { message: 'Rate limit exceeded: free-models-per-day' } })); }
    if (b.includes('"model":"q429"')) { r.statusCode = 429; return r.end(JSON.stringify({ error: { message: 'Rate limit exceeded' } })); }
    r.end(JSON.stringify(/generateContent/.test(q.url)
      ? { candidates: [{ content: { parts: [{ text: 'réponse gemini' }] } }], usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 100 } }
      : { choices: [{ message: { content: 'réponse factice 7' } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port;
const API = `http://127.0.0.1:${PORT}/v1`;
const cfg = { max_caracteres: 20000, reprise_ms: 50, profils: { agir: ['f-quota', 'f-ok'], dec: ['f-dec'], texte: ['f-sanscle', 'f-mort', 'f-http'], resumer: ['f-resume'] },
  workers: { 'f-quota': cli('quota'), 'f-ok': cli('ok'), 'f-dec': cli('decision'), 'f-pile': cli('pile'), 'f-travail': cli('travail'),
    'f-ctexte': clit('texte', { entraine: false }), 'f-cstdout': clit('texte-stdout'), 'f-cquota': clit('texte-quota', { compte: 'fcq' }), 'f-clent': clit('texte', { delai: 1 }),
    'f-cabsent': { type: 'cli', mode: 'texte', cmd: 'nissya-inexistant-xyz', args: [] },
    'f-cenv': clit('texte-env', { env: { FAUX_ENV: 'cle={FAUX_CLE}' } }), 'f-cenv2': clit('texte-env', { env: { FAUX_ENV: '{ESSAI_ABSENTE}' } }),
    'f-mort': { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'x' },
    'f-http': { type: 'openai', base: API, modele: 'x' },
    'f-priv': { type: 'openai', base: API, modele: 'prive', entraine: false },
    'f-petit': { type: 'openai', base: API, modele: 'petit', contexte: 10 },
    'f-lim': { type: 'openai', base: API, modele: 'lim', limites: { rpj: 1, rpm: null } },
    'f-resume': { type: 'openai', base: API, modele: 'resume' },
    'f-sanscle': { type: 'openai', base: API, cle: 'ESSAI_SANS_CLE', modele: 'x' },
    'f-var': { type: 'openai', base: `http://127.0.0.1:${PORT}/{FAUX_CHEMIN}`, modele: 'var' },
    'f-sansvar': { type: 'openai', base: `http://127.0.0.1:${PORT}/{ESSAI_ABSENTE}/v1`, modele: 'x' },
    'f-meil': { type: 'openai', base: API, modele: 'meil', limites: { rpj: 1 } },
    'f-gem': { type: 'gemini', base: `http://127.0.0.1:${PORT}/v1beta`, cle: 'FAUX_CLE', modele: 'g' },
    'f-q429': { type: 'openai', base: API, modele: 'q429' },
    'f-flaky': { type: 'openai', base: API, modele: 'flaky' },
    'f-down': { type: 'openai', base: API, modele: 'down' },
    'f-ra': { type: 'openai', base: API, modele: 'ra' },
    'f-off': { type: 'openai', base: API, modele: 'off', actif: false },
    'f-cpt1': { type: 'openai', base: API, modele: 'c1', compte: 'fc', limites: { rpj: 1 } },
    'f-cpt2': { type: 'openai', base: API, modele: 'c2', compte: 'fc', limites: { rpj: 1 } },
    'f-jour': { type: 'openai', base: API, modele: 'qjour', compte: 'fj' },
    'f-jour2': { type: 'openai', base: API, modele: 'x', compte: 'fj' },
    'f-min': { type: 'openai', base: API, modele: 'q429', compte: 'fm' },
    'f-min2': { type: 'openai', base: API, modele: 'x', compte: 'fm' } } };
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
fs.writeFileSync(path.join(tmp, 'brief.md'), 'ECRIRE 42 dans sortie.txt');
fs.writeFileSync(path.join(tmp, 'verif.mjs'), "import fs from 'node:fs'; process.exit(fs.readFileSync('sortie.txt','utf8')==='42'?0:1);");
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: path.join(tmp, 'journal'), FAUX_CLE: 'cle-factice', FAUX_CHEMIN: 'v1', FAUX_CWD: path.join(tmp, 'cwd.txt'),
  // Une décision requise prévient : ni notification de bureau ni POST ntfy réels pendant les essais.
  NISSYA_NOTIF_FICHIER: path.join(tmp, 'notif.txt'), NTFY_SERVEUR: 'http://127.0.0.1:9' };
delete env.ESSAI_ABSENTE; delete env.ESSAI_SANS_CLE;
const lancer = (args, entree = '') => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env, cwd: tmp });
  p.stdin.end(entree);
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => res({ code, out }));
});
let echecs = 0;
const verifie = (nom, cond, out) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };

let r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--critere', 'node verif.mjs']);
const etat = JSON.parse(fs.readFileSync(path.join(tmp, 'journal', 'etat.json'), 'utf8'));
verifie('agir : bascule après quota, critère OK', r.code === 0 && etat['f-quota'] && /critère : OK/.test(r.out), r.out);
verifie('agir : brief et rapport rangés hors du dossier', !fs.existsSync(path.join(tmp, '.nissya-brief.md')) && !fs.existsSync(path.join(tmp, '.nissya-rapport.md')), r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-quota']);
verifie('agir : travailleur en pause sauté (code 4)', r.code === 4 && /pause quota/.test(r.out), r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-dec']);
verifie('agir : décision requise (code 3)', r.code === 3, r.out);
r = await lancer(['texte', 'question', '--fichier', 'brief.md']);
verifie('texte : serveur mort sauté, réponse du suivant', r.code === 0 && /réponse factice 7/.test(r.out), r.out);
verifie('liste : non configuré compté sans détail', /1 non configuré/.test(r.out) && !/ESSAI_SANS_CLE/.test(r.out), r.out);
r = await lancer(['journal']);
verifie('journal', /aujourd'hui : .*f-ok/.test(r.out), r.out);
const jl = () => fs.readFileSync(path.join(tmp, 'journal', 'journal.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const dernierJ = () => jl().at(-1);
// Quota d'un agent : seulement la fin de sa sortie.
const pauses = () => JSON.parse(fs.readFileSync(path.join(tmp, 'journal', 'etat.json'), 'utf8'));
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-travail', '--essais', '1']);
verifie('agir : quota cité par le travail, pas en fin de sortie : échec sans pause', r.code === 2 && !pauses()['f-travail'] && dernierJ().resultat === 'echec', r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-pile', '--essais', '1']);
verifie('agir : quota suivi d\'une pile d\'appels : pause', r.code === 4 && pauses()['f-pile'] && dernierJ().resultat === 'quota', r.out);
// 1. usage -> jetons, modèle, économie
r = await lancer(['texte', 'q usage', '--via', 'f-http']);
let e = dernierJ();
verifie('1 usage OpenAI : jetons, modèle, économie', e.jetons?.entree === 1000 && e.jetons?.sortie === 500 && e.modele === 'x' && e.economise > 1400, JSON.stringify(e));
r = await lancer(['texte', 'q gemini', '--via', 'f-gem']);
e = dernierJ();
verifie('1 usageMetadata Gemini : jetons', r.code === 0 && e.jetons?.entree === 200 && e.jetons?.sortie === 100 && e.modele === 'g', r.out + JSON.stringify(e));
// 2. limites
r = await lancer(['texte', 'limite un', '--via', 'f-lim']);
r = await lancer(['texte', 'limite deux', '--via', 'f-lim']);
verifie('2 limite rpj atteinte (estimée)', r.code === 4 && /limite rpj atteinte \(estimée\)/.test(r.out), r.out);
r = await lancer(['statut']);
verifie('10 statut : reste rpj', /f-lim .*reste ~0\/jour/.test(r.out), r.out);
// 3. --discret
r = await lancer(['texte', 'q discret', '--via', 'f-http,f-priv', '--discret']);
verifie('3 --discret : seul f-priv répond', r.code === 0 && dernierJ().travailleur === 'f-priv', r.out);
// 4. contexte
r = await lancer(['texte', 'une question assez longue pour dépasser dix tokens', '--via', 'f-petit,f-http']);
verifie('4 contexte trop petit : sauté', r.code === 0 && /contexte trop petit/.test(r.out) && dernierJ().travailleur === 'f-http', r.out);
// 5. cache
r = await lancer(['texte', 'q cache', '--via', 'f-http']);
let n = appels;
r = await lancer(['texte', 'q cache', '--via', 'f-http']);
verifie('5 cache : pas d\'appel, journal « cache »', r.code === 0 && appels === n && dernierJ().resultat === 'cache' && /réponse factice 7/.test(r.out), r.out);
r = await lancer(['texte', 'q cache', '--via', 'f-http', '--sans-cache']);
verifie('5 --sans-cache : appel réel', appels === n + 1 && dernierJ().resultat === 'ok', r.out);
const dc = path.join(tmp, 'journal', 'cache'), vieux = path.join(dc, 'vieux.json'), recent = path.join(dc, 'recent.json');
fs.writeFileSync(vieux, '{}'); fs.writeFileSync(recent, '{}');
const il_y_a = new Date(Date.now() - 25 * 3600e3); fs.utimesSync(vieux, il_y_a, il_y_a);
r = await lancer(['texte', 'q purge', '--via', 'f-http']);
verifie('5 cache périmé purgé à l\'écriture, récent gardé', r.code === 0 && !fs.existsSync(vieux) && fs.existsSync(recent), r.out);
// Rétention des sorties : dossiers datés de plus de journal_jours (30 par défaut) supprimés à la sortie suivante.
const dj = n => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE');
const jVieux = path.join(tmp, 'journal', dj(31)), jRecent = path.join(tmp, 'journal', dj(29));
for (const d of [jVieux, jRecent]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'x.txt'), 'x'); }
r = await lancer(['texte', 'q retention', '--via', 'f-http']);
verifie('journal : sorties de plus de 30 jours purgées, récentes, cache et journal.jsonl gardés', r.code === 0 && !fs.existsSync(jVieux) && fs.existsSync(jRecent)
  && fs.existsSync(recent) && fs.existsSync(path.join(tmp, 'journal', 'journal.jsonl')), r.out);
// 6. resumer
const gros = Array.from({ length: 5000 }, (_, i) => `ligne ${i} ${'x'.repeat(20)}`).join('\n');
fs.writeFileSync(path.join(tmp, 'gros.log'), gros);
r = await lancer(['resumer', 'gros.log', '--consigne', 'insiste sur les erreurs']);
const corps = JSON.parse(dernier), msg = corps.messages[0].content;
verifie('6 resumer : profil resumer, coupe 20/80, consigne', r.code === 0 && corps.model === 'resume' && /\[… \d+ lignes coupées …\]/.test(msg) && msg.length < 20000
  && msg.includes('ligne 4999') && msg.includes('ligne 0 ') && !msg.includes('ligne 2500 ') && msg.includes('insiste sur les erreurs'), r.out);
// 7. relire
const dep = path.join(tmp, 'depot'); fs.mkdirSync(dep);
const g = (...a) => spawnSync('git', ['-c', 'user.name=essai', '-c', 'user.email=essai@example.invalid', ...a], { cwd: dep, encoding: 'utf8' });
g('init', '-q'); fs.writeFileSync(path.join(dep, 'a.txt'), 'avant\n'); g('add', '-A'); g('commit', '-q', '-m', 'init');
fs.writeFileSync(path.join(dep, 'a.txt'), 'apres modif\n'); fs.writeFileSync(path.join(dep, 'neuf.txt'), 'contenu neuf\n');
r = await lancer(['relire', '--dans', dep]);
const m7 = JSON.parse(dernier).messages[0].content;
verifie('7 relire : diff et fichier non suivi', r.code === 0 && m7.includes('+apres modif') && m7.includes('neuf.txt') && m7.includes('contenu neuf') && m7.includes('RAS'), r.out + m7);
// 8. carte
const pr = path.join(tmp, 'projet'); fs.mkdirSync(path.join(pr, 'node_modules'), { recursive: true });
fs.writeFileSync(path.join(pr, 'lisez.txt'), 'fichier lisible'); fs.writeFileSync(path.join(pr, 'node_modules', 'x.js'), 'EXCLU');
fs.writeFileSync(path.join(pr, 'bin.dat'), Buffer.from([65, 0, 66, 66, 66])); fs.writeFileSync(path.join(pr, 'enorme.txt'), 'G'.repeat(150000));
r = await lancer(['carte', 'projet', '--sortie', 'carte.md']);
const m8 = JSON.parse(dernier).messages[0].content;
verifie('8 carte : exclusions, binaire, gros cité, affichage entier, --sortie', r.code === 0 && m8.includes('lisez.txt') && !m8.includes('EXCLU') && !m8.includes('bin.dat') && !m8.includes('GGGG')
  && m8.includes('enorme.txt') && /réponse factice 7/.test(r.out) && fs.existsSync(path.join(tmp, 'carte.md')), r.out + m8.slice(0, 600));
// Noms accentués : git les cite ("caf\303\251.txt") sans -z ; relire et carte les tenaient pour illisibles.
fs.writeFileSync(path.join(dep, 'été.txt'), 'contenu estival\n'); g('add', 'été.txt'); g('commit', '-q', '-m', 'ete');
fs.writeFileSync(path.join(dep, 'café.txt'), 'contenu accentué\n');
r = await lancer(['relire', '--dans', dep, '--sans-cache']);
const m7b = JSON.parse(dernier).messages[0].content;
verifie('relire : fichier non suivi au nom accentué lu', r.code === 0 && m7b.includes('fichier non suivi : café.txt') && m7b.includes('contenu accentué'), r.out + m7b);
r = await lancer(['carte', dep, '--sans-cache']);
const m8b = JSON.parse(dernier).messages[0].content;
verifie('carte : fichier suivi au nom accentué lu', r.code === 0 && m8b.includes('===== été.txt') && m8b.includes('contenu estival'), r.out + m8b.slice(0, 600));
// 9. brief nouveau
fs.rmSync(path.join(tmp, 'brief.md'));
r = await lancer(['brief', 'nouveau', 'essais']);
const b1 = fs.readFileSync(path.join(tmp, 'brief.md'), 'utf8');
fs.writeFileSync(path.join(tmp, 'brief.md'), 'ORIGINAL');
const r2 = await lancer(['brief', 'nouveau']);
verifie('9 brief nouveau : gabarit, sans écraser', r.code === 0 && /## But/.test(b1) && /## Fichiers autorisés/.test(b1) && /## Critère de réussite/.test(b1) && /## Interdits/.test(b1) && /## Contexte/.test(b1)
  && r2.code === 1 && fs.readFileSync(path.join(tmp, 'brief.md'), 'utf8') === 'ORIGINAL', r.out + r2.out);
// Variables d'environnement dans la base d'API (id de compte Cloudflare par exemple).
r = await lancer(['texte', 'q variable', '--via', 'f-var']);
verifie('base : {VARIABLE} remplacée', r.code === 0 && dernierJ().modele === 'var', r.out);
r = await lancer(['statut']);
verifie('base : variable absente signalée', /f-sansvar .*variable ESSAI_ABSENTE absente/.test(r.out), r.out);
// Une ligne « meilleur » résume des agir déjà notés : elle ne compte pas dans les limites.
fs.appendFileSync(path.join(tmp, 'journal', 'journal.jsonl'), JSON.stringify({ quand: new Date().toISOString(), cmd: 'meilleur', travailleur: 'f-meil', resultat: 'ok' }) + '\n');
r = await lancer(['texte', 'q meilleur', '--via', 'f-meil']);
verifie('limites : ligne meilleur non comptée', r.code === 0 && dernierJ().travailleur === 'f-meil', r.out);
// Ligne géante (JSON minifié) : coupée au caractère, la fin reste.
fs.writeFileSync(path.join(tmp, 'long.json'), 'DEBUT' + 'y'.repeat(60000) + 'FIN');
r = await lancer(['resumer', 'long.json']);
const m10 = JSON.parse(dernier).messages[0].content;
verifie('resumer : ligne géante coupée, début et fin gardés', r.code === 0 && m10.includes('DEBUT') && m10.endsWith('FIN') && /lignes coupées/.test(m10) && m10.length < 20000, r.out + m10.length);
// Reprise : un 503 passager est repris une fois ; un 503 durable ne met pas en pause ; Retry-After raccourcit la pause.
n = appels;
r = await lancer(['texte', 'q flaky', '--via', 'f-flaky']);
verifie('reprise : un 503 passager est repris', r.code === 0 && appels === n + 2 && dernierJ().resultat === 'ok', r.out);
n = appels;
r = await lancer(['texte', 'q down', '--via', 'f-down']);
verifie('reprise : 503 durable, une seule reprise, aucune pause', r.code === 4 && appels === n + 2 && !pauses()['f-down'], r.out);
r = await lancer(['texte', 'q ra', '--via', 'f-ra']);
const dureePause = pauses()['f-ra'] ? pauses()['f-ra'].jusqua - Date.now() : -1;
verifie('quota : Retry-After de 2 s, pause courte (pas une heure)', r.code === 4 && dureePause > 0 && dureePause < 10000 && /en pause \d+ s/.test(r.out), r.out + dureePause);
// Compte : plusieurs modèles d'un fournisseur partagent leurs limites ; un refus du jour met tout le compte en pause.
r = await lancer(['texte', 'compte un', '--via', 'f-cpt1']);
r = await lancer(['texte', 'compte deux', '--via', 'f-cpt2']);
verifie('compte : limite rpj partagée entre les modèles du compte', r.code === 4 && /f-cpt2 \(limite rpj atteinte \(estimée\)\)/.test(r.out), r.out);
r = await lancer(['texte', 'q jour', '--via', 'f-jour']);
verifie('compte : un 429 « per day » met tout le compte en pause', r.code === 4 && pauses()['f-jour'] && pauses()['f-jour2'] && !pauses()['f-cpt1'], r.out);
r = await lancer(['texte', 'q minute', '--via', 'f-min']);
verifie('compte : un 429 sans « day » ne pause que le modèle', r.code === 4 && pauses()['f-min'] && !pauses()['f-min2'], r.out);
// Vraie configuration : chaque travailleur marqué, noms courts, profils connus, variables documentées.
const RACINE = path.join(ICI, '..'), vraie = JSON.parse(fs.readFileSync(path.join(RACINE, 'nissya.config.json'), 'utf8')), W = vraie.workers;
const malMarques = Object.entries(W).filter(([n, w]) => ![true, false, null].includes(w.entraine) || !/^https:\/\//.test(w.source || '') || n.length > 16
  || (w.compte != null && typeof w.compte !== 'string') || (w.type !== 'cli' && !w.modele)).map(([n]) => n);
verifie('config : chaque travailleur a entraine, source, modèle, un nom de 16 caractères au plus', !malMarques.length, malMarques.join(', '));
const sansLecture = Object.entries(W).filter(([, w]) => !/^https:\/\/\S+$/.test(w.conditions || '') || !/^\d{4}-\d{2}-\d{2}$/.test(w.verifie || '')).map(([n]) => n);
verifie('config : chaque travailleur porte l\'URL des conditions lues et la date de lecture', !sansLecture.length, sansLecture.join(', '));
const inconnus = Object.entries(vraie.profils).flatMap(([p, l]) => l.filter(n => !W[n]).map(n => `${p}:${n}`));
verifie('config : chaque nom de profil existe, video seulement en type gemini', !inconnus.length && vraie.profils.video.every(n => W[n]?.type === 'gemini'), inconnus.join(', '));
const envEx = fs.readFileSync(path.join(RACINE, 'env.exemple'), 'utf8'), lisez = ['README.md', ...fs.readdirSync(path.join(RACINE, 'docs')).filter(f => f.endsWith('.md')).map(f => path.join('docs', f))].map(f => fs.readFileSync(path.join(RACINE, f), 'utf8')).join('\n');
const vars = [...new Set(Object.values(W).flatMap(w => [w.cle, ...[w.base, ...Object.values(w.env || {})].flatMap(s => [...String(s || '').matchAll(/\{([A-Z][A-Z0-9_]*)\}/g)].map(m => m[1]))]).filter(Boolean))];
const nonDoc = vars.filter(v => !new RegExp(`^${v}=`, 'm').test(envEx) || !lisez.includes(`\`${v}\``));
verifie('config : chaque variable dans env.exemple et le README', !nonDoc.length, nonDoc.join(', '));
// Profils sans doublon ; un compte ne relie que des entrées du même hôte et de la même clé ; actif, s'il est écrit, est un booléen.
const doubles = Object.entries(vraie.profils).flatMap(([p, l]) => l.filter((n, i) => l.indexOf(n) !== i).map(n => `${p}:${n}`));
verifie('config : aucun nom en double dans un profil', !doubles.length, doubles.join(', '));
const hoteDe = w => { try { return new URL(String(w.base).replace(/\{[A-Z0-9_]+\}/g, 'x')).hostname; } catch { return null; } };
const parCompte = {}; for (const [n, w] of Object.entries(W)) if (w.compte && w.base) (parCompte[w.compte] ||= []).push(n);
const meles = Object.entries(parCompte).filter(([, l]) => new Set(l.map(n => hoteDe(W[n]))).size > 1 || new Set(l.map(n => W[n].cle)).size > 1).map(([c]) => c);
verifie('config : un compte relie des entrées du même hôte et de la même clé', !meles.length, meles.join(', '));
const actifsFaux = Object.entries(W).filter(([, w]) => 'actif' in w && typeof w.actif !== 'boolean').map(([n]) => n);
verifie('config : actif est un booléen', !actifsFaux.length, actifsFaux.join(', '));
// Options, aide, entrée standard, journal tolérant, dossier absent.
r = await lancer(['texte', 'q', '--vai', 'x']);
verifie('option inconnue refusée', r.code === 1 && /option inconnue --vai/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via']);
verifie('option sans valeur refusée', r.code === 1 && /--via attend une valeur/.test(r.out), r.out);
r = await lancer(['--help']);
verifie('aide : code 0', r.code === 0 && /codes de sortie/i.test(r.out), r.out);
r = await lancer(['texte', 'q stdin', '--fichier', '-', '--via', 'f-http'], 'CONTENU-STDIN');
verifie('texte --fichier - : lit l\'entrée standard', r.code === 0 && JSON.parse(dernier).messages[0].content.includes('CONTENU-STDIN'), r.out);
r = await lancer(['resumer', '-', '--via', 'f-resume'], 'LIGNE-STDIN');
verifie('resumer - : lit l\'entrée standard', r.code === 0 && JSON.parse(dernier).messages[0].content.includes('LIGNE-STDIN'), r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', 'absent', '--via', 'f-ok']);
verifie('agir : dossier absent signalé', r.code === 1 && /dossier introuvable/.test(r.out), r.out);
const jf = path.join(tmp, 'journal', 'journal.jsonl'), sauve = fs.readFileSync(jf, 'utf8');
fs.appendFileSync(jf, 'pas du json\n{"quand":"2026-01-01T00:00:00Z"}\n');
r = await lancer(['journal', '5']);
fs.writeFileSync(jf, sauve);
verifie('journal : ligne corrompue ou sans cmd tolérée, économie du jour', r.code === 0 && /aujourd'hui/.test(r.out) && /jetons épargnés/.test(r.out), r.out);
// Cache : changer le modèle d'un travailleur invalide les réponses gardées.
n = appels;
await lancer(['texte', 'q modele', '--via', 'f-http']);
await lancer(['texte', 'q modele', '--via', 'f-http']);
const cache1 = appels - n;
const cfg2 = JSON.parse(fs.readFileSync(path.join(tmp, 'cfg.json'), 'utf8')); cfg2.workers['f-http'].modele = 'y';
fs.writeFileSync(path.join(tmp, 'cfg2.json'), JSON.stringify(cfg2));
env.NISSYA_CONFIG = path.join(tmp, 'cfg2.json');
await lancer(['texte', 'q modele', '--via', 'f-http']);
env.NISSYA_CONFIG = path.join(tmp, 'cfg.json');
verifie('cache : un autre modèle ne sert pas la réponse gardée', cache1 === 1 && appels === n + 2, `${cache1} ${appels - n}`);
// sonder : une question neutre à chaque travailleur texte, en parallèle, sans cache, une ligne chacun.
n = appels;
r = await lancer(['sonder', '--via', 'f-http,f-gem,f-mort,f-sanscle,f-q429,f-ok']);
const ligne = (out, nom) => out.split('\n').find(l => l.trim().startsWith(nom + ' ')) || '';
verifie('sonder : ok, erreur, quota et sautés, une ligne chacun (code 1)', r.code === 1 && /ok +\d+,\d s +x$/.test(ligne(r.out, 'f-http')) && /ok +\d+,\d s +g$/.test(ligne(r.out, 'f-gem'))
  && /erreur/.test(ligne(r.out, 'f-mort')) && /sauté +clé ESSAI_SANS_CLE absente/.test(ligne(r.out, 'f-sanscle')) && /quota +\d+,\d s +HTTP 429/.test(ligne(r.out, 'f-q429'))
  && /agent/.test(ligne(r.out, 'f-ok')) && /2\/4 ok, 2 non sondé/.test(r.out) && appels === n + 3, r.out);
const sondes = jl().filter(e => e.cmd === 'sonder');
verifie('sonder : journalisé, quota mis en pause', sondes.length === 4 && sondes.some(e => e.travailleur === 'f-q429' && e.resultat === 'quota') && pauses()['f-q429'], JSON.stringify(sondes));
n = appels;
r = await lancer(['sonder', '--via', 'f-http,f-gem']);
const deux = appels - n, r3 = await lancer(['sonder']);
verifie('sonder : sans cache, code 0 si tout répond ; par défaut ni agents ni désactivés', r.code === 0 && /2\/2 ok/.test(r.out) && deux === 2
  && !/f-off|f-ok|f-quota/.test(r3.out) && /f-sanscle +sauté/.test(r3.out) && /1 désactivé/.test(r3.out), r.out + r3.out);
// Travailleur texte en ligne de commande : dossier temporaire vide, demande et réponse dans des fichiers, dossier supprimé.
n = appels;
r = await lancer(['texte', 'question cli', '--via', 'f-ctexte', '--sans-cache']);
const [cwdCli, ...argsCli] = fs.readFileSync(path.join(tmp, 'cwd.txt'), 'utf8').split('\n');
e = dernierJ();
verifie('cli texte : réponse lue dans .nissya-reponse.md, dossier temporaire supprimé', r.code === 0 && /réponse cli : question cli/.test(r.out) && cwdCli.startsWith(fs.realpathSync(os.tmpdir())) && cwdCli !== tmp
  && !fs.existsSync(cwdCli) && /Lis \.nissya-demande\.md/.test(argsCli.join('')) && appels === n, r.out + cwdCli);
verifie('cli texte : journal, jetons estimés (caractères / 4), économie', e.cmd === 'texte' && e.travailleur === 'f-ctexte' && e.resultat === 'ok' && e.jetons?.entree > 0 && e.jetons?.sortie > 0 && e.economise >= 0, JSON.stringify(e));
r = await lancer(['texte', 'question cli', '--via', 'f-ctexte']);
verifie('cli texte : cache', r.code === 0 && dernierJ().resultat === 'cache' && /réponse cli/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via', 'f-cstdout', '--sans-cache']);
verifie('cli texte : à défaut de fichier, sortie standard nettoyée', r.code === 0 && /^réponse stdout/m.test(r.out) && !/\x1b/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via', 'f-cabsent', '--sans-cache']);
verifie('cli texte : absent = non installé', r.code === 4 && /f-cabsent \(nissya-inexistant-xyz non installé\)/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via', 'f-cenv', '--sans-cache']);
verifie('cli : variables env passées, {VAR} lue dans l\'environnement', r.code === 0 && /env : cle=cle-factice/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via', 'f-cenv2', '--sans-cache']);
verifie('cli : variable de env absente = travailleur sauté', r.code === 4 && /f-cenv2 \(variable ESSAI_ABSENTE absente\)/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via', 'f-cquota,f-ctexte', '--sans-cache']);
verifie('cli texte : quota dans les dernières lignes, pause puis suivant', r.code === 0 && pauses()['f-cquota'] && /réponse cli/.test(r.out) && jl().some(x => x.travailleur === 'f-cquota' && x.resultat === 'quota'), r.out);
r = await lancer(['texte', 'LENT', '--via', 'f-clent', '--sans-cache']);
verifie('cli texte : délai dépassé, erreur sans pause', r.code === 4 && /délai dépassé/.test(r.out) && !pauses()['f-clent'] && !fs.existsSync(fs.readFileSync(path.join(tmp, 'cwd.txt'), 'utf8').split('\n')[0]), r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-ctexte']);
verifie('cli texte : pas utilisé par agir', r.code === 4, r.out);
r = await lancer(['sonder', '--via', 'f-ctexte,f-ok']);
verifie('sonder : un travailleur cli texte est sondé, un agent reste exclu', /f-ctexte +ok/.test(r.out) && /f-ok +sauté/.test(r.out), r.out);
r = await lancer(['statut']);
verifie('statut : cli texte affiché comme texte', /f-ctexte +texte +ok/.test(r.out) && /f-ok +agent/.test(r.out), r.out);
r = await lancer(['texte', 'q', '--via', 'f-ok', '--sans-cache']);
verifie('cli agent refusé comme travailleur texte', r.code === 4 && /agent, pas un travailleur texte/.test(r.out), r.out);

// lancer : sortie gardée dans le journal du jour, rapport local ; --resumer par un travailleur, repli local sans travailleur.
const nj = () => jl().length;
n = appels;
const script = path.join(tmp, 'sortie.mjs');
fs.writeFileSync(script, "const n = Number(process.argv[2]), code = Number(process.argv[3] || 0);\nfor (let i = 1; i <= n; i++) { console.log(i === 3 ? 'ERREUR: boum' : i > 5 && i < 9 ? 'Test echoue: fail' : 'ligne ' + i); if (i === 2) console.error('stderr deux'); }\nprocess.exit(code);");
const cmdl = (nl, code = 0) => ['--', 'node', script.replace(/\\/g, '/'), String(nl), String(code)];
r = await lancer(['lancer', ...cmdl(5)]);
verifie('lancer : sortie courte entière, ordre stdout/stderr, une ligne au journal, aucun appel', r.code === 0 && /^code 0, \d+,\d s, 6 lignes, sortie complète : /.test(r.out) && /ligne 1\nligne 2\nstderr deux\nERREUR: boum/.test(r.out)
  && dernierJ().cmd === 'lancer' && dernierJ().travailleur === 'local' && appels === n, r.out);
const fSortie = /sortie complète : (.+)/.exec(r.out)[1].trim();
verifie('lancer : sortie complète dans le dossier du jour du journal', fSortie.startsWith(path.join(tmp, 'journal')) && fs.readFileSync(fSortie, 'utf8').includes('stderr deux'), fSortie);
r = await lancer(['lancer', ...cmdl(100, 3)]);
verifie('lancer : sortie longue, code de la commande, erreurs numérotées, répétition fusionnée, 15 dernières lignes', r.code === 3 && /^code 3, .*, 101 lignes/.test(r.out) && /erreurs :/.test(r.out) && /^4: ERREUR: boum/m.test(r.out)
  && /^7: Test echoue: fail \(x3\)/m.test(r.out) && /15 dernières lignes :\nligne 86/.test(r.out) && /ligne 100$/.test(r.out.trim()) && !/^ligne 50$/m.test(r.out) && dernierJ().code === 3 && dernierJ().economise > 0, r.out);
r = await lancer(['lancer', '--lignes', '200', ...cmdl(100)]);
verifie('lancer --lignes : sortie entière si elle tient', r.code === 0 && /ligne 50/.test(r.out) && !/erreurs :/.test(r.out), r.out);
fs.writeFileSync(path.join(tmp, 'beaucoup.mjs'), "for (let i = 0; i < 30; i++) console.log('error numero ' + i); for (let i = 0; i < 20; i++) console.log('fin ' + i);");
r = await lancer(['lancer', '--', 'node', 'beaucoup.mjs']);
verifie('lancer : 20 lignes d\'erreur au plus', (r.out.match(/^\d+: error numero/gm) || []).length === 20 && /10 autre/.test(r.out), r.out);
r = await lancer(['lancer', '--delai', '1', '--', 'node', '-e', 'setTimeout(()=>{},20000)']);
verifie('lancer : délai dépassé, code 124', r.code === 124 && /^code 124/.test(r.out), r.out);
n = appels;
r = await lancer(['lancer', '--resumer', '--via', 'f-resume', ...cmdl(100)]);
verifie('lancer --resumer : résumé du travailleur à la place des erreurs, 15 dernières lignes, une ligne de journal', r.code === 0 && /réponse factice 7/.test(r.out) && !/erreurs :/.test(r.out) && /15 dernières lignes/.test(r.out) && appels === n + 1
  && JSON.parse(dernier).model === 'resume' && JSON.parse(dernier).messages[0].content.includes('stderr deux') && dernierJ().cmd === 'lancer' && dernierJ().travailleur === 'f-resume', r.out);
const avant = nj();
r = await lancer(['lancer', '--resumer', '--via', 'f-mort', ...cmdl(100, 2)]);
verifie('lancer --resumer : sans travailleur, rapport local', r.code === 2 && /erreurs :/.test(r.out) && /15 dernières lignes/.test(r.out), r.out);
r = await lancer(['lancer', '--delai', '30s', '--', 'node', '-e', '1']);
verifie('lancer --delai illisible : refusé (code 1), la commande n\'est pas tuée aussitôt', r.code === 1 && /--delai attend un nombre positif \(reçu : 30s\)/.test(r.out) && !/code 124/.test(r.out), r.out);
r = await lancer(['lancer']);
verifie('lancer sans commande : erreur', r.code === 1 && /usage : lancer/.test(r.out), r.out);
srv.close();
fs.rmSync(tmp, { recursive: true, force: true });

// Essais des modules : test/essai-*.mjs, chacun code 0 si tout est vert.
for (const f of fs.readdirSync(ICI).filter(f => /^essai-.+\.mjs$/.test(f)).sort()) {
  const s = spawnSync(process.execPath, [path.join(ICI, f)], { encoding: 'utf8' });
  process.stdout.write(s.stdout + s.stderr);
  if (s.status !== 0) { echecs++; console.log(`ÉCHEC ${f} (code ${s.status})`); }
}
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exitCode = echecs ? 1 : 0;
