// Essai du tableau : node test/essai-tableau.mjs (données factices, aucune ressource réelle).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-tableau-'));
const journal = path.join(tmp, 'journal'), hist = path.join(tmp, 'hist'), relance = path.join(tmp, 'relance.json');
fs.mkdirSync(path.join(journal, 'j1'), { recursive: true });
fs.mkdirSync(path.join(hist, 'projet-a'), { recursive: true });
fs.mkdirSync(path.join(hist, 'projet-b'), { recursive: true });
const sortie1 = path.join(journal, 'j1', 'a.txt'), dehors = path.join(tmp, 'dehors.txt');
fs.writeFileSync(sortie1, 'sortie factice'); fs.writeFileSync(dehors, 'hors journal');
const t = min => new Date(Date.now() - min * 60000).toISOString();
const jr = n => new Date(Date.now() - n * 86400000).toISOString();
const L = [
  { quand: 'pas une date', cmd: 'texte', travailleur: 'w1', resultat: 'ok', economise: 1000 }, // date illisible : ignorée (comptait dans « 7 jours »)
  { quand: t(3), cmd: 'texte', travailleur: 'constructor', resultat: 'quota' }, // nom du prototype : /api/etat ne tombe pas
  { quand: jr(10), cmd: 'texte', travailleur: 'w1', resultat: 'ok', economise: 40, famille: 'testeur', allege: 300 },
  { quand: jr(10), cmd: 'meilleur', travailleur: 'w1', resultat: 'ok', economise: 500 }, // résumé : exclu des économies
  { quand: jr(10), cmd: 'texte', travailleur: 'w1', resultat: 'ok', economise: -9 }, // jamais négatif
  { quand: jr(40), cmd: 'resumer', travailleur: 'w2', resultat: 'ok', economise: 3 },
  { quand: t(30), cmd: 'texte', travailleur: 'w1', resultat: 'ok', duree: 2, jetons: { entree: 100, sortie: 50 }, economise: 120, famille: 'git-diff', allege: 200 },
  { quand: t(25), cmd: 'meilleur', travailleur: 'w1', resultat: 'ok', jetons: { entree: 999, sortie: 0 } }, // résumé : non compté
  { quand: t(20), cmd: 'texte', travailleur: 'w1', resultat: 'ok', duree: 4, jetons: { entree: 10, sortie: 5 }, economise: 5, famille: 'testeur' },
  { quand: t(15), cmd: 'texte', travailleur: 'w1', resultat: 'cache', economise: 7 },
  { quand: t(10), cmd: 'agir', travailleur: 'w2', resultat: 'decision', dans: '/x/depot', journal: sortie1 },
  { quand: t(5), cmd: 'agir', travailleur: 'w2', resultat: 'echec', dans: '/y/autre', journal: path.join(journal, '2020-01-01', 'purgee.txt') },
];
fs.writeFileSync(path.join(journal, 'journal.jsonl'), L.map(x => JSON.stringify(x)).join('\n') + '\n');
fs.writeFileSync(path.join(journal, 'etat.json'), JSON.stringify({ w2: { jusqua: Date.now() + 600000, raison: 'quota' } }));
// Boîte de décisions : quatre en attente, une répondue, une en relance (processus vivant), une en relance dont le processus est mort, une close.
const decision = (id, plus) => ({ id, cree: t(10), statut: 'attente', cmd: 'agir', tache: null, suite_de: null, travailleur: 'w2', question: 'Question ?', options: [],
  dossier: '/x/depot', opts: { dans: '/x/depot' }, session: null, sortie: null, reponse: null, relance: null, ...plus });
const rep = { texte: 'Option 1 : A', option: 1, quand: t(8), par: 'cli' };
fs.writeFileSync(path.join(journal, 'decisions.json'), JSON.stringify({ version: 1, decisions: [
  decision('dtest1', { cree: t(50), question: 'Quelle base utiliser ?\nSQLite suffit-il ?', options: ['SQLite', 'Postgres'], session: 'ses_1', sortie: sortie1 }),
  decision('dtest2', { cree: t(40), question: 'Garder l\'ancien format ?' }),
  decision('dtest3', { cree: t(35), question: 'Nom de la table ?' }),
  decision('dtest4', { cree: t(34), question: 'Supprimer le dossier de travail ?' }),
  decision('drep', { cree: t(30), statut: 'reponse', reponse: rep }),
  decision('drel', { cree: t(25), statut: 'relance', reponse: rep, relance: { debut: t(5), pid: process.pid, mode: 'brief' } }),
  decision('dmort', { cree: t(24), statut: 'relance', reponse: rep, relance: { debut: t(5), pid: 2147483646, mode: 'brief' } }),
  decision('dclose', { cree: t(60), statut: 'close', clos: { quand: t(1), raison: 'manuel' } }),
] }));
const msg = (id, req, sortie, ts, modele = 'm1') => JSON.stringify({ timestamp: ts, requestId: req, message: { id, model: modele,
  usage: { input_tokens: 10, output_tokens: sortie, cache_read_input_tokens: 100, cache_creation_input_tokens: 1 } } });
// m1 apparaît sur deux lignes (même id) : compté une fois, avec la sortie la plus grande.
fs.writeFileSync(path.join(hist, 'projet-a', 's.jsonl'), [msg('m1', 'r1', 5, t(9)), msg('m1', 'r1', 20, t(9)), msg('m2', 'r2', 7, t(8), 'm2'), 'pas du json'].join('\n') + '\n');
fs.writeFileSync(path.join(hist, 'projet-b', 's.jsonl'), msg('m3', 'r3', 3, t(7)) + '\n');
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify({ profils: {}, workers: {
  w1: { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'x', limites: { rpj: 10, tpj: 1000 } },
  w2: { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'y' } } }));

let echecs = 0;
const verifie = (nom, cond, info) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; if (info !== undefined) console.log(info); } };
const JETON = 'jeton-essai-0123456789';
// Variables d'essai toutes fixées (une variable vide serait remplie par un fichier .env éventuel).
const base0 = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: journal, HISTORIQUE_AGENT: hist, TABLEAU_JETON: JETON, TABLEAU_HOTES: 'tunnel.test', NISSYA_RELANCE_FICHIER: relance };
const demarrer = e => new Promise((ok, ko) => {
  const p = spawn(process.execPath, [NISSYA, 'tableau', '--port', '0'], { env: e });
  let out = '';
  const fin = setTimeout(() => ko(new Error('pas d\'URL : ' + out)), 15000);
  const lit = d => { out += d; const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//); if (m) { clearTimeout(fin); ok({ p, base: m[0], port: Number(m[1]), sortie: () => out }); } };
  p.stdout.on('data', lit); p.stderr.on('data', lit);
});
// node:http plutôt que fetch : l'en-tête Host et les en-têtes de proxy y restent libres.
const requete = (base, { methode = 'GET', chemin = '/', entetes = {}, corps } = {}) => new Promise(res => {
  const u = new URL(base);
  const r = http.request({ host: u.hostname, port: u.port, path: chemin, method: methode, headers: entetes, timeout: 8000 }, rep => {
    let texte = ''; rep.setEncoding('utf8'); rep.on('data', d => texte += d);
    rep.on('end', () => res({ code: rep.statusCode, texte, entetes: rep.headers }));
  });
  r.on('timeout', () => r.destroy(new Error('délai dépassé')));
  r.on('error', e => res({ code: 0, texte: String(e.message), entetes: {} }));
  r.end(corps);
});
const json = r => { try { return JSON.parse(r.texte); } catch { return null; } };
const client = base => {
  const bon = { authorization: `Bearer ${JETON}` };
  const get = (chemin, entetes = {}) => requete(base, { chemin, entetes });
  const post = (chemin, corps, entetes = {}) => requete(base, { methode: 'POST', chemin, corps: typeof corps === 'string' ? corps : JSON.stringify(corps),
    entetes: { 'content-type': 'application/json', ...bon, ...entetes } });
  return { bon, get, post };
};
const etatJson = () => JSON.parse(fs.readFileSync(path.join(journal, 'etat.json'), 'utf8'));
const boite = () => JSON.parse(fs.readFileSync(path.join(journal, 'decisions.json'), 'utf8')).decisions;
const memeChemin = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const PROXYS = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'cf-ray', 'tailscale-user-login', 'via'];

// Appels en cours : un marqueur vivant (ce processus), un mort (pid introuvable), un illisible.
fs.mkdirSync(path.join(journal, 'en-cours'), { recursive: true });
fs.writeFileSync(path.join(journal, 'en-cours', 'vivant.json'), JSON.stringify({ pid: process.pid, depuis: t(2), travailleur: 'w1', modele: 'm-1', cmd: 'agir' }));
fs.writeFileSync(path.join(journal, 'en-cours', 'mort.json'), JSON.stringify({ pid: 2147480000, depuis: t(1), travailleur: 'w2', cmd: 'texte' }));
fs.writeFileSync(path.join(journal, 'en-cours', 'casse.json'), '{');
const A = await demarrer(base0);
try {
  const { bon, get, post } = client(A.base), hoteA = new URL(A.base).host;
  // Ce serveur reçoit moins de 10 jetons faux : la limite d'échecs par minute est essayée sur un autre (C).
  const e = json(await get('/api/etat'));
  const w1 = e.fournisseurs.find(f => f.nom === 'w1'), w2 = e.fournisseurs.find(f => f.nom === 'w2');
  verifie('jour de w1 : 3 appels, 2 ok, 1 cache', w1.jour.appels === 3 && w1.jour.ok === 2 && w1.jour.cache === 1, w1.jour);
  verifie('jetons et durée moyenne de w1', w1.jour.entree === 110 && w1.jour.sortie === 55 && w1.jour.duree_moy === 3, w1.jour);
  verifie('restant w1 (rpj 10-2, tpj 1000-165)', w1.restant.rpj === 8 && w1.restant.tpj === 835, w1.restant);
  verifie('restant nul sans limite', w2.restant.rpj === null && w2.restant.tpj === null);
  verifie('restant du compte : égal au restant pour une entrée seule', JSON.stringify(w1.restant_compte) === JSON.stringify(w1.restant) && w2.restant_compte.rpj === null, [w1.restant_compte, w1.restant]);
  verifie('pause de w2 visible', w2.pause && w2.pause.raison === 'quota' && /pause/.test(w2.etat), w2);
  // Décisions : celles de la boîte qui ne sont pas closes ; celles qui attendent d'abord, la plus ancienne en tête.
  const ids = e.decisions.map(x => `${x.id}:${x.statut}`).join(' ');
  verifie('décisions de la boîte non closes, en attente d\'abord', ids === 'dtest1:attente dtest2:attente dtest3:attente dtest4:attente drep:reponse dmort:reponse drel:relance', ids);
  const dec = id => e.decisions.find(x => x.id === id), d1 = dec('dtest1'), d2 = dec('dtest2');
  verifie('décision : question, options, dossier, session, lien de sortie', d1.question.startsWith('Quelle base') && d1.options.join('|') === 'SQLite|Postgres' && d1.dossier === '/x/depot'
    && d1.travailleur === 'w2' && d1.cmd === 'agir' && d1.session === true && d1.lien.startsWith('/journal?f=') && d2.session === false && d2.lien === null && d2.options.length === 0, [d1, d2]);
  verifie('décision répondue : réponse visible ; relance vivante : mode et début, sans pid', dec('drep').reponse.texte === 'Option 1 : A' && dec('drep').reponse.par === 'cli'
    && dec('drel').relance.mode === 'brief' && !!dec('drel').relance.debut && !('pid' in dec('drel').relance) && dec('dmort').statut === 'reponse', e.decisions);
  verifie('pause globale absente, écriture possible', e.pause === null && e.ecriture.possible === true, [e.pause, e.ecriture]);
  verifie('dernières : plus récente d\'abord', e.dernieres.length === 11 && e.dernieres[0].resultat === 'echec', e.dernieres.map(x => x.resultat));
  verifie('dernières : sortie purgée sans lien, sortie présente avec lien', e.dernieres[0].lien === null && e.dernieres[1].lien?.startsWith('/journal?f='), e.dernieres.map(x => x.lien));
  verifie('économies 132', e.economise.total === 675 && e.economise.jour <= 132 && e.economise.semaine === 132, e.economise);
  const ec = e.economies;
  verifie('économies : jour, 7 j, 30 j, total (sans meilleur, sans négatif)', ec.sept_jours === 132 && ec.trente_jours === 172 && ec.total === 175 && ec.jour <= 132 && ec.jour >= 0, ec);
  verifie('économies par commande', ec.par_commande.texte === 172 && ec.par_commande.resumer === 3 && !('meilleur' in ec.par_commande), ec.par_commande);
  verifie('économies par famille de commande (triées, sans meilleur ni négatif)', JSON.stringify(ec.par_famille) === JSON.stringify([{ nom: 'git-diff', jetons: 120 }, { nom: 'testeur', jetons: 45 }]), ec.par_famille);
  verifie('JSON allégé avant envoi : total et 7 jours, à part des économies', ec.allege.total === 500 && ec.allege.sept_jours === 200 && ec.total === 175, [ec.allege, ec.total]);
  verifie('économies par travailleur (triés)', JSON.stringify(ec.par_travailleur) === JSON.stringify([{ nom: 'w1', jetons: 172 }, { nom: 'w2', jetons: 3 }]), ec.par_travailleur);
  verifie('ratio orchestrateur 7 j (132 / 63)', ec.ratio_chef_7j === 2.095, ec.ratio_chef_7j);
  const auj = e.activite.at(-1);
  verifie('activité : 14 jours, aujourd\'hui sans la ligne meilleur', e.activite.length === 14 && auj.ok === 2 && auj.cache === 1 && auj.echec === 1 && auj.decision === 1 && auj.economise === 132, e.activite.at(-1));
  const s = k => e.chef.par_jour.reduce((a, x) => a + x[k], 0);
  verifie('orchestrateur disponible', e.chef.disponible === true, e.chef);
  verifie('doublons d\'id comptés une fois', s('entree') === 30 && s('sortie') === 30 && s('cache_lecture') === 300 && s('cache_creation') === 3, e.chef.par_jour);
  verifie('par projet', e.chef.par_projet.length === 2 && e.chef.par_projet.find(x => x.nom === 'projet-a').sortie === 27, e.chef.par_projet);
  verifie('par modèle', e.chef.par_modele.length === 2 && e.chef.par_modele.find(x => x.nom === 'm2').sortie === 7, e.chef.par_modele);

  // ---------- la page ----------
  const page = await get('/');
  verifie('page servie en 200', page.code === 200 && /<html/.test(page.texte) && /Orchestrator/.test(page.texte) && /Providers/.test(page.texte) && /Controls/.test(page.texte) && !/<script src|<link[^>]+href="http/.test(page.texte));
  verifie('page : aucune ressource externe, aucun balisage en chaîne', !/https?:\/\/(?!www\.w3\.org)/.test(page.texte.replace(/<link rel="icon"[^>]*>/, '')) && !/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(page.texte));
  verifie('page : en-têtes de sécurité (CSP, nosniff)', /default-src 'none'/.test(page.entetes['content-security-policy'] || '') && /connect-src 'self'/.test(page.entetes['content-security-policy'] || '')
    && page.entetes['x-content-type-options'] === 'nosniff' && page.entetes['x-frame-options'] === 'DENY', page.entetes);
  const scripts = [...page.texte.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  verifie('page : les scripts se compilent', scripts.length === 2 && scripts.every(c => { try { new vm.Script(c); return true; } catch { return false; } }));
  verifie('page : lien vers la vue des modèles', /href="\/modeles"/.test(page.texte));

  // ---------- vue des modèles ----------
  const pm = await get('/modeles');
  verifie('modèles : page servie, CSP stricte', pm.code === 200 && /<html/.test(pm.texte) && /Running now/.test(pm.texte) && /default-src 'none'/.test(pm.entetes['content-security-policy'] || ''), pm.code);
  verifie('modèles : aucune ressource externe, aucun balisage en chaîne', !/https?:\/\/(?!www\.w3\.org)/.test(pm.texte.replace(/<link rel="icon"[^>]*>/, '')) && !/<script src|<link[^>]+href="http/.test(pm.texte)
    && !/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(pm.texte));
  const sm = [...pm.texte.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  verifie('modèles : les scripts se compilent', sm.length === 2 && sm.every(c => { try { new vm.Script(c); return true; } catch { return false; } }));
  verifie('appels en cours : le vivant seulement, sans pid', e.en_cours.length === 1 && e.en_cours[0].travailleur === 'w1' && e.en_cours[0].modele === 'm-1' && e.en_cours[0].cmd === 'agir' && !('pid' in e.en_cours[0]), e.en_cours);
  verifie('appels en cours : marqueurs mort et illisible supprimés', fs.readdirSync(path.join(journal, 'en-cours')).join() === 'vivant.json', fs.readdirSync(path.join(journal, 'en-cours')));
  verifie('fournisseur : dernier appel compté et résultats récents', w1.derniere && ['ok', 'echec', 'quota', 'decision'].includes(w1.derniere.resultat) && Array.isArray(w1.recents) && w1.recents.length > 0 && w1.recents.length <= 12, [w1.derniere, w1.recents]);
  verifie('durée de pause par défaut exposée', e.pause_quota_min === 60 || typeof e.pause_quota_min === 'number', e.pause_quota_min);
  verifie('journal hors dossier refusé (403)', (await get('/journal?f=' + encodeURIComponent(dehors))).code === 403);
  verifie('journal valide servi', await get('/journal?f=' + encodeURIComponent(sortie1)).then(r => r.code === 200 && r.texte === 'sortie factice'));
  verifie('traversée de chemin refusée', (await get('/journal?f=' + encodeURIComponent(path.join(journal, '..', 'dehors.txt')))).code === 403);
  verifie('route inconnue : 404', (await get('/nimporte')).code === 404 && (await get('/api/pause')).code === 404);

  // ---------- accès : hôte, requête locale ou distante ----------
  const h = hote => ({ host: hote });
  verifie('hôte étranger refusé (rebond DNS), avec ou sans jeton, page comprise',
    (await get('/api/etat', h('exemple.invalid'))).code === 403 && (await get('/api/etat', { ...h('exemple.invalid'), ...bon })).code === 403 && (await get('/', h('exemple.invalid'))).code === 403);
  verifie('localhost accepté, majuscules comprises', (await get('/api/etat', h('localhost'))).code === 200 && (await get('/api/etat', h(`LOCALHOST:${A.port}`))).code === 200);
  verifie('requête locale : lecture sans jeton', (await get('/api/etat')).code === 200 && (await get('/journal?f=' + encodeURIComponent(sortie1))).code === 200);
  const codesProxy = [];
  for (const nom of PROXYS) codesProxy.push((await get('/api/etat', { [nom]: '203.0.113.9' })).code);
  verifie(`chacun des ${PROXYS.length} en-têtes de proxy rend la requête non locale : jeton exigé (401)`, codesProxy.every(c => c === 401), codesProxy);
  verifie('en-tête de proxy : avec le bon jeton, lecture permise', (await get('/api/etat', { 'x-forwarded-for': '203.0.113.9', ...bon })).code === 200);
  verifie('en-tête de proxy : /journal exige aussi le jeton', (await get('/journal?f=' + encodeURIComponent(sortie1), { via: '1.1 x' })).code === 401
    && (await get('/journal?f=' + encodeURIComponent(sortie1), { via: '1.1 x', ...bon })).code === 200);
  verifie('en-tête de proxy : la page reste servie (aucune donnée)', (await get('/', { 'x-forwarded-for': '203.0.113.9' })).code === 200);
  const faux401 = await get('/api/etat', { 'x-real-ip': '203.0.113.9', authorization: 'Bearer ' + 'z'.repeat(30) });
  verifie('requête distante avec un jeton faux : 401 et en-tête www-authenticate', faux401.code === 401 && /^Bearer/.test(faux401.entetes['www-authenticate'] || ''), faux401);
  verifie('requête distante sans schéma Bearer : 401', (await get('/api/etat', { 'x-real-ip': '203.0.113.9', authorization: JETON })).code === 401);
  // TABLEAU_HOTES : accepté, puisque ce serveur a un jeton valide ; hôte distant donc jeton exigé.
  verifie('TABLEAU_HOTES avec jeton valide : page servie, données sous jeton', (await get('/', h('tunnel.test'))).code === 200 && (await get('/', h(`TUNNEL.test:8443`))).code === 200
    && (await get('/api/etat', h('tunnel.test'))).code === 401 && (await get('/journal?f=' + encodeURIComponent(sortie1), h('tunnel.test'))).code === 401
    && (await get('/api/etat', { ...h('tunnel.test'), ...bon })).code === 200);
  verifie('hôte absent de TABLEAU_HOTES refusé même avec le jeton', (await get('/', h('pirate.test'))).code === 403 && (await get('/api/etat', { ...h('pirate.test'), ...bon })).code === 403);

  // ---------- écritures : refus ----------
  const avant = JSON.stringify(etatJson()), avantBoite = JSON.stringify(boite());
  let r = await requete(A.base, { methode: 'POST', chemin: '/api/pause', corps: '{}', entetes: { 'content-type': 'application/json' } });
  verifie('écriture sans jeton : 401', r.code === 401 && /rejected|required/.test(json(r)?.erreur || ''), r);
  r = await post('/api/pause', {}, { authorization: 'Bearer ' + 'z'.repeat(30) });
  verifie('écriture avec un jeton faux : 401', r.code === 401, r);
  r = await post('/api/pause', {}, { authorization: `Basic ${Buffer.from('a:b').toString('base64')}` });
  verifie('écriture avec un autre schéma d\'authentification : 401', r.code === 401, r);
  verifie('écriture refusée : rien n\'est écrit', JSON.stringify(etatJson()) === avant && JSON.stringify(boite()) === avantBoite);
  r = await post('/api/pause', '{}', { 'content-type': 'text/plain' });
  verifie('mauvais type de contenu : 415', r.code === 415, r);
  verifie('type de contenu absent ou formulaire : 415', (await post('/api/pause', '{}', { 'content-type': 'application/x-www-form-urlencoded' })).code === 415
    && (await requete(A.base, { methode: 'POST', chemin: '/api/reprendre', corps: '{}', entetes: bon })).code === 415);
  r = await post('/api/pause', '{"duree":"2h","x":"' + 'a'.repeat(17 * 1024) + '"}');
  verifie('corps de plus de 16 Ko : 413', r.code === 413, r.texte.slice(0, 80));
  verifie('mauvaise origine : 403', (await post('/api/pause', {}, { origin: 'http://exemple.invalid' })).code === 403 && (await post('/api/pause', {}, { origin: 'null' })).code === 403
    && (await post('/api/pause', {}, { origin: `http://localhost:${A.port}` })).code === 403);
  verifie('écritures refusées : rien n\'est écrit', JSON.stringify(etatJson()) === avant && JSON.stringify(boite()) === avantBoite);
  for (const [nom, corps, attendu] of [['JSON illisible', '{', 400], ['tableau JSON', '[]', 400], ['null', 'null', 400], ['durée illisible', '{"duree":"abc"}', 400], ['durée nulle', '{"duree":"0"}', 400],
    ['durée trop longue', '{"duree":"31j"}', 400], ['durée d\'un autre type', '{"duree":{}}', 400], ['travailleur inconnu', '{"via":["inconnu"]}', 400], ['via en texte', '{"via":"w1"}', 400],
    ['via : nom du prototype', '{"via":["constructor"]}', 400], ['via : nombre', '{"via":[1]}', 400]]) {
    r = await post('/api/pause', corps);
    verifie(`pause, ${nom} : ${attendu}`, r.code === attendu && !!json(r)?.erreur, r);
  }
  verifie('requêtes illisibles : rien n\'est écrit', JSON.stringify(etatJson()) === avant);
  verifie('méthodes et routes : 405, 404', (await requete(A.base, { methode: 'PUT', chemin: '/api/pause', entetes: bon })).code === 405 && (await requete(A.base, { methode: 'DELETE', chemin: '/' })).code === 405
    && (await requete(A.base, { methode: 'OPTIONS', chemin: '/api/pause' })).code === 405 && (await post('/api/inconnu', {})).code === 404 && (await post('/api/decisions/dtest1/autre', {})).code === 404);

  // ---------- pause et reprise ----------
  r = await post('/api/pause', { duree: '2h' });
  let g = etatJson()._pause;
  verifie('pause 2 h : clé _pause de etat.json', r.code === 200 && json(r).ok === true && g && g.via === null && g.par === 'tableau' && Math.abs(g.jusqua - (Date.now() + 7200000)) < 60000, [r.texte, g]);
  verifie('pause : la pause de quota de w2 est préservée', etatJson().w2?.raison === 'quota');
  let e2 = json(await get('/api/etat'));
  verifie('pause visible dans /api/etat : échéance, texte, travailleurs', e2.pause && e2.pause.jusqua === g.jusqua && e2.pause.via === null && e2.pause.par === 'tableau' && /^global pause until \d/.test(e2.pause.texte), e2.pause);
  verifie('pause : w2 garde sa pause de quota, aucun faux travailleur', e2.fournisseurs.find(f => f.nom === 'w2').pause?.raison === 'quota' && !e2.fournisseurs.some(f => f.nom === '_pause'));
  r = await post('/api/pause', { via: ['w1', 'w2', 'w1'] });
  g = etatJson()._pause;
  verifie('pause partielle sans durée : via, sans échéance', r.code === 200 && g.via.join() === 'w1,w2' && g.jusqua === null && /^pause of w1, w2/.test(json(await get('/api/etat')).pause.texte), g);
  r = await post('/api/pause', { duree: 45, via: [] });
  g = etatJson()._pause;
  verifie('pause d\'un nombre de minutes, via vide : générale', r.code === 200 && g.via === null && Math.abs(g.jusqua - (Date.now() + 45 * 60000)) < 60000, g);
  r = await post('/api/reprendre', {});
  verifie('reprise : _pause disparaît, la pause de quota reste', r.code === 200 && json(r).avant?.via === null && etatJson()._pause === undefined && etatJson().w2?.raison === 'quota', [r.texte, etatJson()]);
  verifie('reprise : /api/etat sans pause', json(await get('/api/etat')).pause === null);
  r = await post('/api/reprendre', '', { origin: `http://${hoteA}` });
  verifie('reprise sans pause en cours : 200, corps vide et origine identique acceptés', r.code === 200 && json(r).avant === null, r);

  // ---------- décisions ----------
  fs.rmSync(relance, { force: true });
  r = await post('/api/decisions/zzz/repondre', { reponse: '1' });
  verifie('réponse à une décision inconnue : 404', r.code === 404 && !fs.existsSync(relance), r);
  verifie('pas de recherche par préfixe : 404', (await post('/api/decisions/dtest/repondre', { reponse: '1' })).code === 404 && (await post('/api/decisions/dmor/clore', {})).code === 404);
  for (const [nom, corps] of [['réponse absente', {}], ['réponse vide', { reponse: '   ' }], ['réponse d\'un autre type', { reponse: 5 }], ['réponse trop longue', { reponse: 'a'.repeat(4001) }]]) {
    r = await post('/api/decisions/dtest1/repondre', corps);
    verifie(`${nom} : 400`, r.code === 400 && !!json(r)?.erreur, r);
  }
  verifie('réponses refusées : la boîte est intacte', JSON.stringify(boite()) === avantBoite && !fs.existsSync(relance));
  // Choix d'une option par son numéro.
  r = await post('/api/decisions/dtest1/repondre', { reponse: '2' });
  let d = boite().find(x => x.id === 'dtest1');
  verifie('réponse par numéro : statut reponse, option et texte enregistrés', r.code === 200 && json(r).statut === 'reponse' && json(r).relance === 'lancee' && json(r).attend_reprise === false
    && d.statut === 'reponse' && d.reponse.option === 2 && d.reponse.texte === 'Option 2: Postgres' && d.reponse.par === 'tableau' && Date.now() - Date.parse(d.reponse.quand) < 60000, [r.texte, d]);
  const cmd = JSON.parse(fs.readFileSync(relance, 'utf8'));
  verifie('relance : node nissya.mjs repondre <id> --attendre (fichier d\'essai)', cmd.programme === process.execPath && cmd.args.length === 4 && memeChemin(cmd.args[0], NISSYA)
    && cmd.args.slice(1).join(' ') === 'repondre dtest1 --attendre', cmd);
  fs.rmSync(relance, { force: true });
  r = await post('/api/decisions/dtest1/repondre', { reponse: '1' });
  verifie('réponse à une décision déjà répondue : 409, aucune relance, réponse inchangée', r.code === 409 && !fs.existsSync(relance) && boite().find(x => x.id === 'dtest1').reponse.option === 2, r);
  verifie('décision répondue, en relance, à relance morte, close : 409', (await post('/api/decisions/drep/repondre', { reponse: 'x' })).code === 409 && (await post('/api/decisions/drel/repondre', { reponse: 'x' })).code === 409
    && (await post('/api/decisions/dmort/repondre', { reponse: 'x' })).code === 409 && (await post('/api/decisions/dclose/repondre', { reponse: 'x' })).code === 409 && !fs.existsSync(relance));
  // Deux réponses en même temps : une seule est retenue, une seule relance.
  const deux = await Promise.all([post('/api/decisions/dtest3/repondre', { reponse: 'table taches' }), post('/api/decisions/dtest3/repondre', { reponse: 'table todo' })]);
  d = boite().find(x => x.id === 'dtest3');
  verifie('deux réponses simultanées : un 200, un 409, une seule relance', deux.map(x => x.code).sort().join() === '200,409' && d.statut === 'reponse' && d.reponse.option === null
    && /^table (taches|todo)$/.test(d.reponse.texte) && JSON.parse(fs.readFileSync(relance, 'utf8')).args[2] === 'dtest3', [deux.map(x => x.code), d]);
  // Pendant une pause générale : réponse enregistrée, relance lancée (le processus attend la reprise), le tableau le dit.
  await post('/api/pause', {});
  fs.rmSync(relance, { force: true });
  r = await post('/api/decisions/dtest2/repondre', { reponse: 'oui, garde-le' });
  d = boite().find(x => x.id === 'dtest2');
  verifie('réponse sous pause générale : enregistrée, attend la reprise, texte libre', r.code === 200 && json(r).attend_reprise === true && d.statut === 'reponse' && d.reponse.option === null
    && d.reponse.texte === 'oui, garde-le' && JSON.parse(fs.readFileSync(relance, 'utf8')).args[2] === 'dtest2', [r.texte, d]);
  e2 = json(await get('/api/etat'));
  verifie('/api/etat : réponses visibles, pause visible', e2.decisions.find(x => x.id === 'dtest1').reponse.texte === 'Option 2: Postgres' && e2.decisions.find(x => x.id === 'dtest2').reponse.texte === 'oui, garde-le'
    && e2.decisions.find(x => x.id === 'dtest3').statut === 'reponse' && e2.pause && e2.pause.via === null, [e2.decisions.map(x => `${x.id}:${x.statut}`), e2.pause]);
  await post('/api/reprendre', {});
  // Clore : sans relance.
  fs.rmSync(relance, { force: true });
  r = await post('/api/decisions/dtest4/clore', {}, { origin: `http://${hoteA}` });
  d = boite().find(x => x.id === 'dtest4');
  verifie('clore : décision close, raison tableau, aucune relance', r.code === 200 && json(r).statut === 'close' && d.statut === 'close' && d.clos.raison === 'tableau' && !fs.existsSync(relance), [r.texte, d]);
  verifie('clore deux fois, clore une relance en cours : 409', (await post('/api/decisions/dtest4/clore', {})).code === 409 && (await post('/api/decisions/drel/clore', {})).code === 409
    && boite().find(x => x.id === 'drel').statut === 'relance');
  verifie('clore une décision répondue mais non relancée : permis', (await post('/api/decisions/drep/clore', {})).code === 200 && boite().find(x => x.id === 'drep').statut === 'close');
  e2 = json(await get('/api/etat'));
  verifie('/api/etat : décisions closes retirées, réponses d\'abord', e2.decisions.map(x => x.id).join() === 'dtest1,dtest2,dtest3,dmort,drel' && e2.pause === null, e2.decisions.map(x => `${x.id}:${x.statut}`));
  verifie('le tableau n\'a pas touché aux autres clés de etat.json', etatJson().w2?.raison === 'quota' && etatJson()._pause === undefined);

  // ---------- réseau ----------
  const ext = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal);
  const joignable = (adresse, port) => new Promise(res => { const q = http.get({ host: adresse, port, path: '/', timeout: 2000 }, rep => { rep.resume(); res(true); }); q.on('timeout', () => { q.destroy(); res(false); }); q.on('error', () => res(false)); });
  verifie('écoute 127.0.0.1 seulement : l\'adresse du réseau local ne répond pas', !ext || !(await joignable(ext.address, A.port)), ext && ext.address);
} catch (err) { echecs++; console.log('ÉCHEC exception', err); }
A.p.kill();

// ---------- B : jeton absent ou trop court : lecture seule ----------
const B = await demarrer({ ...base0, TABLEAU_JETON: 'court' });
try {
  const { get, post } = client(B.base), avant = JSON.stringify(etatJson()), avantBoite = JSON.stringify(boite());
  const e = json(await get('/api/etat'));
  verifie('sans jeton valide : lecture locale permise, écriture non possible', e && e.ecriture.possible === false);
  verifie('sans jeton valide : avertissement au démarrage, TABLEAU_HOTES ignored', /TABLEAU_JETON too short/.test(B.sortie()) && /TABLEAU_HOTES ignored/.test(B.sortie()), B.sortie());
  let r = await post('/api/pause', {}, { authorization: 'Bearer court' });
  verifie('sans jeton valide : écriture refusée (403, écriture désactivée)', r.code === 403 && /Writing disabled/.test(json(r)?.erreur || ''), r);
  r = await requete(B.base, { methode: 'POST', chemin: '/api/decisions/dtest3/clore', corps: '{}', entetes: { 'content-type': 'application/json' } });
  verifie('sans jeton valide : écriture refusée même sans en-tête', r.code === 403, r);
  verifie('sans jeton valide : rien n\'est écrit', JSON.stringify(etatJson()) === avant && JSON.stringify(boite()) === avantBoite);
  verifie('sans jeton valide : TABLEAU_HOTES sans effet (403)', (await get('/', { host: 'tunnel.test' })).code === 403 && (await get('/api/etat', { host: 'tunnel.test' })).code === 403);
  verifie('sans jeton valide : requête distante refusée pour les données (403), page servie', (await get('/api/etat', { 'x-forwarded-for': '203.0.113.9' })).code === 403
    && (await get('/journal?f=x', { 'cf-ray': 'abc' })).code === 403 && (await get('/', { 'x-forwarded-for': '203.0.113.9' })).code === 200);
} catch (err) { echecs++; console.log('ÉCHEC exception', err); }
B.p.kill();

// ---------- C : limite de 10 échecs d'authentification par minute ----------
const C = await demarrer(base0);
try {
  const { bon, get, post } = client(C.base), faux = { authorization: 'Bearer ' + 'z'.repeat(30) }, distant = { 'x-forwarded-for': '203.0.113.9' };
  const sans = [];
  for (let i = 0; i < 12; i++) sans.push((await get('/api/etat', distant)).code);
  verifie('requêtes sans jeton : 401, jamais comptées comme échecs', sans.every(c => c === 401) && (await get('/api/etat', { ...distant, ...bon })).code === 200 && (await post('/api/reprendre', {})).code === 200, sans);
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await post('/api/reprendre', {}, faux)).code);
  for (let i = 0; i < 5; i++) codes.push((await get('/api/etat', { ...distant, ...faux })).code);
  verifie('10 jetons faux (écritures et lectures distantes) : 401', codes.every(c => c === 401), codes);
  const r = await post('/api/reprendre', {});
  verifie('11e requête avec le bon jeton : 429 et retry-after', r.code === 429 && Number(r.entetes['retry-after']) >= 1 && Number(r.entetes['retry-after']) <= 60, [r.code, r.entetes]);
  verifie('limite atteinte : 429 aussi pour un jeton faux, une lecture distante, une écriture refusée sur la forme',
    (await post('/api/reprendre', {}, faux)).code === 429 && (await get('/api/etat', { ...distant, ...bon })).code === 429 && (await post('/api/pause', '{', {})).code === 429);
  verifie('limite atteinte : la page et la lecture locale restent servies', (await get('/')).code === 200 && (await get('/api/etat')).code === 200);
} catch (err) { echecs++; console.log('ÉCHEC exception', err); }
C.p.kill();

// ---------- variable HISTORIQUE_AGENT absente ----------
const r2 = await demarrer({ ...base0, HISTORIQUE_AGENT: path.join(tmp, 'absent') });
try {
  const e = json(await client(r2.base).get('/api/etat'));
  verifie('sans HISTORIQUE_AGENT : indisponible', e.chef.disponible === false && !!e.chef.indication && e.economies.ratio_chef_7j === null);
} catch (err) { echecs++; console.log('ÉCHEC exception', err); }
r2.p.kill();
verifie('le jeton n\'apparaît dans aucune sortie des serveurs', ![A, B, C, r2].some(x => x.sortie().includes(JETON)));
// Marqueur d'appel en cours : posé au début, retiré à la fin (deux fois sans erreur).
{
  const EC = await import('../lib/encours.mjs'), j2 = path.join(tmp, 'j-ec');
  const fin = EC.debut(j2, { travailleur: 'wx', modele: null, cmd: 'texte' });
  const pendant = EC.lister(j2);
  fin(); fin();
  verifie('encours : visible pendant l\'appel, retiré après', pendant.length === 1 && pendant[0].travailleur === 'wx' && EC.lister(j2).length === 0, pendant);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
