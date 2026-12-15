#!/usr/bin/env node
// nissya.mjs : l'orchestrateur reste le chef ; des modèles gratuits font les tranches.
// Aucune dépendance (Node >= 18). Mode d'emploi : README.md.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from './lib/decisions.mjs';
import * as H from './lib/hotes.mjs';
import * as F from './lib/filtres.mjs';
import * as J from './lib/json.mjs';
import * as P from './lib/pause.mjs';
import { modifierJson } from './lib/stockage.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
chargerEnv(path.join(ICI, '.env'));
const CONFIG = process.env.NISSYA_CONFIG || path.join(ICI, 'nissya.config.json');
const JOURNAL = process.env.NISSYA_JOURNAL || path.join(ICI, 'journal');
const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
H.fusionner(cfg, JOURNAL); // hôtes éphémères de journal/hotes.json (lib/hotes.mjs) : travailleurs « hote-<nom> », en dernier de leurs profils
const BRIEF = '.nissya-brief.md', RAPPORT = '.nissya-rapport.md';
const QUOTA = /rate.?limit|quota|\b429\b|too many requests|usage limit|limit reached|resource.?exhausted|insufficient.?(credit|balance|quota)/i;
// Où chercher le quota d'un agent : ses 10 dernières lignes utiles (ni vides ni de pile), 2 000 caractères au plus.
// Son travail (code, diff, journaux) peut citer « quota » ou « 429 » : seule l'erreur finale compte.
const finSortie = t => t.split(/\r?\n/).filter(l => l.trim() && !/^\s+at\s/.test(l)).slice(-10).join('\n').slice(-2000);
// Consigne courte en ASCII : passe sans souci par cmd.exe ; le vrai travail est dans le brief.
const CONSIGNE = 'Lis le fichier .nissya-brief.md du dossier courant et execute-le en entier. Respecte son perimetre. Termine par ton rapport dans .nissya-rapport.md.';
// Travailleur texte en ligne de commande : la demande est lue dans un dossier vide, la réponse écrite dans un fichier.
const DEMANDE = '.nissya-demande.md', REPONSE = '.nissya-reponse.md';
const CONSIGNE_TEXTE = `Lis ${DEMANDE} et reponds a la demande. Ecris ta reponse complete, et rien d'autre, dans ${REPONSE}. Ne lis ni ne modifie aucun autre fichier.`;
const REGLES = `

---
Règles de nissya (en plus du brief) :
- Travaille seulement dans ce dossier, sur les fichiers que le brief autorise.
- Pas de commit, pas de push, n'installe rien, ne supprime rien hors périmètre.
- N'ouvre et n'envoie aucun secret (.env, clés, identifiants).
- Si une décision de conception est nécessaire : ne décide pas. Écris « ## Décision requise » puis la question, puis, si tu en as, « Options : » et une ligne « - libellé » par option, le tout dans ${RAPPORT}, et arrête-toi.
- À la fin, écris dans ${RAPPORT} un rapport de 10 lignes maximum : fichiers modifiés, commandes lancées et résultat.
`;
const MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg' };
const log = (...a) => console.log('[nissya]', ...a);
class ErreurQuota extends Error { constructor(m, attente) { super(m); this.attente = attente; } } // attente : secondes (Retry-After) ou null
class ErreurTransitoire extends Error {} // HTTP 5xx : une reprise, puis on passe au suivant
const RESEAU = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_SOCKET']);

// ---------- utilitaires ----------
function chargerEnv(f) {
  if (!fs.existsSync(f)) return;
  for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}
// '-' : entrée standard.
const lireEntree = f => { try { return fs.readFileSync(f === '-' ? 0 : f, 'utf8'); } catch (e) { if (f === '-') return ''; throw e; } };
const nomEntree = f => f === '-' ? '(entrée standard)' : f;
const lire = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const jour = d => d.toLocaleDateString('sv-SE');
const queue = (t, n) => t.split(/\r?\n/).slice(-n).join('\n');
const tete = (t, n) => { const l = t.split(/\r?\n/); return l.slice(0, n).join('\n') + (l.length > n ? `\n… (${l.length - n} lignes de plus)` : ''); };
function fichierJournal(nom) {
  const d = new Date(), dir = path.join(JOURNAL, jour(d));
  purgerJournal();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${d.toLocaleTimeString('sv-SE').replace(/:/g, '')}-${nom}`);
}
// Sorties complètes : les dossiers journal/AAAA-MM-JJ de plus de journal_jours jours (30 par défaut, 0 : jamais)
// sont supprimés à chaque nouvelle sortie. journal.jsonl, cache/ et file/ ne sont pas touchés.
function purgerJournal() {
  const n = cfg.journal_jours ?? 30;
  if (!(n > 0)) return;
  const limite = jour(new Date(Date.now() - n * 864e5));
  let noms; try { noms = fs.readdirSync(JOURNAL); } catch { return; }
  for (const x of noms) if (/^\d{4}-\d{2}-\d{2}$/.test(x) && x < limite) try { fs.rmSync(path.join(JOURNAL, x), { recursive: true, force: true }); } catch {}
}
// Journal lu une fois, relu seulement si sa taille change (processus longs comme le tableau, écrits d'autres processus).
let JL = null, JT = -1;
function entrees() {
  const f = path.join(JOURNAL, 'journal.jsonl');
  let t = -1; try { t = fs.statSync(f).size; } catch {}
  if (JL && t === JT) return JL;
  JT = t;
  return JL = lire(f).split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
}
let allege = 0;
function noter(e) { return noterJ(e); }
function noterJ(e) {
  if (allege && e.resultat === 'ok') { e = { ...e, allege }; allege = 0; } // JSON compacté avant l'envoi au travailleur (lireCompacte)
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.appendFileSync(path.join(JOURNAL, 'journal.jsonl'), JSON.stringify({ quand: new Date().toISOString(), ...e }) + '\n');
}
const ETAT = () => path.join(JOURNAL, 'etat.json');
function lireEtat() { try { return JSON.parse(fs.readFileSync(ETAT(), 'utf8')); } catch { return {}; } }
// Compte : les entrées qui partagent un champ compte (plusieurs modèles d'un même fournisseur) partagent leurs limites.
// Sans compte, chaque entrée est son propre compte. Un ancien nom absent de la configuration reste seul.
const cpt = n => cfg.workers[n]?.compte || n;
const RE_COMPTE = /\b(day|daily|jour|month|mois)|credit|crédit|balance|neuron/i;
// Pause : pause_quota_min minutes, ou moins quand le fournisseur dit quand réessayer (Retry-After, en secondes).
// Un refus qui parle du jour, du mois ou du crédit vaut pour tout le compte ; les autres (un modèle saturé) pour l'entrée seule.
function pauser(nom, raison, attenteS) {
  const max = (cfg.pause_quota_min ?? 60) * 60000;
  const ms = attenteS > 0 ? Math.min(max, Math.max(5000, attenteS * 1000 + 1000)) : max;
  const noms = [nom, ...(RE_COMPTE.test(raison) ? Object.keys(cfg.workers).filter(n => n !== nom && cpt(n) === cpt(nom)) : [])];
  // Sous verrou : une pause de quota n'efface ni la pause globale (clé _pause) ni une écriture simultanée.
  modifierJson(ETAT(), {}, e => { for (const n of noms) e[n] = { jusqua: Date.now() + ms, raison: String(raison).slice(0, 200) }; });
  log(`${noms.join(', ')} : quota atteint, en pause ${ms < 120000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min'}`);
}
const trouver = c => spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { stdio: 'ignore' }).status === 0;
function etat(nom) {
  const w = cfg.workers[nom];
  if (!w) return 'inconnu';
  if (w.actif === false) return 'désactivé';
  if (w.cle && !process.env[w.cle]) return `clé ${w.cle} absente`;
  if (w.type === 'cli' && !trouver(w.cmd)) return `${w.cmd} non installé`;
  if (w.type !== 'cli' && !w.modele) return 'modèle à choisir';
  const manque = [...variables(w.base), ...Object.values(w.env || {}).flatMap(variables)].find(v => !process.env[v]);
  if (manque) return `variable ${manque} absente`;
  const e = lireEtat(), g = P.depuis(e);
  if (P.vise(g, nom)) return P.texte(g); // pause globale (nissya pause) : elle passe avant la pause de quota
  const p = e[nom];
  if (p && p.jusqua > Date.now()) return `pause quota jusqu'à ${new Date(p.jusqua).toLocaleTimeString('fr-FR')}`;
  return limite(nom) || 'ok';
}
// Pause globale (clé _pause de etat.json) : la pause en cours si elle vise l'un de ces travailleurs, ou si elle est générale quand noms est absent.
// Sous pause, agir et les travailleurs texte rendent le code 5, jamais 4 : le chef ne doit pas retomber sur un sous-agent payant.
const pauseDe = noms => { const g = P.depuis(lireEtat()); return g && (noms ? noms.some(n => P.vise(g, n)) : P.vise(g)) ? g : null; };
const MSG_PAUSE = g => `${P.texte(g)} : aucun appel (node nissya.mjs reprendre)`;
// Décision requise : une entrée dans la boîte journal/decisions.json et une notification ; rien n'attend (lib/decisions.mjs).
const decider = e => D.creer({ cfg, JOURNAL, ICI, log, lire, fichierJournal, executer, q }, e);
// Base d'API avec variables d'environnement : {CLOUDFLARE_ACCOUNT_ID} par exemple.
const RE_VAR = /\{([A-Z][A-Z0-9_]*)\}/g;
const variables = s => [...String(s || '').matchAll(RE_VAR)].map(m => m[1]);
const baseDe = (w, defaut = '') => (w.base || defaut).replace(RE_VAR, (_, v) => process.env[v] || '').replace(/\/$/, '');
// Limites estimées d'après le journal : fenêtres glissantes de 60 s (rpm, tpm) et 24 h (rpj, tpj).
// Une ligne « meilleur » résume les appels de ses agir, déjà notés : elle ne compte pas.
// Les appels de toutes les entrées du même compte s'additionnent.
function usage(nom) {
  const c = cpt(nom), now = Date.now(), mine = entrees().filter(e => cpt(e.travailleur) === c && e.cmd !== 'meilleur' && ['ok', 'echec', 'quota', 'decision'].includes(e.resultat));
  const f = ms => { const r = mine.filter(e => now - Date.parse(e.quand) < ms); return { r: r.length, t: r.reduce((s, e) => s + (e.jetons ? (e.jetons.entree || 0) + (e.jetons.sortie || 0) : 0), 0) }; };
  const m = f(60e3), j = f(864e5);
  return { rpm: m.r, tpm: m.t, rpj: j.r, tpj: j.t };
}
function limite(nom) {
  const L = cfg.workers[nom]?.limites;
  if (!L) return null;
  const u = usage(nom);
  for (const k of ['rpm', 'rpj', 'tpm', 'tpj']) if (L[k] != null && u[k] >= L[k]) return `limite ${k} atteinte (estimée)`;
  return null;
}
function reste(nom) {
  const L = cfg.workers[nom]?.limites;
  return L?.rpj != null ? Math.max(0, L.rpj - usage(nom).rpj) : null;
}
// Routage : sans --via, l'ordre du profil est corrigé par les réussites des routage_jours (30) derniers jours.
// score = (s + k·p) / (n + k), k = 4 ; a priori p = 0,9 − 0,3 × rang / (N − 1), d'après l'ordre de la config.
// Familles : agir (agir, banc agent) et texte (texte, resumer, relire, carte, video, lancer, banc) ; seuls ok et echec comptent.
// La ligne de résumé de meilleur ne compte pas : ses agir sont déjà notés.
const famille = e => e.cmd === 'agir' || (e.cmd === 'banc' && e.tache === 'agent') ? 'agir'
  : ['texte', 'resumer', 'relire', 'carte', 'video', 'lancer', 'banc'].includes(e.cmd) ? 'texte' : null;
function reussites(fam) {
  const depuis = Date.now() - (cfg.routage_jours ?? 30) * 864e5, r = {};
  for (const e of entrees()) {
    if ((e.resultat !== 'ok' && e.resultat !== 'echec') || famille(e) !== fam || !(Date.parse(e.quand) >= depuis)) continue;
    const x = r[e.travailleur] ||= { s: 0, n: 0 };
    x.n++; if (e.resultat === 'ok') x.s++;
  }
  return r;
}
const familleDe = profil => profil === 'agir' ? 'agir' : 'texte';
function router(noms, profil) {
  if (cfg.routage === 'ordre' || noms.length < 2) return noms;
  const r = reussites(familleDe(profil)), k = 4, N = noms.length;
  const score = (n, i) => { const x = r[n] || { s: 0, n: 0 }; return (x.s + k * (0.9 - 0.3 * i / (N - 1))) / (x.n + k); };
  return noms.map((n, i) => [n, i, score(n, i)]).sort((a, b) => b[2] - a[2] || a[1] - b[1]).map(x => x[0]);
}
// États durables (non configuré) : seulement comptés, sauf avec --via, pour ne pas allonger chaque sortie.
const DURABLE = /^(inconnu|désactivé|clé |variable |modèle à choisir)|non installé$/;
function liste(opts, profil) {
  const noms = opts.via ? opts.via.split(',') : router(cfg.profils[profil] || [], profil);
  const ok = [], sautes = [];
  let discrets = 0, absents = 0;
  for (const n of noms) {
    if (opts.discret && cfg.workers[n]?.entraine !== false) { discrets++; continue; }
    const s = etat(n);
    if (s === 'ok') ok.push(n); else if (!opts.via && DURABLE.test(s)) absents++; else sautes.push(`${n} (${s})`);
  }
  if (discrets) sautes.push(`${discrets} exclu(s) par --discret`);
  if (absents) sautes.push(`${absents} non configuré(s), voir statut`);
  if (sautes.length) log('sautés :', sautes.join(', '));
  return ok;
}

// ---------- travailleurs en ligne de commande (agents) ----------
const q = a => {
  if (/["%]/.test(a)) throw new Error(`argument refusé (contient " ou %) : ${a}`);
  return /[\s&|<>^()!;,]/.test(a) ? `"${a}"` : a;
};
function tuer(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else try { process.kill(-pid, 'SIGKILL'); } catch {}
}
// Variables propres à un agent (champ env) : {VAR} lue dans l'environnement ; goose attend GOOGLE_API_KEY, par exemple.
const envDe = w => Object.fromEntries(Object.entries(w.env || {}).map(([k, v]) => [k, String(v).replace(RE_VAR, (_, x) => process.env[x] || '')]));
// Groupes d'agents en cours : sous Unix chaque agent a son propre groupe ; si ce processus reçoit SIGTERM
// (course perdue de meilleur), il les tue avant de sortir pour ne laisser aucun orphelin.
const agentsVivants = new Set();
if (process.platform !== 'win32') process.on('SIGTERM', () => { for (const pid of agentsVivants) tuer(pid); process.exit(143); });
function executer(ligne, cwd, delaiS, sortie, plus = {}) {
  return new Promise(res => {
    const fd = fs.openSync(sortie, 'a');
    const p = spawn(ligne, { cwd, env: { ...process.env, ...plus, PWD: cwd }, shell: true, stdio: ['ignore', fd, fd], windowsHide: true, detached: process.platform !== 'win32' });
    let delai = false, fini = false;
    if (p.pid) agentsVivants.add(p.pid);
    const t = setTimeout(() => { delai = true; tuer(p.pid); }, delaiS * 1000);
    const fin = code => { if (fini) return; fini = true; agentsVivants.delete(p.pid); clearTimeout(t); fs.closeSync(fd); res(delai ? 124 : (code ?? 1)); };
    p.on('error', () => fin(127));
    p.on('close', fin);
  });
}
function ranger(dans, base) {
  for (const [f, s] of [[BRIEF, '.brief.md'], [RAPPORT, '.rapport.md']]) {
    const p = path.join(dans, f);
    if (fs.existsSync(p)) { fs.copyFileSync(p, base + s); fs.rmSync(p, { force: true }); }
  }
}
function finGit(dans) {
  const r = spawnSync('git', ['-C', dans, 'status', '--short'], { encoding: 'utf8' });
  if (r.status === 0) { const l = r.stdout.trim(); log(l ? `git status :\n${tete(l, 30)}` : 'git : aucun changement'); }
}
// Dossier temporaire vide, demande complète dans DEMANDE, réponse lue dans REPONSE (à défaut, sortie standard sans codes ANSI).
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
async function cliTexte(w, contenu, base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-texte-'));
  try {
    fs.writeFileSync(path.join(dir, DEMANDE), contenu);
    const ligne = [w.cmd, ...w.args.map(a => a.replace('{modele}', w.modele || '').replace('{consigne}', CONSIGNE_TEXTE))].map(q).join(' ');
    const sortie = base + '.sortie.txt', code = await executer(ligne, dir, w.delai || 300, sortie, envDe(w));
    const brut = lire(sortie), fin = finSortie(brut);
    if (code === 124) throw new Error(`délai dépassé (${w.delai || 300} s)`);
    if (code !== 0 && QUOTA.test(fin)) throw new ErreurQuota(queue(fin, 3), null);
    if (code !== 0) throw new Error(`code ${code} : ${queue(fin, 2).replace(ANSI, '').slice(0, 200)}`);
    const rep = (lire(path.join(dir, REPONSE)).trim() || brut.replace(ANSI, '').trim());
    if (!rep) throw new Error('réponse vide');
    return { t: rep, jetons: { entree: car4(contenu.length), sortie: car4(rep.length) } };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function agir(opts) {
  if (!opts.brief) throw new Error('--brief <fichier.md> obligatoire');
  const dans = path.resolve(opts.dans || '.');
  if (!fs.existsSync(dans) || !fs.statSync(dans).isDirectory()) throw new Error(`dossier introuvable : ${dans}`);
  const gp = pauseDe();
  if (gp) { log(MSG_PAUSE(gp)); return 5; }
  const travailleurs = liste(opts, 'agir').filter(n => cfg.workers[n].mode !== 'texte');
  if (!travailleurs.length) {
    const gv = pauseDe(opts.via ? opts.via.split(',') : cfg.profils.agir || []);
    if (gv) { log(MSG_PAUSE(gv)); return 5; }
    log("aucun travailleur disponible : utilise l'agent mecanique"); return 4;
  }
  const essais = Number(opts.essais || 2), delai = Number(opts.delai || 1200);
  const noter = e => noterJ({ ...e, cmd: opts.cmd || 'agir', ...(opts.tache ? { tache: opts.tache } : {}) }); // banc : cmd banc, tâche agent
  let brief = fs.readFileSync(opts.brief, 'utf8') + REGLES, i = 0, tentes = 0;
  while (tentes < essais && travailleurs.length) {
    const nom = travailleurs[i % travailleurs.length], w = cfg.workers[nom], base = fichierJournal(nom);
    const gl = pauseDe([nom]); // pause posée en cours de route : aucun nouvel appel (l'appel en cours s'est terminé)
    if (gl) {
      if (P.vise(gl)) { finGit(dans); log(MSG_PAUSE(gl)); return 5; }
      travailleurs.splice(travailleurs.indexOf(nom), 1); continue;
    }
    fs.writeFileSync(path.join(dans, BRIEF), brief);
    fs.rmSync(path.join(dans, RAPPORT), { force: true });
    const ligne = [w.cmd, ...w.args.map(a => a.replace('{modele}', w.modele || '').replace('{consigne}', CONSIGNE))].map(q).join(' ');
    log(`essai ${tentes + 1}/${essais} : ${nom}${w.modele ? ` (${w.modele})` : ''}…`);
    const t0 = Date.now(), code = await executer(ligne, dans, delai, base + '.txt', envDe(w));
    const sortie = lire(base + '.txt'), rapport = lire(path.join(dans, RAPPORT)), duree = Math.round((Date.now() - t0) / 1000);
    ranger(dans, base);
    const fin = finSortie(sortie);
    if (code !== 0 && QUOTA.test(fin)) {
      pauser(nom, queue(fin, 3));
      travailleurs.splice(travailleurs.indexOf(nom), 1);
      noter({ cmd: 'agir', travailleur: nom, resultat: 'quota', duree });
      continue;
    }
    tentes++;
    log(`${nom} : code ${code} en ${duree} s${code === 124 ? ' (délai dépassé)' : ''}`);
    if (rapport) console.log(tete(rapport, 40)); else if (sortie.trim()) console.log(queue(sortie, 15));
    if (D.demandeDecision(rapport)) { // l'agent s'est arrêté à sa question : elle est notée dans la boîte, rien n'attend
      noter({ cmd: 'agir', travailleur: nom, resultat: 'decision', duree, dans, journal: base + '.txt' });
      finGit(dans);
      if (opts.cmd) log('décision requise (banc) : ignorée'); // le banc n'a personne à qui poser une question
      else await decider({ cmd: 'agir', travailleur: nom, dans, opts, rapport, sortie: base + '.txt' });
      return 3;
    }
    let ok = code === 0;
    if (opts.critere) {
      const c = await executer(opts.critere, dans, Number(opts['delai-critere'] || 1800), base + '.critere.txt');
      const sc = lire(base + '.critere.txt');
      ok = c === 0;
      log(`critère : ${ok ? 'OK' : `échec (code ${c})`}`);
      if (!ok) {
        console.log(queue(sc, 15));
        brief += `\n\n## Tentative précédente (${nom}) : le critère a échoué\nCommande : ${opts.critere}\nFin de sortie :\n\`\`\`\n${queue(sc, 40)}\n\`\`\`\nReprends à partir de l'état actuel des fichiers et corrige.\n`;
      }
    }
    noter({ cmd: 'agir', travailleur: nom, resultat: ok ? 'ok' : 'echec', code, duree, dans, journal: base + '.txt' });
    if (ok) { finGit(dans); log(`journal : ${base}.txt`); return 0; }
    i++;
  }
  finGit(dans);
  log(travailleurs.length ? `échec après ${tentes} essai(s)` : 'plus aucun travailleur disponible (quotas)');
  return travailleurs.length ? 2 : pauseDe(opts.via ? opts.via.split(',') : cfg.profils.agir || []) ? 5 : 4;
}

// ---------- travailleurs par API (texte, vidéo) ----------
async function fetchDelai(url, init, s = 300) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), s * 1000);
  try { return await fetch(url, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}
function verifier(r, j) {
  if (r.ok) return;
  const m = `HTTP ${r.status} : ${(j && (j.error?.message || j.message || JSON.stringify(j))) || ''}`.slice(0, 300);
  if (r.status === 429 || QUOTA.test(m)) throw new ErreurQuota(m, /\b(day|daily|jour)/i.test(m) ? null : attenteDe(r));
  if (r.status >= 500 && r.status !== 501) throw new ErreurTransitoire(m);
  throw new Error(m);
}
function attenteDe(r) {
  const h = r.headers?.get('retry-after');
  if (!h) return null;
  if (Number.isFinite(Number(h))) return Number(h);
  const d = Date.parse(h);
  return isNaN(d) ? null : Math.max(0, (d - Date.now()) / 1000);
}
// Une seule reprise (cfg.reprise_ms, 2 s) sur un HTTP 5xx ou une coupure réseau passagère ; un serveur éteint n'est pas repris.
async function avecReprise(f) {
  try { return await f(); } catch (e) {
    if (!(e instanceof ErreurTransitoire || RESEAU.has(e.cause?.code))) throw e;
    await new Promise(r => setTimeout(r, cfg.reprise_ms ?? 2000));
    return f();
  }
}
const gemini = (w, parts) => avecReprise(() => geminiUne(w, parts));
const openai = (w, contenu) => avecReprise(() => openaiUne(w, contenu));
// ---------- API Files de Gemini : vidéo locale trop lourde pour la requête ----------
// Un fichier envoyé appartient au projet de la clé : un envoi par clé et par fichier (reconnu par ses octets), puis supprimé en fin de commande.
const televerses = new Map();
const attendreMs = ms => new Promise(r => setTimeout(r, ms));
const BASE_GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
async function televerser(w, f) {
  const base = baseDe(w, BASE_GEMINI), cle = process.env[w.cle], k = sha([base, cle, f.empreinte]);
  if (televerses.get(k)?.part) return televerses.get(k).part;
  const delai = cfg.video_delai_s ?? 600, h = { 'x-goog-api-key': cle };
  log(`${(f.taille / 1e6).toFixed(1)} Mo à envoyer par l'API Files (${f.chemin})`);
  // Session d'envoi à reprise ; les morceaux partent sans la clé : l'adresse de session suffit.
  const r = await fetchDelai(`${base.replace(/\/v1beta$/, '')}/upload/v1beta/files`, { method: 'POST',
    headers: { ...h, 'content-type': 'application/json', 'x-goog-upload-protocol': 'resumable', 'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(f.taille), 'x-goog-upload-header-content-type': f.mime },
    body: JSON.stringify({ file: { display_name: `nissya-${k.slice(0, 12)}` } }) }, delai);
  verifier(r, await r.json().catch(() => null));
  const url = r.headers.get('x-goog-upload-url');
  if (!url) throw new Error("API Files : pas d'adresse d'envoi");
  const gran = Number(r.headers.get('x-goog-upload-chunk-granularity')) || 8388608;
  const morceau = gran * Math.max(1, Math.floor((cfg.video_morceau ?? 33554432) / gran));
  const fd = fs.openSync(f.chemin, 'r');
  let info;
  try {
    for (let off = 0; off < f.taille; off += morceau) {
      const n = Math.min(morceau, f.taille - off), buf = Buffer.alloc(n), dernier = off + n >= f.taille;
      for (let lu = 0; lu < n;) { const m = fs.readSync(fd, buf, lu, n - lu, off + lu); if (!m) throw new Error('fichier modifié pendant l\'envoi'); lu += m; }
      const j = await avecReprise(async () => {
        const x = await fetchDelai(url, { method: 'POST', body: buf, headers: { 'x-goog-upload-offset': String(off), 'x-goog-upload-command': dernier ? 'upload, finalize' : 'upload' } }, delai);
        const y = await x.json().catch(() => null); verifier(x, y); return y;
      });
      if (dernier) info = j?.file;
    }
  } finally { fs.closeSync(fd); }
  if (!info?.name || !info.uri) throw new Error("API Files : réponse sans fichier");
  const e = { base, cle, name: info.name }; televerses.set(k, e);
  try {
    // Une vidéo reste PROCESSING le temps de son analyse : attendre ACTIVE.
    const t0 = Date.now(), max = cfg.video_attente_s ?? 600;
    while (info.state && info.state !== 'ACTIVE') {
      if (info.state === 'FAILED') throw new Error('API Files : traitement de la vidéo refusé');
      if (Date.now() - t0 > max * 1000) throw new Error(`API Files : vidéo encore en traitement après ${max} s`);
      await attendreMs(cfg.video_sonde_ms ?? 3000);
      const g = await fetchDelai(`${base}/${info.name}`, { headers: h }, 60);
      const j = await g.json().catch(() => null); verifier(g, j);
      info = { ...info, ...j };
    }
  } catch (err) { televerses.delete(k); await supprimerFichier(e); throw err; }
  return (e.part = { file_data: { mime_type: info.mimeType || f.mime, file_uri: info.uri } });
}
async function supprimerFichier(e) {
  try { await fetchDelai(`${e.base}/${e.name}`, { method: 'DELETE', headers: { 'x-goog-api-key': e.cle } }, 30); } catch {} // sinon l'API l'efface seule après 48 h
}
async function supprimerFichiers() {
  const tous = [...televerses.values()]; televerses.clear();
  for (const e of tous) await supprimerFichier(e);
}
async function geminiUne(w, parts0) {
  const parts = [];
  for (const p of parts0) parts.push(p.fichier ? await televerser(w, p.fichier) : p);
  const r = await fetchDelai(`${baseDe(w, 'https://generativelanguage.googleapis.com/v1beta')}/models/${w.modele}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env[w.cle] },
    body: JSON.stringify({ contents: [{ role: 'user', parts }] }) }, w.delai);
  const j = await r.json().catch(() => null); verifier(r, j);
  const t = j?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  if (!t) throw new Error(`réponse vide (${j?.candidates?.[0]?.finishReason || j?.promptFeedback?.blockReason || '?'})`);
  const u = j.usageMetadata;
  return { t, jetons: u ? { entree: u.promptTokenCount || 0, sortie: u.candidatesTokenCount || 0 } : null };
}
async function openaiUne(w, contenu) {
  const h = { 'content-type': 'application/json' };
  if (w.cle || w.jeton) h.authorization = `Bearer ${w.jeton || process.env[w.cle]}`; // jeton : clé d'un hôte éphémère, jamais dans l'environnement
  const r = await fetchDelai(baseDe(w) + '/chat/completions', { method: 'POST', headers: h,
    body: JSON.stringify({ model: w.modele, messages: [{ role: 'user', content: contenu }] }) }, w.delai);
  const j = await r.json().catch(() => null); verifier(r, j);
  const t = j?.choices?.[0]?.message?.content;
  if (!t) throw new Error('réponse vide');
  const u = j.usage;
  return { t, jetons: u ? { entree: u.prompt_tokens || 0, sortie: u.completion_tokens || 0 } : null };
}
// ---------- cache des réponses ----------
const sha = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fCache = cle => path.join(JOURNAL, 'cache', `${cle}.json`);
function lireCache(opts, cle) {
  if (opts['sans-cache']) return null;
  try {
    const c = JSON.parse(fs.readFileSync(fCache(cle), 'utf8'));
    return Date.now() - Date.parse(c.quand) < (cfg.cache_heures ?? 24) * 3600e3 ? c : null;
  } catch { return null; }
}
// Entrées plus vieilles que cache_heures (date du fichier) : supprimées à chaque nouvelle écriture.
function purgerCache() {
  const dir = path.join(JOURNAL, 'cache'), max = (cfg.cache_heures ?? 24) * 3600e3;
  let noms; try { noms = fs.readdirSync(dir); } catch { return; }
  for (const n of noms.filter(n => n.endsWith('.json'))) {
    const f = path.join(dir, n);
    try { if (Date.now() - fs.statSync(f).mtimeMs >= max) fs.rmSync(f, { force: true }); } catch {}
  }
}
const car4 = n => Math.ceil(n / 4);
// Affiche la réponse ; renvoie le nombre de caractères affichés.
function montrer(opts, nom, rep, base, complet) {
  if (opts.sortie) { fs.writeFileSync(opts.sortie, rep); log(`${nom} : réponse écrite dans ${opts.sortie}`); const a = complet ? rep : tete(rep, 20); console.log(a); return a.length; }
  const a = complet ? rep : tete(rep, 150); console.log(a);
  if (base) log(`${nom} · réponse complète : ${base}.txt`);
  return a.length;
}
// Tokens que le chef n'a pas lus : ce que le travailleur a traité moins ce qui est affiché.
const economie = (jetons, entree, rep, affiches) => Math.max(0, (jetons ? jetons.entree + jetons.sortie : car4(entree) + car4(rep.length)) - car4(affiches));
// cle : éléments distinctifs de la demande (le contenu des fichiers ou l'URL).
async function repondre(opts, profil, parts, brut, cmd, cle, complet) {
  const noms0 = opts.via ? opts.via.split(',') : (cfg.profils[profil] || []);
  const cleC = sha([cmd, noms0.filter(n => !cfg.workers[n]?.hote).map(n => `${n}:${cfg.workers[n]?.modele || ''}`), ...cle]), taille = brut ? brut.length : parts.reduce((n, p) => n + (p.text || '').length, 0);
  const c = lireCache(opts, cleC);
  if (c) {
    const a = montrer(opts, c.travailleur, c.reponse, null, complet);
    log(`${c.travailleur} · réponse en cache (${c.quand})`);
    noter({ cmd, travailleur: c.travailleur, modele: c.modele, resultat: 'cache', jetons: c.jetons, economise: economie(c.jetons, taille, c.reponse, a) });
    return 0;
  }
  const gp = pauseDe();
  if (gp) { log(MSG_PAUSE(gp)); return 5; } // le cache a été servi plus haut : seule une vraie demande est refusée
  const travailleurs = liste(opts, profil);
  for (const nom of travailleurs) {
    const w = cfg.workers[nom], t0 = Date.now(), base = fichierJournal(nom);
    if (pauseDe([nom])) { log(`${nom} sauté : en pause`); continue; }
    if (!brut && w.type !== 'gemini') { log(`${nom} sauté : ne lit pas les vidéos`); continue; }
    if (w.type === 'cli' && w.mode !== 'texte') { log(`${nom} sauté : agent, pas un travailleur texte`); continue; }
    if (brut && w.contexte && taille / 3.5 > w.contexte) { log(`${nom} sauté : contexte trop petit (${w.contexte} tokens)`); continue; }
    if (w.hote && !(await H.pret(JOURNAL, w, nom, log))) continue; // hôte éphémère : sondé avant usage, sauté s'il est injoignable
    try {
      const { t: rep, jetons } = w.type === 'gemini' ? await gemini(w, parts) : w.type === 'cli' ? await cliTexte(w, brut, base) : await openai(w, brut);
      if (w.hote) H.succes(JOURNAL, w.hote);
      fs.writeFileSync(base + '.txt', rep);
      purgerCache();
      fs.mkdirSync(path.join(JOURNAL, 'cache'), { recursive: true });
      fs.writeFileSync(fCache(cleC), JSON.stringify({ quand: new Date().toISOString(), travailleur: nom, modele: w.modele, reponse: rep, jetons }));
      const a = montrer(opts, nom, rep, base, complet);
      noter({ cmd, travailleur: nom, modele: w.modele, resultat: 'ok', duree: Math.round((Date.now() - t0) / 1000), journal: base + '.txt', jetons, economise: economie(jetons, taille, rep, a) });
      return 0;
    } catch (e) {
      const quota = e instanceof ErreurQuota, msg = e.cause?.code || e.message;
      if (quota) pauser(nom, msg, e.attente); else log(`${nom} : ${msg}`);
      if (w.hote && !quota) H.echec(JOURNAL, w.hote, log, nom);
      noter({ cmd, travailleur: nom, resultat: quota ? 'quota' : 'echec', erreur: String(msg).slice(0, 200) });
    }
  }
  log("aucun travailleur n'a répondu");
  const gf = pauseDe(noms0);
  if (gf) { log(MSG_PAUSE(gf)); return 5; }
  return 4;
}
// Texte trop long : 20 % du budget au début, 80 % à la fin, coupés en fin de ligne si possible
// (une ligne géante, journal JSON minifié par exemple, est coupée au caractère).
function couper(t, budget) {
  if (t.length <= budget) return t;
  const d = Math.floor(budget * 0.2), f = t.length - Math.floor(budget * 0.8);
  const nd = t.lastIndexOf('\n', d), nf = t.indexOf('\n', f);
  const a = nd > 0 ? nd : d, b = nf >= 0 && nf < t.length - 1 ? nf + 1 : f;
  const n = Math.max(1, t.slice(a, b).split('\n').length - 2);
  return `${t.slice(0, a)}\n[… ${n} lignes coupées …]\n${t.slice(b)}`;
}
const budget = () => cfg.max_caracteres || 400000;
// Entrée d'un travailleur : un JSON volumineux est compacté (lib/json.mjs) sauf avec --brut ; le gain est noté au journal (champ allege).
function lireCompacte(opts, f) {
  const t = lireEntree(f);
  if (opts.brut || t.length < 4000) return t;
  const j = J.compacter(t);
  if (!j) return t;
  const a = car4(t.length), b = car4(j.texte.length);
  log(`${nomEntree(f)} : JSON compacté, ~${a} → ~${b} jetons estimés (--brut : envoyé tel quel)`);
  allege += a - b;
  return `${J.LEGENDE}\n${j.texte}`;
}
// Demande de texte : la question suivie des fichiers (--fichier), refusée au-delà de max_caracteres. Sert aussi au relais manuel.
function demandeTexte(opts, question) {
  if (!question) throw new Error('question manquante');
  let contenu = question;
  for (const f of opts.fichier) contenu += `\n\n===== ${nomEntree(f)} =====\n` + lireCompacte(opts, f);
  if (contenu.length > budget()) throw new Error(`trop long (${contenu.length} caractères) : découpe`);
  return contenu;
}
function texte(opts, question) {
  const contenu = demandeTexte(opts, question);
  return repondre(opts, 'texte', [{ text: contenu }], contenu, 'texte', [question, contenu]);
}
const profilOu = (opts, p) => (opts.via || cfg.profils[p]) ? p : 'texte';
function resumer(opts, f, cmd = 'resumer') {
  if (!f) throw new Error('usage : resumer <fichier | -> [--consigne "…"] [--sortie f]');
  const consigne = `Résume ce journal ou cette sortie pour un chef qui ne lira pas l'original : état final, erreurs avec leurs lignes exactes, essais en échec, avertissements utiles. 15 lignes au plus.${opts.consigne ? `\nConsigne en plus : ${opts.consigne}` : ''}`;
  const contenu = `${consigne}\n\n===== ${nomEntree(f)} =====\n` + couper(lireCompacte(opts, f), budget() - consigne.length - 100);
  return repondre(opts, profilOu(opts, 'resumer'), [{ text: contenu }], contenu, cmd, [consigne, contenu]);
}
const git = (dans, ...a) => spawnSync('git', ['-C', dans, ...a], { encoding: 'utf8', maxBuffer: 256e6 });
// Fichier texte lisible de taille raisonnable ? (null : binaire ou trop gros)
function texteDe(f, max = 100e3) {
  try {
    const b = fs.readFileSync(f);
    return b.length > max || b.subarray(0, 8192).includes(0) ? null : b.toString('utf8');
  } catch { return null; }
}
function relire(opts) {
  const dans = path.resolve(opts.dans || '.'), d = git(dans, 'diff', opts.base || 'HEAD');
  if (d.status !== 0) throw new Error(`git diff a échoué : ${(d.stderr || '').trim().slice(0, 200)}`);
  let diff = d.stdout;
  for (const f of git(dans, 'ls-files', '-z', '--others', '--exclude-standard').stdout.split('\0').filter(Boolean)) { // -z : noms accentués non cités
    const t = texteDe(path.join(dans, f));
    diff += t == null ? `\n===== fichier non suivi (binaire ou gros) : ${f} =====\n` : `\n===== fichier non suivi : ${f} =====\n${t}\n`;
  }
  if (!diff.trim()) { log('rien à relire'); console.log('RAS'); return 0; }
  const consigne = 'Relis ce diff. Ne signale que les points douteux (bug probable, cas limite, sécurité, incohérence), un par ligne, au format « fichier:ligne — problème », 15 au plus. S\'il n\'y a rien, réponds seulement « RAS ».';
  const contenu = `${consigne}\n\n${couper(diff, budget() - consigne.length - 100)}`;
  return repondre(opts, profilOu(opts, 'relire'), [{ text: contenu }], contenu, 'relire', [consigne, diff]);
}
const EXCLUS = new Set(['.git', 'node_modules', 'target', 'dist', 'build', 'journal']);
function parcourir(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(e => EXCLUS.has(e.name) ? [] :
    e.isDirectory() ? parcourir(dir, path.posix.join(rel, e.name)) : e.isFile() ? [path.posix.join(rel, e.name)] : []);
}
function carte(opts, dossier) {
  if (!dossier) throw new Error('usage : carte <dossier> [--sortie f]');
  const dir = path.resolve(dossier);
  const g = git(dir, 'ls-files', '-z'), suivis = g.status === 0 ? g.stdout.split('\0').filter(Boolean) : [], fichiers = suivis.length ? suivis : parcourir(dir);
  const lus = [], noms = [];
  for (const f of fichiers) { const t = texteDe(path.join(dir, f)); if (t == null) { if (fs.existsSync(path.join(dir, f)) && fs.statSync(path.join(dir, f)).size > 100e3) noms.push(f); } else lus.push([f, t]); }
  const consigne = 'Dresse la carte de ce projet en 200 lignes au plus : son but, comment le compiler et le tester, le rôle de chaque fichier en une ligne, les fonctions clés.';
  const fmt = n => lus.map(([f, t]) => `===== ${f} =====\n${tete(t, n)}`).join('\n\n') + (noms.length ? `\n\nFichiers trop gros, non lus : ${noms.join(', ')}` : '');
  let contenu = '';
  for (const n of [Infinity, 120, 60, 30, 10]) { contenu = `${consigne}\n\n${fmt(n)}`; if (contenu.length <= budget()) break; }
  contenu = couper(contenu, budget());
  return repondre(opts, profilOu(opts, 'carte'), [{ text: contenu }], contenu, 'carte', [consigne, contenu], true);
}
function brief(opts, pos) {
  if (pos[0] !== 'nouveau') throw new Error('usage : brief nouveau [code|doc|essais] [--sortie f]');
  const type = pos[1] || 'code', but = { code: 'Écrire ou corriger le code décrit ci-dessous.', doc: 'Écrire ou mettre à jour la documentation décrite ci-dessous.', essais: 'Écrire les essais décrits ci-dessous.' }[type];
  if (!but) throw new Error('type inconnu : code, doc ou essais');
  const f = opts.sortie || 'brief.md';
  if (fs.existsSync(f)) throw new Error(`${f} existe déjà : rien écrasé`);
  fs.writeFileSync(f, `# Brief (${type})\n\n## But\n${but}\n\n## Fichiers autorisés\n- \n\n## Critère de réussite\n- Commande : \n- Résultat attendu : \n\n## Interdits\n- Toucher à d'autres fichiers ; commit ; push ; installer quoi que ce soit.\n\n## Contexte\n- \n- \n- \n`);
  log(`brief écrit : ${f}`);
  return 0;
}
// Empreinte en flux : le fichier peut peser 2 Go.
async function empreinteFichier(f) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(f)) h.update(c);
  return h.digest('hex');
}
// Jusqu'à video_en_ligne octets (18 Mo) : dans la requête. Au-delà, jusqu'à video_max (2 Go) : API Files, envoyée au premier travailleur Gemini qui la lit.
async function video(opts, src, question) {
  if (!src || !question) throw new Error('usage : video <url YouTube publique | fichier> "question"');
  let part, id = src;
  if (/^https?:\/\//.test(src)) part = { file_data: { file_uri: src } };
  else {
    const taille = fs.statSync(src).size, mime = MIME[path.extname(src).toLowerCase()] || 'application/octet-stream';
    if (taille > (cfg.video_max ?? 2e9)) throw new Error(`fichier de ${(taille / 1e6).toFixed(0)} Mo : au plus ${((cfg.video_max ?? 2e9) / 1e6).toFixed(0)} Mo par l'API Files (découpe ou compresse la vidéo)`);
    if (taille > (cfg.video_en_ligne ?? 18e6)) {
      id = await empreinteFichier(src);
      part = { fichier: { chemin: path.resolve(src), mime, taille, empreinte: id } };
    } else {
      const b = fs.readFileSync(src);
      part = { inline_data: { mime_type: mime, data: b.toString('base64') } };
      id = crypto.createHash('sha256').update(b).digest('hex');
    }
  }
  try { return await repondre(opts, 'video', [part, { text: question }], null, 'video', [question, id]); }
  finally { await supprimerFichiers(); }
}

// ---------- statut, journal ----------
// Largeur de la colonne des noms : le plus long nom de la configuration.
const larg = () => Math.max(11, ...Object.keys(cfg.workers).map(n => n.length));
async function statut() {
  const gs = P.depuis(lireEtat()), att = D.enAttente(JOURNAL).length;
  if (gs) console.log(`${P.texte(gs)} (node nissya.mjs reprendre)`);
  if (att) console.log(`${att} décision(s) en attente (node nissya.mjs decisions)`);
  console.log('Travailleurs (ordre de priorité : voir les profils) :');
  const L = larg(), fam = { agir: reussites('agir'), texte: reussites('texte') };
  for (const [nom, w] of Object.entries(cfg.workers)) {
    const s = etat(nom), r = reste(nom), ag = w.type === 'cli' && w.mode !== 'texte', m = fam[ag ? 'agir' : 'texte'][nom];
    console.log(`  ${nom.padEnd(L)} ${(ag ? 'agent' : 'texte').padEnd(6)} ${s.padEnd(30)} ${(w.modele || '').padEnd(24)}${m ? ` réussite ${m.s}/${m.n}` : ''}${r != null ? ` reste ~${r}/jour (rpj${w.compte ? `, compte ${w.compte}` : ''})` : ''}`);
  }
  const routage = cfg.routage === 'ordre' ? 'ordre de la config' : `config corrigée par les réussites des ${cfg.routage_jours ?? 30} derniers jours`;
  for (const [p, l] of Object.entries(cfg.profils)) console.log(`  profil ${p.padEnd(7)}: ${router(l, p).join(' > ')}`);
  console.log(`  ordre des profils : ${routage}`);
  return 0;
}
// Un appel à un travailleur texte, quel que soit son type (sonder, banc).
const appeler = (nom, w, texte) => w.type === 'gemini' ? gemini(w, [{ text: texte }]) : w.type === 'cli' ? cliTexte(w, texte, fichierJournal(nom)) : openai(w, texte);
// Une question neutre à chaque travailleur texte configuré, en parallèle et sans cache : valide les clés d'un coup.
const SONDE = 'Réponds seulement : ok';
const secondes = s => `${s.toFixed(1).replace('.', ',')} s`;
async function sonder(opts) {
  const textes = Object.keys(cfg.workers).filter(n => cfg.workers[n].type !== 'cli' || cfg.workers[n].mode === 'texte');
  const noms = opts.via ? opts.via.split(',') : textes.filter(n => cfg.workers[n].actif !== false);
  const desactives = opts.via ? 0 : textes.length - noms.length, delai = Number(opts.delai || 60);
  log(`sonde ${noms.length} travailleur(s) texte : question neutre, sans cache${desactives ? ` (${desactives} désactivé(s) exclu(s))` : ''}…`);
  const lignes = await Promise.all(noms.map(async nom => {
    const w = cfg.workers[nom];
    if (w?.type === 'cli' && w.mode !== 'texte') return [nom, 'sauté', 'agent : non sondé (voir statut)'];
    const s = etat(nom);
    if (s !== 'ok') return [nom, 'sauté', s];
    const t0 = Date.now();
    try {
      const { jetons } = await appeler(nom, { ...w, delai }, SONDE);
      const d = (Date.now() - t0) / 1000;
      noter({ cmd: 'sonder', travailleur: nom, modele: w.modele, resultat: 'ok', duree: Math.round(d), jetons });
      return [nom, 'ok', `${secondes(d)}  ${w.modele}`];
    } catch (e) {
      const d = (Date.now() - t0) / 1000, quota = e instanceof ErreurQuota;
      const msg = String(e.name === 'AbortError' ? `délai de ${delai} s dépassé` : e.cause?.code || e.message);
      if (quota) pauser(nom, msg, e.attente);
      noter({ cmd: 'sonder', travailleur: nom, modele: w.modele, resultat: quota ? 'quota' : 'echec', duree: Math.round(d), erreur: msg.slice(0, 200) });
      return [nom, quota ? 'quota' : 'erreur', `${secondes(d)}  ${msg.slice(0, 120)}`];
    }
  }));
  for (const [nom, r, x] of lignes) console.log(`  ${nom.padEnd(larg())} ${r.padEnd(7)} ${x}`);
  const ok = lignes.filter(l => l[1] === 'ok').length, sondes = lignes.filter(l => l[1] !== 'sauté').length;
  log(`${ok}/${sondes} ok${sondes < lignes.length ? `, ${lignes.length - sondes} non sondé(s)` : ''}`);
  return !sondes ? 4 : ok === sondes ? 0 : 1;
}
// lancer : exécute une commande (shell, dossier courant), garde toute sa sortie, n'en montre que l'essentiel.
const RE_ERREUR = /error|erreur|fail|échec|panic|exception|traceback|assert|✗|✖|not ok/i;
function lignesErreur(l, max = 20) {
  const r = [];
  l.forEach((t, i) => {
    if (!RE_ERREUR.test(t)) return;
    const p = r.at(-1);
    if (p && p.t === t && p.fin === i - 1) { p.fin = i; p.n++; } else r.push({ i: i + 1, t, fin: i, n: 1 });
  });
  const fmt = e => `${e.i}: ${e.t.length > 200 ? e.t.slice(0, 200) + '…' : e.t}${e.n > 1 ? ` (x${e.n})` : ''}`;
  return [...r.slice(0, max).map(fmt), ...(r.length > max ? [`… ${r.length - max} autre(s) ligne(s) d'erreur`] : [])];
}
async function lancer(opts, commande) {
  if (!commande.length) throw new Error('usage : lancer [--delai s] [--lignes n] [--resumer] [--brut] -- <commande…>');
  // Un seul argument : une ligne de shell (le crochet passe ainsi la commande). Plusieurs : chaque argument est protégé
  // (Unix : guillemets simples dès qu'un caractère du shell apparaît ; Windows : guillemets doubles autour d'un espace ou d'un caractère spécial de cmd).
  const ligne = commande.length === 1 ? commande[0] : commande.map(a => process.platform === 'win32' ? (/[\s&|<>^()]/.test(a) && !a.includes('"') ? `"${a}"` : a) : (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' '), max = Number(opts.lignes || 40), delai = Number(opts.delai || 1800);
  const b = fichierJournal('lancer'), t0 = Date.now(), fam = opts.brut ? null : F.famille(ligne);
  let f = b + '.txt'; for (let k = 2; fs.existsSync(f); k++) f = `${b}-${k}.txt`; // deux lancements dans la même seconde ne partagent pas leur sortie
  // git en anglais : les filtres de lib/filtres.mjs lisent sa forme anglaise.
  const code = await executer(ligne, process.cwd(), delai, f, fam?.startsWith('git-') ? { LC_ALL: 'C' } : {});
  const d = (Date.now() - t0) / 1000, sortie = lire(f);
  const l = sortie.split(/\r?\n/); if (l.at(-1) === '') l.pop();
  console.log(`code ${code}, ${secondes(d)}, ${l.length} lignes, sortie complète : ${f}`);
  let affiche = '', resume = false;
  const dire = t => { console.log(t); affiche += t + '\n'; };
  // Filtre de la famille de la commande (lib/filtres.mjs) ou JSON compacté (lib/json.mjs) ; --brut : sortie entière, rien de filtré.
  const filtre = !opts.brut && !opts.resumer ? F.appliquer(fam, sortie, max) : null;
  if (opts.brut) { if (l.length) dire(l.join('\n')); }
  else if (filtre) {
    dire(F.rendu(filtre, f, sortie.length));
  } else if (l.length <= max) { if (l.length) dire(l.join('\n')); }
  else {
    if (opts.resumer) {
      const av = process.stdout.write, tampon = [];
      process.stdout.write = (c, ...a) => { tampon.push(String(c)); return true; };
      let rc; try { rc = await resumer({ ...opts, sortie: undefined }, f, 'lancer'); } finally { process.stdout.write = av; }
      if (rc === 0) {
        resume = true;
        dire(tampon.join('').replace(/^\[nissya\].*\n/gm, '').trim());
      }
    }
    if (!resume) { const e = lignesErreur(l); if (e.length) dire('erreurs :\n' + e.join('\n')); }
    dire(`${Math.min(15, l.length)} dernières lignes :\n` + l.slice(-15).join('\n'));
  }
  // Avec un résumé, la ligne « lancer » est celle de l'appel au travailleur (limites, jetons) ; sinon une ligne locale.
  // --crochet : lancé par le crochet de l'agent (lib/crochet.mjs) ; ses économies se comptent à part.
  if (!resume) noter({ cmd: opts.crochet ? 'crochet' : 'lancer', travailleur: 'local', resultat: 'ok', code, duree: Math.round(d), journal: f, famille: opts.brut ? 'brut' : filtre ? filtre.famille : 'autre', economise: Math.max(0, car4(sortie.length) - car4(affiche.length)) });
  return code;
}
function journal(n) {
  const l = entrees().filter(e => e.quand);
  for (const e of l.slice(-n)) console.log(`${new Date(e.quand).toLocaleString('sv-SE').slice(0, 16)}  ${String(e.cmd).padEnd(6)} ${String(e.travailleur).padEnd(larg())} ${e.resultat}${e.duree != null ? ` ${e.duree} s` : ''}`);
  const auj = jour(new Date()), compte = {};
  for (const e of l) if (jour(new Date(e.quand)) === auj) compte[e.travailleur] = (compte[e.travailleur] || 0) + 1;
  const eco = l.filter(e => jour(new Date(e.quand)) === auj).reduce((t, e) => t + (e.economise > 0 ? e.economise : 0), 0);
  console.log("aujourd'hui :", Object.entries(compte).map(([k, v]) => `${k} ${v}`).join(', ') || 'rien', eco ? `· ~${eco} jetons épargnés au chef` : '');
  return 0;
}

function competence(dossier) {
  if (!dossier) throw new Error("usage : competence <dossier des compétences de l'agent> (voir README.md)");
  const dest = path.join(dossier.replace(/^~(?=$|[\\/])/, os.homedir()), 'deleguer');
  fs.mkdirSync(dest, { recursive: true });
  const texte = lire(path.join(ICI, 'skill', 'deleguer', 'SKILL.md')).replaceAll('<NISSYA>', ICI.replace(/\\/g, '/'));
  fs.writeFileSync(path.join(dest, 'SKILL.md'), texte);
  log(`compétence installée : ${path.join(dest, 'SKILL.md')}`);
  return 0;
}

const AIDE = `nissya : délégation à des modèles gratuits (voir README.md)
  statut                                     qui est disponible
  sonder [--via a,b] [--delai 60]            une question neutre à chaque travailleur texte : valide les clés
  banc [--via a,b] [--taches t1,t2] [--agents] [--delai s]   tâches vérifiées localement (calcul, json, code, erreur, relecture ; agents : agir)
  agir --brief b.md [--dans dossier] [--critere "cmd"] [--essais 2] [--via a,b] [--delai s]
  texte "question" [--fichier f|-]... [--sortie f] [--via a,b]
  video <url YouTube publique | fichier> "question"
  resumer <fichier|-> [--consigne "…"] [--sortie f]   résumé d'un journal ou d'une sortie longue
  lancer [--delai s] [--lignes n] [--resumer] [--brut] -- <commande…>   exécute, garde la sortie, filtre selon la commande (tests, builds, git, listings, JSON) ; --brut : sortie entière
  crochet installer | retirer | etat ["commande"] --reglages <fichier>   crochet PreToolUse : tests, builds, linters et installations passent par lancer ; fichier de réglages de l'agent (ou REGLAGES_AGENT, .env)
  relire [--dans dossier] [--base ref]       relecture du diff (RAS si rien)
  carte <dossier> [--sortie f]               carte du projet (200 lignes au plus)
  manuel "tâche" [--fichier f|-]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f] | manuel --reprendre | manuel --stdin   relais par le presse-papiers : tu colles le prompt dans le chat de ton choix et tu copies la réponse (rien d'automatisé)
  hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n] | hote retirer <nom> | hote etat   hôte GPU éphémère (point d'accès compatible OpenAI, scripts/hote-cellule.sh), en dernier des profils texte, resumer et carte
  brief nouveau [code|doc|essais] [--sortie f]   gabarit de brief (brief.md, sans écraser)
  meilleur --brief b.md --dans dépôt --critere "cmd" [--via a,b,c] [--n 3]   N agents en parallèle, le premier qui passe gagne
  file ajouter <commande nissya…> | file executer | file etat | file relancer <id>   file d'attente
  pause [--duree 2h] [--via a,b] | reprendre suspend ou rétablit les appels aux travailleurs (code 5 pendant la pause)
  decisions [--tout] | decisions clore <id>  décisions en attente : un agent s'est arrêté à sa question
  repondre <id> <choix|texte> [--attendre]   relance l'agent avec la réponse (reprise de sa session si possible)
  reveiller [--encore] [--dans dossier]      ouvre l'agent de pilotage s'il y a des décisions (REVEIL_COMMANDE, .env)
  tableau [--port 4321]                      tableau de bord local (127.0.0.1) ; écritures avec TABLEAU_JETON
  options : --discret (travailleurs qui n'entraînent pas sur tes données), --sans-cache (ignore le cache)
  aide                                       cette aide
  journal [n]                                dernières délégations
  competence <dossier>                       installe la compétence « deleguer » dans ce dossier
Codes de sortie : 0 ok, 1 erreur, 2 échec du critère, 3 décision requise, 4 aucun travailleur, 5 pause globale (attendre reprendre).`;
// Options sans valeur.
const DRAPEAUX = new Set(['brut', 'discret', 'sans-cache', 'resumer', 'agents', 'crochet', 'attendre', 'tout', 'encore', 'reprendre', 'stdin']);
const OPTIONS = new Set(['brief', 'dans', 'critere', 'essais', 'delai', 'delai-critere', 'via', 'fichier', 'sortie', 'base', 'consigne', 'n', 'port', 'lignes', 'taches', 'reglages', 'duree', 'cle', 'modele', 'contexte', 'attendre', 'site', 'verifier']);
async function main() {
  let [cmd, ...r] = process.argv.slice(2), commande = [];
  if (cmd === 'lancer') { const i = r.indexOf('--'); if (i >= 0) { commande = r.slice(i + 1); r = r.slice(0, i); } }
  if (['aide', 'help', '--help', '-h'].includes(cmd)) { console.log(AIDE); return 0; }
  const opts = { fichier: [] }, pos = [];
  // file ajouter : la commande mise en file garde ses options (et son « -- ») ; elles seront lues à son exécution.
  if (cmd === 'file' && r[0] === 'ajouter') { pos.push(...r); r = []; }
  for (let i = 0; i < r.length; i++) {
    if (!r[i].startsWith('--')) { pos.push(r[i]); continue; }
    const k = r[i].slice(2);
    if (DRAPEAUX.has(k) && !(k === 'attendre' && cmd === 'manuel')) opts[k] = true; // manuel : --attendre prend un nombre de secondes
    else if (!OPTIONS.has(k)) throw new Error(`option inconnue --${k} (node nissya.mjs aide)`);
    else if (r[i + 1] === undefined) throw new Error(`--${k} attend une valeur`);
    else if (k === 'fichier') opts.fichier.push(r[++i]);
    else opts[k] = r[++i];
  }
  // Nombres : « --delai 30s » donnerait NaN, et un délai NaN tue la commande aussitôt.
  for (const k of ['essais', 'delai', 'delai-critere', 'lignes', 'n']) if (opts[k] !== undefined && !(Number(opts[k]) > 0)) throw new Error(`--${k} attend un nombre positif (reçu : ${opts[k]})`);
  // Modules de lib/ : chacun exporte par défaut async (cmd, pos, opts, ctx) => code de sortie.
  const module = { tableau: 'tableau', file: 'file', meilleur: 'file', banc: 'banc', crochet: 'crochet', manuel: 'manuel', hote: 'hotes', pause: 'pilotage', reprendre: 'pilotage', decisions: 'pilotage', repondre: 'pilotage', reveiller: 'pilotage' }[cmd];
  if (module) {
    const ctx = { cfg, CONFIG, JOURNAL, ICI, log, lire, jour, tete, queue, noter, fichierJournal, lireEtat, etat, pauser, appeler, agir, router, ErreurQuota, demandeTexte, montrer, executer, pauseDe, MSG_PAUSE };
    return (await import(`./lib/${module}.mjs`)).default(cmd, pos, opts, ctx);
  }
  switch (cmd) {
    case 'statut': return statut();
    case 'sonder': return sonder(opts);
    case 'agir': return agir(opts);
    case 'texte': return texte(opts, pos.join(' '));
    case 'resumer': return resumer(opts, pos[0]);
    case 'relire': return relire(opts);
    case 'carte': return carte(opts, pos[0]);
    case 'brief': return brief(opts, pos);
    case 'video': return video(opts, pos[0], pos.slice(1).join(' '));
    case 'lancer': return lancer(opts, commande);
    case 'journal': return journal(Number(pos[0]) || 10);
    case 'competence': return competence(pos[0]);
    default: console.log(AIDE); return cmd ? 1 : 0;
  }
}
main().then(c => { process.exitCode = c ?? 0; }, e => { log('erreur :', e.message); process.exitCode = 1; });
