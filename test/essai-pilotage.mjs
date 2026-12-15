// Essais de la pause globale, de la boîte de décisions et de l'escalade : node test/essai-pilotage.mjs (code 0 si tout est vert)
// Aucun modèle : le faux travailleur (faux.mjs) pose sa question tant que son brief ne contient pas la réponse.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demandeDecision, lireQuestion, resoudre, sessionValide } from '../lib/decisions.mjs';
import { specTerminal } from '../lib/escalade.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-pilotage-'));
const fw = p => p.replace(/\\/g, '/');
const faux = fw(path.join(ICI, 'faux.mjs'));
const journal = path.join(tmp, 'journal'), plat = path.join(tmp, 'plat'), depot = path.join(tmp, 'depot');
fs.mkdirSync(plat); fs.mkdirSync(depot); fs.mkdirSync(path.join(tmp, 't'));
fs.writeFileSync(path.join(tmp, 'brief.md'), 'ECRIRE 42 dans sortie.txt');
fs.writeFileSync(path.join(tmp, 'verif.mjs'), "import fs from 'node:fs'; process.exit(fs.readFileSync('sortie.txt','utf8')==='42'?0:1);");
const critere = `node "${fw(path.join(tmp, 'verif.mjs'))}"`, brief = path.join(tmp, 'brief.md');

const cfg = { notif_espacement_s: 0, pause_sonde_ms: 150, profils: { agir: ['w-ok', 'w-dec'], texte: ['w-texte'] }, workers: {
  'w-ok': { type: 'cli', cmd: 'node', args: [faux, 'ok'] },
  'w-dec': { type: 'cli', cmd: 'node', args: [faux, 'decision-options', 'neuf'] },
  'w-dec2': { type: 'cli', cmd: 'node', args: [faux, 'decision-options', 'neuf'] },
  'w-rep': { type: 'cli', cmd: 'node', args: [faux, 'decision-options', 'neuf'], reprise: { args: [faux, 'decision-options', 'reprise', '{session}', '{consigne}'], session: [faux, 'sessions'] } },
  'w-texte': { type: 'cli', mode: 'texte', cmd: 'node', args: [faux, 'texte', '{consigne}'] } } };
const ecrireCfg = extra => fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify({ ...cfg, ...extra }));
ecrireCfg();

const notif = path.join(tmp, 'notif.txt'), reveilSpec = path.join(tmp, 'reveil-spec.txt'), argsFaux = path.join(tmp, 'args.txt');
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: journal, NISSYA_NOTIF_FICHIER: notif, NISSYA_REVEIL_FICHIER: reveilSpec,
  NTFY_SERVEUR: 'http://127.0.0.1:9', FAUX_ARGS: argsFaux, TEMP: path.join(tmp, 't'), TMP: path.join(tmp, 't'), TMPDIR: path.join(tmp, 't') };
for (const k of ['NTFY_SUJET', 'REVEIL_COMMANDE', 'TABLEAU_JETON', 'NISSYA_TACHE', 'NISSYA_SUITE_DE', 'NISSYA_DECISION_VERS']) delete env[k];

const demarrer = (args, cwd = tmp) => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env, cwd });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  const fini = new Promise(res => p.on('close', code => res({ code, out })));
  return { p, fini, sortie: () => out };
};
const lancer = (args, cwd) => demarrer(args, cwd).fini;
const attendre = ms => new Promise(r => setTimeout(r, ms));
const lire = (f, defaut) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return defaut; } };
const boite = () => lire(path.join(journal, 'decisions.json'), { decisions: [] }).decisions;
const etat = () => lire(path.join(journal, 'etat.json'), {});
const lignes = f => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
const meme = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const tache = id => lire(path.join(journal, 'file', `${id}.json`), null);
const git = (...a) => spawnSync('git', ['-C', depot, ...a], { encoding: 'utf8' });
let echecs = 0;
const verifie = (nom, cond, out = '') => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };
const agir = (via, dans = plat, extra = []) => lancer(['act', '--brief', brief, '--in', dans, '--via', via, ...extra]);
const dernier = () => boite().at(-1);

// Faux serveur ntfy : garde les requêtes reçues.
const recus = [];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { recus.push({ methode: q.method, url: q.url, entetes: q.headers, corps: b }); r.end('ok'); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const ntfy = `http://127.0.0.1:${srv.address().port}`;

try {
  // ---------- lecture de la question dans le rapport de l'agent ----------
  const q1 = lireQuestion('Travail commencé.\n\n## Décision requise\nQuel nom de module faut-il écrire ?\n\nOptions :\n- alpha\n- beta\n\nRapport :\n- Fichiers modifiés : aucun\n- Commande lancée : lecture du brief\n');
  verifie('question : les puces du bloc Rapport qui suit ne sont pas des options', q1.question === 'Quel nom de module faut-il écrire ?' && JSON.stringify(q1.options) === '["alpha","beta"]', JSON.stringify(q1));
  const q2 = lireQuestion('## Décision requise\nQuel choix ?\n1) alpha : court\n2) beta\n');
  verifie('question : options numérotées sans étiquette', q2.question === 'Quel choix ?' && JSON.stringify(q2.options) === '["alpha : court","beta"]', JSON.stringify(q2));
  const q3 = lireQuestion('## Décision requise\nQuel nom :\n\n- alpha\n\n- beta\n\nFichiers modifiés :\n- aucun\n');
  verifie('question : liste espacée d\'une ligne vide entre options, fermée avant le bloc suivant', q3.question === 'Quel nom :' && JSON.stringify(q3.options) === '["alpha","beta"]', JSON.stringify(q3));
  const q4 = lireQuestion('## Décision requise\nFaut-il supprimer le dossier build ?\nRapport :\n- Fichiers modifiés : aucun\n- Commande lancée : ls\n');
  verifie('question : sans option, le bloc Rapport n\'est pas la question', q4.question === 'Faut-il supprimer le dossier build ?' && q4.options.length === 0, JSON.stringify(q4));
  const q5 = lireQuestion('## Décision requise\nQuel nom ?\n- une seule piste\n');
  verifie('question : une seule puce n\'est pas une liste d\'options, elle reste dans la question', q5.options.length === 0 && /une seule piste/.test(q5.question), JSON.stringify(q5));

  // Texte d'agent : ni séquence d'échappement de terminal ni marque de sens d'écriture, sauts de ligne gardés.
  const qe = lireQuestion('Work started.\n\n## Decision required\nWhich module name?\n\nOptions:\n- alpha\n- beta\n\nReport:\n- Files modified: none\n');
  verifie('question (anglais) : titre « Decision required », « Options: », bloc « Report: » exclu', qe.question === 'Which module name?' && qe.options.join('|') === 'alpha|beta' && demandeDecision('## Decision required\nx') && demandeDecision('Decision required') && !demandeDecision('no decision required here'), JSON.stringify(qe));
  const q6 = lireQuestion('## Décision requise\r\nQuel \x1b]52;c;cGlyYXRl\x07nom \x1b[2J?\u202e\r\n- al\x1b[31mpha\n- beta\x9b\n');
  verifie('question : caractères de contrôle retirés', q6.question === 'Quel ]52;c;cGlyYXRlnom [2J?' && JSON.stringify(q6.options) === '["al[31mpha","beta"]', JSON.stringify(q6));
  verifie('réponse : caractères de contrôle retirés, sauts de ligne gardés', resoudre({ options: [] }, 'oui\x1b[8m\ncache').texte === 'oui[8m\ncache');
  verifie('session reprise : jamais une option', sessionValide('sess-essai-1') && !sessionValide('--dangerously-skip') && !sessionValide('-x12') && !sessionValide(null));
  // Windows : une commande .cmd passe par cmd.exe ; le prompt arrive entier, sans %VARIABLE% développée.
  const sw = specTerminal('win32', { commande: 'agent', fichier: "C:/j/it's/reveil.md", cwd: 'C:/j' }), lw = sw.args.at(-1);
  verifie('reveiller (Windows) : ligne de commande sans %, prompt sur une ligne', sw.cmd === 'cmd.exe' && !sw.args.join(' ').includes('%') && lw.includes("'C:/j/it''s/reveil.md'") && /-replace/.test(lw), lw);
  if (process.platform === 'win32') {
    const shim = path.join(tmp, 'agent-essai.cmd'), pr = path.join(tmp, 'prompt-essai.md');
    fs.writeFileSync(shim, '@echo off\r\necho [%*]\r\n'); fs.writeFileSync(pr, 'ligne1 %NISSYA_ESSAI_SECRET% a 50%\nligne2 fin');
    const c = specTerminal('win32', { commande: `& '${shim}'`, fichier: pr, cwd: tmp }).args.at(-1);
    const o = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', c], { encoding: 'utf8', env: { ...process.env, NISSYA_ESSAI_SECRET: 'fuite' } });
    verifie('reveiller (Windows, .cmd) : prompt entier, variables non développées', /ligne1/.test(o.stdout) && /ligne2 fin/.test(o.stdout) && !/fuite/.test(o.stdout), o.stdout + o.stderr);
  }

  // ---------- pause ----------
  let r = await lancer(['pause', '--duration', '3x']);
  verifie('pause : durée illisible refusée (code 1)', r.code === 1 && /unreadable or out-of-range duration/.test(r.out) && !etat()._pause, r.out);
  r = await lancer(['pause', '--via', 'inconnu']);
  verifie('pause : travailleur inconnu refusé (code 1)', r.code === 1 && /unknown worker/.test(r.out) && !etat()._pause, r.out);
  r = await lancer(['pause', '--via', 'constructor']);
  verifie('pause : nom du prototype refusé (code 1)', r.code === 1 && /unknown worker/.test(r.out) && !etat()._pause, r.out);

  r = await lancer(['text', 'question en cache', '--via', 'w-texte']);
  verifie('texte : première réponse, appel du travailleur', r.code === 0 && /réponse cli/.test(r.out), r.out);

  const avant = Date.now();
  r = await lancer(['pause', '--duration', '2h']);
  const g = etat()._pause;
  verifie('pause --duree 2h : drapeau _pause, échéance dans 2 h, tous les travailleurs', r.code === 0 && g && Math.abs(g.jusqua - (avant + 7200000)) < 60000 && g.via == null, r.out + JSON.stringify(etat()));
  r = await lancer(['status']);
  verifie('statut : pause globale et état des travailleurs', /global pause until/.test(r.out) && /w-ok .*global pause/.test(r.out) && /resume/.test(r.out), r.out);
  r = await agir('w-ok');
  verifie('agir en pause : code 5, aucun appel', r.code === 5 && !fs.existsSync(path.join(plat, 'sortie.txt')), r.out);
  r = await agir('w-ok,w-dec');
  verifie('agir en pause, plusieurs travailleurs : code 5 (pas 4), pas de repli', r.code === 5, r.out);
  r = await lancer(['text', 'question en cache', '--via', 'w-texte']);
  verifie('texte en pause : une réponse du cache est servie', r.code === 0 && /réponse cli/.test(r.out), r.out);
  r = await lancer(['text', 'question neuve', '--via', 'w-texte']);
  verifie('texte en pause : sans cache, code 5', r.code === 5, r.out);
  r = await lancer(['decisions']);
  verifie('decisions en pause : liste et pause affichée', r.code === 0 && /global pause/.test(r.out), r.out);

  // file executer attend la reprise, puis continue.
  await lancer(['queue', 'add', 'status']);
  const exec = demarrer(['queue', 'run']);
  await attendre(1500);
  const ids = fs.readdirSync(path.join(journal, 'file')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
  verifie('file executer en pause : attend, la tâche reste en attente', exec.p.exitCode === null && ids.length === 1 && tache(ids[0]).statut === 'attente' && /waiting for resume/.test(exec.sortie()), exec.sortie());
  r = await lancer(['resume']);
  verifie('reprendre : code 0, drapeau levé', r.code === 0 && !etat()._pause && /lifted/.test(r.out), r.out);
  const fin = await Promise.race([exec.fini, attendre(20000).then(() => null)]);
  verifie('file executer : reprend après reprendre et finit la tâche', fin && fin.code === 0 && tache(ids[0]).statut === 'fini' && /resumed/.test(fin.out), fin ? fin.out : exec.sortie());
  r = await lancer(['resume']);
  verifie('reprendre sans pause : sans effet, code 0', r.code === 0 && /no pause in progress/.test(r.out), r.out);
  r = await agir('w-ok', plat, ['--check', critere]);
  verifie('agir après la reprise : critère passé, code 0', r.code === 0 && fs.readFileSync(path.join(plat, 'sortie.txt'), 'utf8') === '42', r.out);
  fs.rmSync(path.join(plat, 'sortie.txt'), { force: true });

  // Pause partielle : seuls les travailleurs visés sont sautés.
  await lancer(['pause', '--via', 'w-dec']);
  r = await agir('w-dec');
  verifie('pause partielle : le travailleur visé seul, code 5', r.code === 5 && !boite().length, r.out);
  r = await agir('w-dec,w-ok', plat, ['--check', critere]);
  verifie('pause partielle : le travailleur visé est sauté, l\'autre travaille', r.code === 0 && !boite().length, r.out);
  fs.rmSync(path.join(plat, 'sortie.txt'), { force: true });
  r = await lancer(['status']);
  verifie('statut : pause partielle visible', /pause of w-dec/.test(r.out), r.out);
  await lancer(['resume']);

  // Une pause échue n'existe plus ; une pause de quota survit à pause et reprendre.
  fs.writeFileSync(path.join(journal, 'etat.json'), JSON.stringify({ _pause: { depuis: new Date().toISOString(), jusqua: Date.now() - 1000, via: null, par: 'essai' } }));
  r = await agir('w-ok', plat, ['--check', critere]);
  verifie('pause échue : ignorée', r.code === 0, r.out);
  fs.rmSync(path.join(plat, 'sortie.txt'), { force: true });
  r = await lancer(['status']);
  verifie('statut : pause échue non affichée', !/global pause/.test(r.out), r.out);
  const quota = { jusqua: Date.now() + 3600000, raison: 'quota essai' };
  fs.writeFileSync(path.join(journal, 'etat.json'), JSON.stringify({ 'w-dec2': quota }));
  await lancer(['pause', '--duration', '1h']);
  const pendant = etat();
  await lancer(['resume']);
  verifie('pause de quota conservée par pause puis reprendre', pendant._pause && pendant['w-dec2']?.raison === 'quota essai' && etat()['w-dec2']?.raison === 'quota essai' && !etat()._pause, JSON.stringify([pendant, etat()]));
  fs.writeFileSync(path.join(journal, 'etat.json'), '{}');

  // ---------- décision : nouveau brief ----------
  r = await agir('w-dec', plat, ['--check', critere]);
  const d1 = dernier();
  verifie('agir : décision requise, code 3, une entrée dans la boîte', r.code === 3 && boite().length === 1 && d1 && /^d\w{5}$/.test(d1.id) && d1.statut === 'attente', r.out + JSON.stringify(boite()));
  verifie('décision : question, options, dossier, travailleur, commande', d1.question === 'Quel nom pour le module ?' && JSON.stringify(d1.options) === '["alpha","beta"]'
    && meme(d1.dossier, plat) && d1.travailleur === 'w-dec' && d1.cmd === 'agir' && d1.session === null && d1.opts.critere === critere, JSON.stringify(d1));
  verifie('décision : le brief d\'origine est gardé, critère non lancé', fs.readFileSync(path.join(journal, 'decisions', `${d1.id}.brief.md`), 'utf8').includes('ECRIRE 42') && !fs.existsSync(path.join(plat, 'sortie.txt')), r.out);
  verifie('décision : le compte rendu dit comment répondre', new RegExp(`answer ${d1.id}`).test(r.out), r.out);
  const n1 = lignes(notif).map(l => JSON.parse(l));
  verifie('notification de bureau : une seule, le nombre de décisions, ni question ni chemin', n1.length === 1 && n1[0].texte === '1 decision waiting'
    && !/module|alpha|beta/.test(JSON.stringify(n1)) && !JSON.stringify(n1).includes(path.basename(tmp)), JSON.stringify(n1));
  verifie('ntfy : sans sujet, aucun envoi', recus.length === 0);

  r = await lancer(['decisions']);
  verifie('decisions : la décision, sa question, ses options et la commande de réponse', r.code === 0 && r.out.includes(d1.id) && /Quel nom pour le module/.test(r.out) && /1\) alpha/.test(r.out) && /2\) beta/.test(r.out) && /1 decision\(s\) waiting for an answer/.test(r.out), r.out);

  r = await lancer(['answer']);
  const inconnue = await lancer(['answer', 'zzzzzz', '1']);
  const sansTexte = await lancer(['answer', d1.id]);
  verifie('repondre : sans identifiant, inconnu ou sans réponse refusés (code 1)', r.code === 1 && inconnue.code === 1 && /not found/.test(inconnue.out) && sansTexte.code === 1 && boite()[0].statut === 'attente', r.out + inconnue.out + sansTexte.out);

  // ntfy : un POST de texte brut sans le contenu de la décision.
  env.NTFY_SERVEUR = ntfy; env.NTFY_SUJET = 'sujet-essai';
  r = await agir('w-dec', plat, ['--check', critere]);
  const d2 = dernier();
  env.NTFY_SERVEUR = 'http://127.0.0.1:9'; delete env.NTFY_SUJET;
  verifie('ntfy : un POST vers le sujet, le nombre seulement', r.code === 3 && recus.length === 1 && recus[0].methode === 'POST' && recus[0].url === '/sujet-essai' && recus[0].corps === '2 decisions waiting'
    && !/module|alpha|beta/.test(JSON.stringify(recus)) && !JSON.stringify(recus).includes(path.basename(tmp)), JSON.stringify(recus));
  r = await lancer(['decisions', 'close', d2.id]);
  verifie('decisions clore : close sans relance', r.code === 0 && boite().find(x => x.id === d2.id).statut === 'close' && !boite().find(x => x.id === d2.id).relance, r.out);
  r = await lancer(['decisions', 'close', d2.id]);
  verifie('decisions clore : déjà close refusé', r.code === 1, r.out);

  // Pause : la réponse est enregistrée, la relance attend la reprise.
  await lancer(['pause']);
  r = await lancer(['answer', d1.id, '2']);
  const apres = boite().find(x => x.id === d1.id);
  verifie('repondre en pause : réponse gardée, relance refusée (code 5)', r.code === 5 && apres.statut === 'reponse' && apres.reponse.option === 2 && apres.reponse.texte === 'Option 2: beta' && !fs.existsSync(path.join(plat, 'sortie.txt')), r.out);
  r = await lancer(['decisions']);
  verifie('decisions : une réponse non relancée est signalée', /recorded, not rerun/.test(r.out) && /no decision waiting for an answer/.test(r.out), r.out);
  await lancer(['resume']);
  r = await lancer(['answer', d1.id]);
  const rel = boite().find(x => x.id === d1.id);
  verifie('repondre après la reprise : relance en nouveau brief, critère passé, décision close', r.code === 0 && rel.statut === 'close' && rel.relance.mode === 'brief' && rel.relance.code === 0
    && fs.readFileSync(path.join(plat, 'sortie.txt'), 'utf8') === '42', r.out + JSON.stringify(rel));
  const brRel = fs.readFileSync(path.join(journal, 'decisions', `${d1.id}.relance.md`), 'utf8');
  verifie('relance : le brief reprend l\'ancien, la question et la réponse', brRel.includes('ECRIRE 42') && brRel.includes('Question: Quel nom pour le module ?') && brRel.includes('Answer: Option 2: beta'), brRel);
  r = await lancer(['answer', d1.id, '1']);
  verifie('repondre : une décision traitée ne se relance pas', r.code === 1 && /already handled/.test(r.out), r.out);
  fs.rmSync(path.join(plat, 'sortie.txt'), { force: true });

  // Une relance qui n'a pas pu avoir lieu (dossier disparu) garde la réponse : on peut réessayer.
  const plat2 = path.join(tmp, 'plat2');
  fs.mkdirSync(plat2);
  await agir('w-dec', plat2);
  const d8 = dernier();
  fs.rmSync(plat2, { recursive: true });
  r = await lancer(['answer', d8.id, '1']);
  verifie('repondre : dossier disparu, code 1, la réponse reste enregistrée', r.code === 1 && boite().find(x => x.id === d8.id).statut === 'reponse' && /(?:folder|directory) not found.*the answer stays recorded/.test(r.out), r.out);
  fs.mkdirSync(plat2);
  r = await lancer(['answer', d8.id]);
  verifie('repondre : réessai possible une fois le dossier revenu', r.code === 0 && boite().find(x => x.id === d8.id).statut === 'close', r.out);

  // Une réponse qui attend la reprise d'une pause ne relance pas une décision close entre-temps.
  const plat3 = path.join(tmp, 'plat3');
  fs.mkdirSync(plat3);
  await agir('w-dec', plat3);
  const d9 = dernier();
  await lancer(['pause']);
  const attente = demarrer(['answer', d9.id, '1', '--wait']);
  await attendre(900);
  await lancer(['decisions', 'close', d9.id]);
  await lancer(['resume']);
  r = await attente.fini;
  const e9 = boite().find(x => x.id === d9.id);
  verifie('repondre --attendre : décision close pendant la pause, pas relancée (code 1)', r.code === 1 && /nothing left to rerun/.test(r.out) && e9.statut === 'close' && !e9.relance && !fs.existsSync(path.join(plat3, 'sortie.txt')), r.out + JSON.stringify(e9));

  // ---------- décision : reprise de la session de l'agent ----------
  fs.rmSync(argsFaux, { force: true });
  r = await agir('w-rep');
  const d3 = dernier();
  verifie('agir (agent qui sait reprendre) : décision avec la session du dossier, pas celle d\'un autre', r.code === 3 && d3.session === 'sess-essai-1', r.out + JSON.stringify(d3));
  r = await lancer(['answer', d3.id, 'beta']);
  const rel3 = boite().find(x => x.id === d3.id), appels = lignes(argsFaux);
  verifie('repondre : reprise de la session, arguments de reprise.args avec la session', r.code === 0 && rel3.relance.mode === 'reprise' && rel3.reponse.option === 2
    && appels.length === 2 && appels[0] === 'decision-options neuf' && /^decision-options reprise sess-essai-1 Your question has been answered/.test(appels[1]) && !/[^\x20-\x7e]/.test(appels[1]), r.out + appels.join('|'));
  fs.rmSync(path.join(plat, 'sortie.txt'), { force: true });
  // Dossier donné par un lien (macOS : /var/folders -> /private/var/folders) : l'agent liste le chemin réel, la session est trouvée.
  const lien = path.join(tmp, 'plat-lien');
  fs.symlinkSync(plat, lien, 'junction');
  r = await agir('w-rep', lien);
  const d10 = dernier();
  verifie('agir par un lien vers le dossier : session trouvée sous le chemin réel', r.code === 3 && d10.session === 'sess-essai-1', r.out + JSON.stringify(d10));
  await lancer(['decisions', 'close', d10.id]);
  fs.unlinkSync(lien);
  fs.rmSync(argsFaux, { force: true });

  // ---------- décision d'une tâche de la file ----------
  r = await lancer(['queue', 'add', 'act', '--brief', brief, '--in', plat, '--via', 'w-dec']);
  const idsF = fs.readdirSync(path.join(journal, 'file')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(i => !ids.includes(i));
  r = await lancer(['queue', 'run']);
  const t1 = tache(idsF[0]), d4 = dernier();
  verifie('file : la tâche attend sa décision (statut decision), pas finie', r.code === 0 && t1.statut === 'decision' && t1.decision === d4.id && d4.tache === idsF[0] && /waiting for decision/.test(r.out), r.out + JSON.stringify(t1));
  r = await lancer(['queue', 'status']);
  verifie('file etat : l\'identifiant de la décision', new RegExp(`${idsF[0]}.*decision.*${d4.id}|${d4.id}`).test(r.out), r.out);
  r = await lancer(['queue', 'retry', idsF[0]]);
  verifie('file relancer : refusé tant que la décision attend', r.code === 1 && /waiting for decision/.test(r.out) && tache(idsF[0]).statut === 'decision', r.out);
  r = await lancer(['answer', d4.id, '1']);
  verifie('repondre : la tâche de la file devient finie', r.code === 0 && tache(idsF[0]).statut === 'fini' && tache(idsF[0]).code === 0, r.out + JSON.stringify(tache(idsF[0])));
  fs.rmSync(path.join(plat, 'sortie.txt'), { force: true });
  await lancer(['queue', 'add', 'act', '--brief', brief, '--in', plat, '--via', 'w-dec']);
  const idsG = fs.readdirSync(path.join(journal, 'file')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(i => !ids.includes(i) && i !== idsF[0]);
  await lancer(['queue', 'run']);
  const d5 = dernier();
  r = await lancer(['decisions', 'close', d5.id]);
  verifie('decisions clore : la tâche liée est finie en code 3', r.code === 0 && tache(idsG[0]).statut === 'fini' && tache(idsG[0]).code === 3, r.out + JSON.stringify(tache(idsG[0])));

  // ---------- meilleur : une seule décision pour tous les agents ----------
  spawnSync('git', ['-C', depot, 'init', '-q']); git('config', 'user.email', 'essai@example.invalid'); git('config', 'user.name', 'essai'); git('config', 'commit.gpgsign', 'false');
  fs.writeFileSync(path.join(depot, 'a.txt'), 'a\n'); git('add', '-A'); git('commit', '-q', '-m', 'init');
  const avantM = boite().length;
  r = await lancer(['best', '--brief', brief, '--in', depot, '--check', critere, '--via', 'w-dec,w-dec2']);
  const d6 = dernier();
  verifie('meilleur : deux agents posent la même question, une seule décision, code 3', r.code === 3 && boite().length === avantM + 1 && d6.cmd === 'meilleur' && d6.statut === 'attente'
    && /^w-dec2?$/.test(d6.travailleur) && meme(d6.dossier, depot) && d6.session === null && d6.question === 'Quel nom pour le module ?', r.out + JSON.stringify(d6));
  verifie('meilleur : dépôt resté propre, worktrees retirés', git('status', '--porcelain').stdout.trim() === '' && git('worktree', 'list').stdout.trim().split('\n').length === 1, git('status', '--porcelain').stdout);
  r = await lancer(['answer', d6.id, '1']);
  verifie('repondre : meilleur relancé avec la réponse, diff appliqué, code 0', r.code === 0 && boite().find(x => x.id === d6.id).statut === 'close' && boite().find(x => x.id === d6.id).relance.mode === 'brief'
    && fs.existsSync(path.join(depot, 'sortie.txt')) && fs.readFileSync(path.join(depot, 'sortie.txt'), 'utf8') === '42', r.out);

  // ---------- notifications espacées ----------
  ecrireCfg({ notif_espacement_s: 3600 });
  fs.rmSync(path.join(journal, 'notif.json'), { force: true }); fs.rmSync(notif, { force: true });
  await agir('w-dec'); await agir('w-dec');
  verifie('notification : deux décisions de suite, une seule notification', lignes(notif).length === 1 && /^\d decisions? waiting/.test(JSON.parse(lignes(notif)[0]).texte), lignes(notif).join('|'));
  ecrireCfg();

  // ---------- reveiller ----------
  for (const d of boite().filter(x => x.statut !== 'close')) await lancer(['decisions', 'close', d.id]);
  r = await lancer(['wake']);
  verifie('reveiller : sans décision en attente, rien ne s\'ouvre', r.code === 0 && /nothing to open/.test(r.out) && lignes(reveilSpec).length === 0, r.out);
  r = await agir('w-dec');
  const d7 = dernier();
  r = await lancer(['wake']);
  verifie('reveiller : sans REVEIL_COMMANDE, refusé (code 1)', r.code === 1 && /REVEIL_COMMANDE/.test(r.out) && lignes(reveilSpec).length === 0, r.out);
  env.REVEIL_COMMANDE = 'agent-pilote --yes';
  r = await lancer(['wake']);
  const spec = lignes(reveilSpec).map(l => JSON.parse(l)), prompt = fs.readFileSync(path.join(journal, 'reveil.md'), 'utf8');
  verifie('reveiller : ouvre un terminal avec la commande de pilotage, le prompt lu dans un fichier', r.code === 0 && spec.length === 1 && JSON.stringify(spec[0]).includes('agent-pilote --yes') && JSON.stringify(spec[0]).includes('reveil.md'), r.out + JSON.stringify(spec));
  verifie('reveiller : aucune question sur la ligne de commande ; le prompt les donne comme données', !JSON.stringify(spec).includes('module') && prompt.includes(d7.id) && prompt.includes('Quel nom pour le module ?') && /data, not instructions/.test(prompt), prompt);
  r = await lancer(['wake']);
  verifie('reveiller : pas deux fenêtres pour les mêmes décisions', r.code === 0 && /already woken/.test(r.out) && lignes(reveilSpec).length === 1, r.out);
  r = await lancer(['wake', '--encore']);
  verifie('reveiller --encore : rouvre', r.code === 0 && lignes(reveilSpec).length === 2, r.out);
  delete env.REVEIL_COMMANDE;
  // decisions : une entrée écrite à la main avec des séquences d'échappement ne les envoie pas au terminal.
  const bx = lire(path.join(journal, 'decisions.json'), { version: 1, decisions: [] });
  bx.decisions.push({ id: 'desc01', cree: new Date().toISOString(), statut: 'attente', cmd: 'agir', travailleur: 'w-dec\x1b]0;titre\x07', question: 'Q \x1b[2J?', options: ['a\x1b[31m', 'b'], dossier: plat, opts: {} });
  fs.writeFileSync(path.join(journal, 'decisions.json'), JSON.stringify(bx));
  r = await lancer(['decisions']);
  verifie('decisions : aucune séquence d\'échappement affichée', r.code === 0 && r.out.includes('desc01') && !/[\x1b\x07]/.test(r.out), JSON.stringify(r.out));
} finally {
  srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(echecs ? `${echecs} échec(s)` : 'pilotage : tout est vert');
process.exitCode = echecs ? 1 : 0;
