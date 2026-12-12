// Essai du tableau : node test/essai-tableau.mjs (données factices, aucune ressource réelle).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-tableau-'));
const journal = path.join(tmp, 'journal'), hist = path.join(tmp, 'hist');
fs.mkdirSync(path.join(journal, 'j1'), { recursive: true });
fs.mkdirSync(path.join(hist, 'projet-a'), { recursive: true });
fs.mkdirSync(path.join(hist, 'projet-b'), { recursive: true });
const sortie1 = path.join(journal, 'j1', 'a.txt'), dehors = path.join(tmp, 'dehors.txt');
fs.writeFileSync(sortie1, 'sortie factice'); fs.writeFileSync(dehors, 'hors journal');
const t = min => new Date(Date.now() - min * 60000).toISOString();
const jr = n => new Date(Date.now() - n * 86400000).toISOString();
const L = [
  { quand: jr(10), cmd: 'texte', travailleur: 'w1', resultat: 'ok', economise: 40 },
  { quand: jr(10), cmd: 'meilleur', travailleur: 'w1', resultat: 'ok', economise: 500 }, // résumé : exclu des économies
  { quand: jr(10), cmd: 'texte', travailleur: 'w1', resultat: 'ok', economise: -9 }, // jamais négatif
  { quand: jr(40), cmd: 'resumer', travailleur: 'w2', resultat: 'ok', economise: 3 },
  { quand: t(30), cmd: 'texte', travailleur: 'w1', resultat: 'ok', duree: 2, jetons: { entree: 100, sortie: 50 }, economise: 120 },
  { quand: t(25), cmd: 'meilleur', travailleur: 'w1', resultat: 'ok', jetons: { entree: 999, sortie: 0 } }, // résumé : non compté
  { quand: t(20), cmd: 'texte', travailleur: 'w1', resultat: 'ok', duree: 4, jetons: { entree: 10, sortie: 5 }, economise: 5 },
  { quand: t(15), cmd: 'texte', travailleur: 'w1', resultat: 'cache', economise: 7 },
  { quand: t(10), cmd: 'agir', travailleur: 'w2', resultat: 'decision', dans: '/x/depot', journal: sortie1 },
  { quand: t(5), cmd: 'agir', travailleur: 'w2', resultat: 'echec', dans: '/y/autre', journal: path.join(journal, '2020-01-01', 'purgee.txt') },
];
fs.writeFileSync(path.join(journal, 'journal.jsonl'), L.map(x => JSON.stringify(x)).join('\n') + '\n');
fs.writeFileSync(path.join(journal, 'etat.json'), JSON.stringify({ w2: { jusqua: Date.now() + 600000, raison: 'quota' } }));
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
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: journal, HISTORIQUE_AGENT: hist };
const lancer = e => spawn(process.execPath, [NISSYA, 'tableau', '--port', '0'], { env: e });
const demarrer = e => new Promise((ok, ko) => {
  const p = lancer(e); let out = '';
  const fin = setTimeout(() => ko(new Error('pas d\'URL : ' + out)), 15000);
  const lit = d => { out += d; const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//); if (m) { clearTimeout(fin); ok({ p, base: m[0] }); } };
  p.stdout.on('data', lit); p.stderr.on('data', lit);
});
const get = async url => { const r = await fetch(url); return { code: r.status, texte: await r.text() }; };
// fetch ne laisse pas changer l'en-tête Host : node:http le permet.
const getHote = (url, hote) => new Promise(res => { const u = new URL(url);
  http.get({ host: u.hostname, port: u.port, path: u.pathname, headers: { host: hote } }, r => { r.resume(); res(r.statusCode); }).on('error', () => res(0)); });

const { p, base } = await demarrer(env);
try {
  const e = JSON.parse((await get(base + 'api/etat')).texte);
  const w1 = e.fournisseurs.find(f => f.nom === 'w1'), w2 = e.fournisseurs.find(f => f.nom === 'w2');
  verifie('jour de w1 : 3 appels, 2 ok, 1 cache', w1.jour.appels === 3 && w1.jour.ok === 2 && w1.jour.cache === 1, w1.jour);
  verifie('jetons et durée moyenne de w1', w1.jour.entree === 110 && w1.jour.sortie === 55 && w1.jour.duree_moy === 3, w1.jour);
  verifie('restant w1 (rpj 10-2, tpj 1000-165)', w1.restant.rpj === 8 && w1.restant.tpj === 835, w1.restant);
  verifie('restant nul sans limite', w2.restant.rpj === null && w2.restant.tpj === null);
  verifie('pause de w2 visible', w2.pause && w2.pause.raison === 'quota' && /pause/.test(w2.etat), w2);
  verifie('décision en attente avec lien', e.decisions.length === 1 && e.decisions[0].dans === '/x/depot' && e.decisions[0].lien.startsWith('/journal?f='), e.decisions);
  verifie('dernières : plus récente d\'abord', e.dernieres.length === 10 && e.dernieres[0].resultat === 'echec', e.dernieres.map(x => x.resultat));
  verifie('dernières : sortie purgée sans lien, sortie présente avec lien', e.dernieres[0].lien === null && e.dernieres[1].lien?.startsWith('/journal?f='), e.dernieres.map(x => x.lien));
  verifie('hôte étranger refusé (rebond DNS)', (await getHote(base + 'api/etat', 'exemple.invalid')) === 403 && (await getHote(base + 'api/etat', 'localhost')) === 200);
  verifie('économies 132', e.economise.total === 675 && e.economise.jour <= 132 && e.economise.semaine === 132, e.economise);
  const ec = e.economies;
  verifie('économies : jour, 7 j, 30 j, total (sans meilleur, sans négatif)', ec.sept_jours === 132 && ec.trente_jours === 172 && ec.total === 175 && ec.jour <= 132 && ec.jour >= 0, ec);
  verifie('économies par commande', ec.par_commande.texte === 172 && ec.par_commande.resumer === 3 && !('meilleur' in ec.par_commande), ec.par_commande);
  verifie('économies par travailleur (triés)', JSON.stringify(ec.par_travailleur) === JSON.stringify([{ nom: 'w1', jetons: 172 }, { nom: 'w2', jetons: 3 }]), ec.par_travailleur);
  verifie('ratio orchestrateur 7 j (132 / 63)', ec.ratio_chef_7j === 2.095, ec.ratio_chef_7j);
  const auj = e.activite.at(-1);
  verifie('activité : 14 jours, aujourd\'hui sans la ligne meilleur', e.activite.length === 14 && auj.ok === 2 && auj.cache === 1 && auj.echec === 1 && auj.decision === 1 && auj.economise === 132, e.activite.at(-1));
  const s = k => e.chef.par_jour.reduce((a, x) => a + x[k], 0);
  verifie('orchestrateur disponible', e.chef.disponible === true, e.chef);
  verifie('doublons d\'id comptés une fois', s('entree') === 30 && s('sortie') === 30 && s('cache_lecture') === 300 && s('cache_creation') === 3, e.chef.par_jour);
  verifie('par projet', e.chef.par_projet.length === 2 && e.chef.par_projet.find(x => x.nom === 'projet-a').sortie === 27, e.chef.par_projet);
  verifie('par modèle', e.chef.par_modele.length === 2 && e.chef.par_modele.find(x => x.nom === 'm2').sortie === 7, e.chef.par_modele);
  const page = await get(base);
  verifie('page servie en 200', page.code === 200 && /<html/.test(page.texte) && /Orchestrateur/.test(page.texte) && /Fournisseurs/.test(page.texte) && !/<script src|<link[^>]+href="http/.test(page.texte));
  verifie('journal hors dossier refusé (403)', (await get(base + 'journal?f=' + encodeURIComponent(dehors))).code === 403);
  verifie('journal valide servi', await get(base + 'journal?f=' + encodeURIComponent(sortie1)).then(r => r.code === 200 && r.texte === 'sortie factice'));
  verifie('traversée de chemin refusée', (await get(base + 'journal?f=' + encodeURIComponent(path.join(journal, '..', 'dehors.txt')))).code === 403);
} catch (err) { echecs++; console.log('ÉCHEC exception', err); }
p.kill();
// Variable absente : indisponible.
const sans = { ...env }; delete sans.HISTORIQUE_AGENT;
const r2 = await demarrer(sans);
try { const e = JSON.parse((await get(r2.base + 'api/etat')).texte); verifie('sans HISTORIQUE_AGENT : indisponible', e.chef.disponible === false && !!e.chef.indication && e.economies.ratio_chef_7j === null); }
catch (err) { echecs++; console.log('ÉCHEC exception', err); }
r2.p.kill();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
