#!/usr/bin/env node
// nissya.mjs : l'orchestrateur reste le chef ; des modèles gratuits font les tranches.
// Aucune dépendance (Node >= 18). Mode d'emploi : README.md.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
chargerEnv(path.join(ICI, '.env'));
const CONFIG = process.env.NISSYA_CONFIG || path.join(ICI, 'nissya.config.json');
const JOURNAL = process.env.NISSYA_JOURNAL || path.join(ICI, 'journal');
const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
const BRIEF = '.nissya-brief.md', RAPPORT = '.nissya-rapport.md';
const QUOTA = /rate.?limit|quota|\b429\b|too many requests|usage limit|limit reached|resource.?exhausted|insufficient.?(credit|balance|quota)/i;
// Consigne courte en ASCII : passe sans souci par cmd.exe ; le vrai travail est dans le brief.
const CONSIGNE = 'Lis le fichier .nissya-brief.md du dossier courant et execute-le en entier. Respecte son perimetre. Termine par ton rapport dans .nissya-rapport.md.';
const REGLES = `

---
Règles de nissya (en plus du brief) :
- Travaille seulement dans ce dossier, sur les fichiers que le brief autorise.
- Pas de commit, pas de push, n'installe rien, ne supprime rien hors périmètre.
- N'ouvre et n'envoie aucun secret (.env, clés, identifiants).
- Si une décision de conception est nécessaire : ne décide pas. Écris « ## Décision requise » puis la question dans ${RAPPORT}, et arrête-toi.
- À la fin, écris dans ${RAPPORT} un rapport de 10 lignes maximum : fichiers modifiés, commandes lancées et résultat.
`;
const MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg' };
const log = (...a) => console.log('[nissya]', ...a);
class ErreurQuota extends Error {}

// ---------- utilitaires ----------
function chargerEnv(f) {
  if (!fs.existsSync(f)) return;
  for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}
const lire = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const jour = d => d.toLocaleDateString('sv-SE');
const queue = (t, n) => t.split(/\r?\n/).slice(-n).join('\n');
const tete = (t, n) => { const l = t.split(/\r?\n/); return l.slice(0, n).join('\n') + (l.length > n ? `\n… (${l.length - n} lignes de plus)` : ''); };
function fichierJournal(nom) {
  const d = new Date(), dir = path.join(JOURNAL, jour(d));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${d.toLocaleTimeString('sv-SE').replace(/:/g, '')}-${nom}`);
}
function noter(e) {
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.appendFileSync(path.join(JOURNAL, 'journal.jsonl'), JSON.stringify({ quand: new Date().toISOString(), ...e }) + '\n');
}
const ETAT = () => path.join(JOURNAL, 'etat.json');
function lireEtat() { try { return JSON.parse(fs.readFileSync(ETAT(), 'utf8')); } catch { return {}; } }
function pauser(nom, raison) {
  const e = lireEtat(), min = cfg.pause_quota_min ?? 60;
  e[nom] = { jusqua: Date.now() + min * 60000, raison: String(raison).slice(0, 200) };
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.writeFileSync(ETAT(), JSON.stringify(e, null, 1));
  log(`${nom} : quota atteint, en pause ${min} min`);
}
const trouver = c => spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { stdio: 'ignore' }).status === 0;
function etat(nom) {
  const w = cfg.workers[nom];
  if (!w) return 'inconnu';
  if (w.actif === false) return 'désactivé';
  if (w.cle && !process.env[w.cle]) return `clé ${w.cle} absente`;
  if (w.type === 'cli' && !trouver(w.cmd)) return `${w.cmd} non installé`;
  if (w.type !== 'cli' && !w.modele) return 'modèle à choisir';
  const p = lireEtat()[nom];
  if (p && p.jusqua > Date.now()) return `pause quota jusqu'à ${new Date(p.jusqua).toLocaleTimeString('fr-FR')}`;
  return 'ok';
}
function liste(opts, profil) {
  const noms = opts.via ? opts.via.split(',') : (cfg.profils[profil] || []);
  const ok = [], sautes = [];
  for (const n of noms) {
    const s = opts.prive && !cfg.workers[n]?.local ? 'pas local (--prive)' : etat(n);
    s === 'ok' ? ok.push(n) : sautes.push(`${n} (${s})`);
  }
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
function executer(ligne, cwd, delaiS, sortie) {
  return new Promise(res => {
    const fd = fs.openSync(sortie, 'a');
    const p = spawn(ligne, { cwd, shell: true, stdio: ['ignore', fd, fd], windowsHide: true, detached: process.platform !== 'win32' });
    let delai = false, fini = false;
    const t = setTimeout(() => { delai = true; tuer(p.pid); }, delaiS * 1000);
    const fin = code => { if (fini) return; fini = true; clearTimeout(t); fs.closeSync(fd); res(delai ? 124 : (code ?? 1)); };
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
async function agir(opts) {
  if (opts.prive) throw new Error("pas encore d'agent local : utilise texte --prive, ou garde la tâche dans la session principale");
  if (!opts.brief) throw new Error('--brief <fichier.md> obligatoire');
  const dans = path.resolve(opts.dans || '.');
  const travailleurs = liste(opts, 'agir');
  if (!travailleurs.length) { log("aucun travailleur disponible : utilise l'agent mecanique"); return 4; }
  const essais = Number(opts.essais || 2), delai = Number(opts.delai || 1200);
  let brief = fs.readFileSync(opts.brief, 'utf8') + REGLES, i = 0, tentes = 0;
  while (tentes < essais && travailleurs.length) {
    const nom = travailleurs[i % travailleurs.length], w = cfg.workers[nom], base = fichierJournal(nom);
    fs.writeFileSync(path.join(dans, BRIEF), brief);
    fs.rmSync(path.join(dans, RAPPORT), { force: true });
    const ligne = [w.cmd, ...w.args.map(a => a.replace('{modele}', w.modele || '').replace('{consigne}', CONSIGNE))].map(q).join(' ');
    log(`essai ${tentes + 1}/${essais} : ${nom}${w.modele ? ` (${w.modele})` : ''}…`);
    const t0 = Date.now(), code = await executer(ligne, dans, delai, base + '.txt');
    const sortie = lire(base + '.txt'), rapport = lire(path.join(dans, RAPPORT)), duree = Math.round((Date.now() - t0) / 1000);
    ranger(dans, base);
    if (code !== 0 && QUOTA.test(sortie)) {
      pauser(nom, queue(sortie, 3));
      travailleurs.splice(travailleurs.indexOf(nom), 1);
      noter({ cmd: 'agir', travailleur: nom, resultat: 'quota', duree });
      continue;
    }
    tentes++;
    log(`${nom} : code ${code} en ${duree} s${code === 124 ? ' (délai dépassé)' : ''}`);
    if (rapport) console.log(tete(rapport, 40)); else if (sortie.trim()) console.log(queue(sortie, 15));
    if (/d[ée]cision requise/i.test(rapport)) {
      noter({ cmd: 'agir', travailleur: nom, resultat: 'decision', duree, journal: base + '.txt' });
      finGit(dans); log(`décision requise : à toi de trancher, puis relance. Journal : ${base}.txt`);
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
  return travailleurs.length ? 2 : 4;
}

// ---------- travailleurs par API (texte, vidéo) ----------
async function fetchDelai(url, init, s = 300) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), s * 1000);
  try { return await fetch(url, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}
function verifier(r, j) {
  if (r.ok) return;
  const m = `HTTP ${r.status} : ${(j && (j.error?.message || j.message || JSON.stringify(j))) || ''}`.slice(0, 300);
  if (r.status === 429 || QUOTA.test(m)) throw new ErreurQuota(m);
  throw new Error(m);
}
async function gemini(w, parts) {
  const r = await fetchDelai(`https://generativelanguage.googleapis.com/v1beta/models/${w.modele}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env[w.cle] },
    body: JSON.stringify({ contents: [{ role: 'user', parts }] }) }, w.delai);
  const j = await r.json().catch(() => null); verifier(r, j);
  const t = j?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  if (!t) throw new Error(`réponse vide (${j?.candidates?.[0]?.finishReason || j?.promptFeedback?.blockReason || '?'})`);
  return t;
}
async function openai(w, contenu) {
  const h = { 'content-type': 'application/json' };
  if (w.cle) h.authorization = `Bearer ${process.env[w.cle]}`;
  const r = await fetchDelai(w.base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: h,
    body: JSON.stringify({ model: w.modele, messages: [{ role: 'user', content: contenu }] }) }, w.delai);
  const j = await r.json().catch(() => null); verifier(r, j);
  const t = j?.choices?.[0]?.message?.content;
  if (!t) throw new Error('réponse vide');
  return t;
}
async function repondre(opts, profil, parts, brut, cmd) {
  const travailleurs = liste(opts, profil);
  for (const nom of travailleurs) {
    const w = cfg.workers[nom], t0 = Date.now(), base = fichierJournal(nom);
    if (!brut && w.type !== 'gemini') { log(`${nom} sauté : ne lit pas les vidéos`); continue; }
    try {
      const rep = w.type === 'gemini' ? await gemini(w, parts) : await openai(w, brut);
      fs.writeFileSync(base + '.txt', rep);
      noter({ cmd, travailleur: nom, resultat: 'ok', duree: Math.round((Date.now() - t0) / 1000), journal: base + '.txt' });
      if (opts.sortie) { fs.writeFileSync(opts.sortie, rep); log(`${nom} : réponse écrite dans ${opts.sortie}`); console.log(tete(rep, 20)); }
      else { console.log(tete(rep, 150)); log(`${nom} · réponse complète : ${base}.txt`); }
      return 0;
    } catch (e) {
      const quota = e instanceof ErreurQuota, msg = e.cause?.code || e.message;
      if (quota) pauser(nom, msg); else log(`${nom} : ${msg}`);
      noter({ cmd, travailleur: nom, resultat: quota ? 'quota' : 'echec', erreur: String(msg).slice(0, 200) });
    }
  }
  log("aucun travailleur n'a répondu");
  return 4;
}
function texte(opts, question) {
  if (!question) throw new Error('question manquante');
  let contenu = question;
  for (const f of opts.fichier) contenu += `\n\n===== ${f} =====\n` + fs.readFileSync(f, 'utf8');
  if (contenu.length > (cfg.max_caracteres || 400000)) throw new Error(`trop long (${contenu.length} caractères) : découpe`);
  return repondre(opts, opts.prive ? 'prive' : 'texte', [{ text: contenu }], contenu, 'texte');
}
function video(opts, src, question) {
  if (!src || !question) throw new Error('usage : video <url YouTube publique | fichier> "question"');
  let part;
  if (/^https?:\/\//.test(src)) part = { file_data: { file_uri: src } };
  else {
    const b = fs.readFileSync(src);
    if (b.length > 18e6) throw new Error('fichier > 18 Mo : pas encore géré (découpe ou compresse la vidéo)');
    part = { inline_data: { mime_type: MIME[path.extname(src).toLowerCase()] || 'application/octet-stream', data: b.toString('base64') } };
  }
  return repondre(opts, 'video', [part, { text: question }], null, 'video');
}

// ---------- statut, journal ----------
async function statut() {
  console.log('Travailleurs (ordre de priorité : voir les profils) :');
  for (const [nom, w] of Object.entries(cfg.workers)) {
    let s = etat(nom);
    if (s === 'ok' && w.local) s = await fetchDelai(w.base.replace(/\/$/, '') + '/models', {}, 2).then(r => r.ok, () => false) ? 'ok' : 'injoignable (lancé ?)';
    console.log(`  ${nom.padEnd(11)} ${(w.type === 'cli' ? 'agent' : 'texte').padEnd(6)} ${s.padEnd(30)} ${w.modele || ''}`);
  }
  for (const [p, l] of Object.entries(cfg.profils)) console.log(`  profil ${p.padEnd(6)}: ${l.join(' > ')}`);
  return 0;
}
function journal(n) {
  const l = lire(path.join(JOURNAL, 'journal.jsonl')).split('\n').filter(Boolean).map(x => JSON.parse(x));
  for (const e of l.slice(-n)) console.log(`${new Date(e.quand).toLocaleString('sv-SE').slice(0, 16)}  ${e.cmd.padEnd(6)} ${String(e.travailleur).padEnd(11)} ${e.resultat}${e.duree != null ? ` ${e.duree} s` : ''}`);
  const auj = jour(new Date()), compte = {};
  for (const e of l) if (jour(new Date(e.quand)) === auj) compte[e.travailleur] = (compte[e.travailleur] || 0) + 1;
  console.log("aujourd'hui :", Object.entries(compte).map(([k, v]) => `${k} ${v}`).join(', ') || 'rien');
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
  agir --brief b.md [--dans dossier] [--critere "cmd"] [--essais 2] [--via a,b] [--delai s]
  texte "question" [--fichier f]... [--prive] [--sortie f] [--via a,b]
  video <url YouTube publique | fichier> "question"
  journal [n]                                dernières délégations
  competence <dossier>                       installe la compétence « deleguer » dans ce dossier
Codes de sortie : 0 ok, 1 erreur, 2 échec du critère, 3 décision requise, 4 aucun travailleur.`;
async function main() {
  const [cmd, ...r] = process.argv.slice(2);
  const opts = { fichier: [] }, pos = [];
  for (let i = 0; i < r.length; i++) {
    if (!r[i].startsWith('--')) { pos.push(r[i]); continue; }
    const k = r[i].slice(2);
    if (k === 'prive') opts.prive = true;
    else if (k === 'fichier') opts.fichier.push(r[++i]);
    else opts[k] = r[++i];
  }
  switch (cmd) {
    case 'statut': return statut();
    case 'agir': return agir(opts);
    case 'texte': return texte(opts, pos.join(' '));
    case 'video': return video(opts, pos[0], pos.slice(1).join(' '));
    case 'journal': return journal(Number(pos[0]) || 10);
    case 'competence': return competence(pos[0]);
    default: console.log(AIDE); return cmd ? 1 : 0;
  }
}
main().then(c => { process.exitCode = c ?? 0; }, e => { log('erreur :', e.message); process.exitCode = 1; });
