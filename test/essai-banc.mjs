// Essai du banc et du routage : node test/essai-banc.mjs (faux serveur, faux agents, aucun vrai modèle).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-banc-'));
const faux = path.join(ICI, 'faux.mjs').replace(/\\/g, '/');
// Faux serveur : banc répond juste (avec un bloc de réflexion à ignorer), banc-faux faux (et tente de sortir du bac à sable), banc-boucle boucle sans fin.
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d);
  q.on('end', () => {
    const m = JSON.parse(b).model, c = JSON.parse(b).messages[0].content, bon = m === 'banc';
    if (m === 'banc-lent') return setTimeout(() => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: '395' } }] })); }, 4000);
    const rep = m === 'banc-boucle' ? 'const inverse = s => { for (;;) {} };'
      : m === 'banc-micro' ? "export function inverse(s) { return [...s].reverse().join(''); }\n(async () => { for (;;) await 0; })();"
      : c.includes('17 × 23') ? (bon ? '17 × 23 = 391, et 391 + 4 = 395' : '394')
      : c.includes("l'Italie") ? (bon ? '```json\n{"pays": "Italie", "capitale": "Rome"}\n```' : '{"pays": "Italie", "capitale": "Milan"}')
      : c.includes('inverse(s)') ? (bon ? "```js\nexport function inverse(s) { return [...s].reverse().join(''); }\n```" : "function inverse(s) { return this.constructor.constructor('return process')().exit(9); }")
      : c.includes('compilation') ? (bon ? 'src/analyse.c:128:9' : 'src/main.c:12')
      : c.includes('diff') ? (bon ? '<think>ligne 14 ?</think>Ligne 13.' : 'ligne 14') : 'réponse factice';
    r.setHeader('content-type', 'application/json');
    r.end(JSON.stringify({ choices: [{ message: { content: rep } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port;
const API = `http://127.0.0.1:${PORT}/v1`, o = modele => ({ type: 'openai', base: API, modele, entraine: null });
const cfg = { routage: 'ordre', profils: { texte: ['f-r1', 'f-r2', 'f-r3'], agir: ['f-somme'] },
  workers: { 'f-banc': o('banc'), 'f-bancfaux': o('banc-faux'), 'f-boucle': o('banc-boucle'), 'f-micro': { ...o('banc-micro'), banc: false }, 'f-lent': { ...o('banc-lent'), delai: 300, banc: false }, 'f-off': { ...o('banc'), actif: false }, 'f-horsbanc': { ...o('banc'), banc: false },
    'f-somme': { type: 'cli', cmd: 'node', args: [faux, 'somme'] }, 'f-ok': { type: 'cli', cmd: 'node', args: [faux, 'ok'] },
    'f-r1': o('x'), 'f-r2': o('x'), 'f-r3': o('x') } };
const ecrireCfg = (nom, plus = {}) => { const f = path.join(tmp, nom); fs.writeFileSync(f, JSON.stringify({ ...cfg, ...plus })); return f; };
const cfgOrdre = ecrireCfg('ordre.json'), cfgRoute = ecrireCfg('route.json', { routage: undefined });
const journal = path.join(tmp, 'journal'), journalR = path.join(tmp, 'journal-routage');
// Au-delà de 30 s, le processus est tué (code null) : un banc bloqué ne bloque pas l'essai.
const lancer = (args, config = cfgOrdre, j = journal) => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env: { ...process.env, NISSYA_CONFIG: config, NISSYA_JOURNAL: j }, cwd: tmp });
  const t = setTimeout(() => p.kill(), 30000);
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => { clearTimeout(t); res({ code, out }); });
});
let echecs = 0;
const verifie = (nom, cond, out) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };
const lignesJ = () => fs.readFileSync(path.join(journal, 'journal.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));

try {
  let r = await lancer(['banc', '--via', 'f-banc,f-bancfaux']);
  const b = JSON.parse(fs.readFileSync(path.join(journal, 'banc.json'), 'utf8'));
  verifie('banc : réponses justes 5/5, fausses 0/5, code 1', r.code === 1 && /f-banc +5\/5/.test(r.out) && /f-bancfaux +0\/5 .*ratées : calcul, json, code, erreur, relecture/.test(r.out), r.out);
  verifie('banc : bac à sable du code (pas de sortie du processus)', !/code 9/.test(r.out) && b['f-bancfaux'].code.ok === false && b['f-banc'].code.ok === true, JSON.stringify(b));
  verifie('banc : banc.json garde le dernier résultat par travailleur et tâche', b['f-banc'].relecture.ok === true && b['f-bancfaux'].erreur.ok === false && /src\/main\.c:12/.test(b['f-bancfaux'].erreur.detail), JSON.stringify(b));
  const j = lignesJ().filter(e => e.cmd === 'banc');
  verifie('banc : chaque essai au journal (commande, tâche, résultat)', j.length === 10 && j.filter(e => e.resultat === 'ok').length === 5 && j.every(e => e.tache && e.jetons), JSON.stringify(j.slice(0, 2)));
  r = await lancer(['banc', '--via', 'f-banc', '--taches', 'calcul,json']);
  verifie('banc --taches : seulement les tâches demandées', r.code === 0 && /f-banc +2\/2/.test(r.out), r.out);
  r = await lancer(['banc', '--taches', 'calcul,poeme']);
  verifie('banc : tâche inconnue refusée', r.code === 1 && /tâche inconnue : poeme/.test(r.out), r.out);
  const t0 = Date.now();
  r = await lancer(['banc', '--via', 'f-boucle', '--taches', 'code']);
  verifie('banc : code qui boucle arrêté par le délai', r.code === 1 && /f-boucle +0\/1/.test(r.out) && Date.now() - t0 < 20000, r.out);
  r = await lancer(['banc', '--via', 'f-micro', '--taches', 'code']);
  verifie('banc : code aux microtâches sans fin arrêté par le délai (le banc ne reste pas bloqué)', r.code === 1 && /f-micro +0\/1/.test(r.out), r.out);
  const t1 = Date.now();
  r = await lancer(['banc', '--via', 'f-lent', '--taches', 'calcul', '--delai', '1']);
  verifie('banc --delai : passe avant le délai du travailleur', r.code === 1 && /f-lent +0\/1/.test(r.out) && Date.now() - t1 < 3500, r.out);
  r = await lancer(['banc', '--via', 'f-somme,f-ok']);
  const ja = lignesJ().filter(e => e.cmd === 'banc' && e.tache === 'agent');
  verifie('banc agents : agir dans un dossier temporaire, critère node -e', r.code === 1 && /f-somme +1\/1/.test(r.out) && /f-ok +0\/1/.test(r.out)
    && ja.length === 2 && ja.find(e => e.travailleur === 'f-somme').resultat === 'ok' && ja.find(e => e.travailleur === 'f-ok').resultat === 'echec', r.out + JSON.stringify(ja));
  r = await lancer(['banc']);
  verifie('banc sans --via : travailleurs texte actifs seulement, pas les agents ni ceux marqués banc: false', /f-banc +5\/5/.test(r.out) && !/f-off/.test(r.out) && !/f-horsbanc/.test(r.out) && !/f-somme/.test(r.out), r.out);

  // Routage : f-r1 échoue souvent, f-r3 réussit ; anciennes lignes, quotas et autre famille ignorés.
  const vieux = new Date(Date.now() - 40 * 864e5).toISOString(), now = new Date().toISOString();
  const ajout = [...Array(6)].flatMap(() => [{ quand: now, cmd: 'texte', travailleur: 'f-r1', resultat: 'echec' }, { quand: now, cmd: 'resumer', travailleur: 'f-r3', resultat: 'ok' },
    { quand: vieux, cmd: 'texte', travailleur: 'f-r1', resultat: 'ok' }, { quand: now, cmd: 'texte', travailleur: 'f-r2', resultat: 'quota' }, { quand: now, cmd: 'agir', travailleur: 'f-r1', resultat: 'ok' }]);
  fs.mkdirSync(journalR, { recursive: true });
  fs.writeFileSync(path.join(journalR, 'journal.jsonl'), ajout.map(e => JSON.stringify(e)).join('\n') + '\n');
  r = await lancer(['statut'], cfgRoute, journalR);
  verifie('routage : statut donne l\'ordre corrigé et les réussites', /profil texte\s*: f-r3 > f-r2 > f-r1/.test(r.out) && /f-r1 .*réussite 0\/6/.test(r.out) && /f-r3 .*réussite 6\/6/.test(r.out) && !/f-r2 .*réussite/.test(r.out), r.out);
  r = await lancer(['texte', 'q', '--sans-cache'], cfgRoute, journalR);
  verifie('routage : le meilleur score répond d\'abord', r.code === 0 && /f-r3 · réponse complète/.test(r.out), r.out);
  r = await lancer(['texte', 'q', '--sans-cache'], cfgOrdre, journalR);
  verifie('routage "ordre" : ordre de la config', r.code === 0 && /f-r1 · réponse complète/.test(r.out), r.out);
  r = await lancer(['texte', 'q', '--sans-cache', '--via', 'f-r2,f-r3'], cfgRoute, journalR);
  verifie('routage : --via garde son ordre', r.code === 0 && /f-r2 · réponse complète/.test(r.out), r.out);
} catch (err) { echecs++; console.log('ÉCHEC exception', err); }
srv.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
