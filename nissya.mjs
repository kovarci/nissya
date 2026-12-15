#!/usr/bin/env node
// nissya.mjs: the orchestrator stays in charge; free models do the slices.
// No dependencies (Node >= 18). Usage: README.md.
// Persisted values (journal cmd, result codes, option keys) keep their original French names; the CLI accepts English names and maps them below.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from './lib/decisions.mjs';
import * as EC from './lib/encours.mjs';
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
H.fusionner(cfg, JOURNAL); // ephemeral hosts from journal/hotes.json (lib/hotes.mjs): workers "hote-<name>", last in their profiles
const BRIEF = '.nissya-brief.md', RAPPORT = '.nissya-rapport.md';
const QUOTA = /rate.?limit|quota|\b429\b|too many requests|usage limit|limit reached|resource.?exhausted|insufficient.?(credit|balance|quota)/i;
// Where to look for an agent's quota error: its last 10 useful lines (no blanks or stack frames), 2,000 characters at most.
// Its work (code, diff, logs) may mention "quota" or "429": only the final error counts.
const finSortie = t => t.split(/\r?\n/).filter(l => l.trim() && !/^\s+at\s/.test(l)).slice(-10).join('\n').slice(-2000);
// Short ASCII instruction: goes through cmd.exe safely; the real work is in the brief.
const CONSIGNE = 'Read the file .nissya-brief.md in the current folder and carry it out in full. Stay within its scope. Finish with your report in .nissya-rapport.md.';
// Command-line text worker: the request is read in an empty folder, the answer written to a file.
const DEMANDE = '.nissya-demande.md', REPONSE = '.nissya-reponse.md';
const CONSIGNE_TEXTE = `Read ${DEMANDE} and answer the request. Write your complete answer, and nothing else, to ${REPONSE}. Do not read or modify any other file.`;
const REGLES = `

---
nissya rules (in addition to the brief):
- Work only in this folder, on the files the brief allows.
- No commit, no push, install nothing, delete nothing outside the scope.
- Do not open or send any secret (.env, keys, credentials).
- If a design decision is needed: do not decide. Write "## Decision required", then the question, then, if you have any, "Options:" and one "- label" line per option, all in ${RAPPORT}, and stop.
- At the end, write a report of at most 10 lines in ${RAPPORT}: files changed, commands run and their result.
`;
const MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg' };
const log = (...a) => console.log('[nissya]', ...a);
class ErreurQuota extends Error { constructor(m, attente) { super(m); this.attente = attente; } } // attente: seconds (Retry-After) or null
class ErreurTransitoire extends Error {} // HTTP 5xx: one retry, then move on to the next worker
const RESEAU = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'UND_ERR_SOCKET']);

// ---------- utilities ----------
function chargerEnv(f) {
  if (!fs.existsSync(f)) return;
  for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}
// '-': standard input.
const lireEntree = f => { try { return fs.readFileSync(f === '-' ? 0 : f, 'utf8'); } catch (e) { if (f === '-') return ''; throw e; } };
const nomEntree = f => f === '-' ? '(standard input)' : f;
const lire = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const jour = d => d.toLocaleDateString('sv-SE');
const queue = (t, n) => t.split(/\r?\n/).slice(-n).join('\n');
const tete = (t, n) => { const l = t.split(/\r?\n/); return l.slice(0, n).join('\n') + (l.length > n ? `\n… (${l.length - n} more lines)` : ''); };
function fichierJournal(nom) {
  const d = new Date(), dir = path.join(JOURNAL, jour(d));
  purgerJournal();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${d.toLocaleTimeString('sv-SE').replace(/:/g, '')}-${nom}`);
}
// Full outputs: journal/YYYY-MM-DD folders older than journal_jours days (30 by default, 0: never)
// are deleted on each new output. journal.jsonl, cache/ and file/ are left alone.
function purgerJournal() {
  const n = cfg.journal_jours ?? 30;
  if (!(n > 0)) return;
  const limite = jour(new Date(Date.now() - n * 864e5));
  let noms; try { noms = fs.readdirSync(JOURNAL); } catch { return; }
  for (const x of noms) if (/^\d{4}-\d{2}-\d{2}$/.test(x) && x < limite) try { fs.rmSync(path.join(JOURNAL, x), { recursive: true, force: true }); } catch {}
}
// Journal read once, re-read only when its size changes (long-running processes such as the dashboard, writes from other processes).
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
  if (allege && e.resultat === 'ok') { e = { ...e, allege }; allege = 0; } // JSON compacted before sending to the worker (lireCompacte)
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.appendFileSync(path.join(JOURNAL, 'journal.jsonl'), JSON.stringify({ quand: new Date().toISOString(), ...e }) + '\n');
}
const ETAT = () => path.join(JOURNAL, 'etat.json');
function lireEtat() { try { return JSON.parse(fs.readFileSync(ETAT(), 'utf8')); } catch { return {}; } }
// Account: entries that share a compte field (several models of one provider) share their limits.
// Without one, each entry is its own account. An old name missing from the configuration stays alone.
const cpt = n => cfg.workers[n]?.compte || n;
const RE_COMPTE = /\b(day|daily|jour|month|mois)|credit|crédit|balance|neuron/i;
// Pause: pause_quota_min minutes, or less when the provider says when to retry (Retry-After, in seconds).
// A refusal that mentions the day, month or credit applies to the whole account; others (an overloaded model) to the entry alone.
function pauser(nom, raison, attenteS) {
  const max = (cfg.pause_quota_min ?? 60) * 60000;
  const ms = attenteS > 0 ? Math.min(max, Math.max(5000, attenteS * 1000 + 1000)) : max;
  const noms = [nom, ...(RE_COMPTE.test(raison) ? Object.keys(cfg.workers).filter(n => n !== nom && cpt(n) === cpt(nom)) : [])];
  // Under lock: a quota pause erases neither the global pause (key _pause) nor a concurrent write.
  modifierJson(ETAT(), {}, e => { for (const n of noms) e[n] = { depuis: Date.now(), jusqua: Date.now() + ms, raison: String(raison).slice(0, 200) }; });
  log(`${noms.join(', ')}: quota reached, paused for ${ms < 120000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min'}`);
}
// PATH lookup, cached for 60 s: the dashboard asks for every CLI worker on each refresh.
const TROUVES = new Map();
const trouver = c => { const m = TROUVES.get(c); if (m && Date.now() - m.t < 60e3) return m.ok;
  const ok = spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { stdio: 'ignore' }).status === 0; TROUVES.set(c, { ok, t: Date.now() }); return ok; };
function etat(nom) {
  const w = cfg.workers[nom];
  if (!w) return 'unknown';
  if (w.actif === false) return 'disabled';
  if (w.cle && !process.env[w.cle]) return `key ${w.cle} missing`;
  if (w.type === 'cli' && !trouver(w.cmd)) return `${w.cmd} not installed`;
  if (w.type !== 'cli' && !w.modele) return 'model not set';
  const manque = [...variables(w.base), ...Object.values(w.env || {}).flatMap(variables)].find(v => !process.env[v]);
  if (manque) return `variable ${manque} missing`;
  const e = lireEtat(), g = P.depuis(e);
  if (P.vise(g, nom)) return P.texte(g); // global pause (nissya pause): it takes precedence over the quota pause
  const p = e[nom];
  if (p && p.jusqua > Date.now()) return `quota pause until ${new Date(p.jusqua).toLocaleTimeString('en-GB')}`;
  return limite(nom) || 'ok';
}
// Global pause (key _pause of etat.json): the current pause if it targets one of these workers, or if it is general when noms is absent.
// Under pause, act and the text workers return code 5, never 4: the chief must not fall back on a paid subagent.
const pauseDe = noms => { const g = P.depuis(lireEtat()); return g && (noms ? noms.some(n => P.vise(g, n)) : P.vise(g)) ? g : null; };
const MSG_PAUSE = g => `${P.texte(g)}: no calls (node nissya.mjs resume)`;
// Decision required: an entry in the journal/decisions.json inbox and a notification; nothing waits (lib/decisions.mjs).
const decider = e => D.creer({ cfg, JOURNAL, ICI, log, lire, fichierJournal, executer, q }, e);
// API base with environment variables: {CLOUDFLARE_ACCOUNT_ID} for example.
const RE_VAR = /\{([A-Z][A-Z0-9_]*)\}/g;
const variables = s => [...String(s || '').matchAll(RE_VAR)].map(m => m[1]);
const baseDe = (w, defaut = '') => (w.base || defaut).replace(RE_VAR, (_, v) => process.env[v] || '').replace(/\/$/, '');
// Limits estimated from the journal: sliding windows of 60 s (rpm, tpm) and 24 h (rpj, tpj).
// A "meilleur" (best) line summarizes the calls of its agir runs, already recorded: it does not count.
// Calls from all entries of the same account add up.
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
  for (const k of ['rpm', 'rpj', 'tpm', 'tpj']) if (L[k] != null && u[k] >= L[k]) return `limit ${k} reached (estimated)`;
  return null;
}
function reste(nom) {
  const L = cfg.workers[nom]?.limites;
  return L?.rpj != null ? Math.max(0, L.rpj - usage(nom).rpj) : null;
}
// Routing: without --via, the profile order is adjusted by successes over the last routage_jours (30) days.
// score = (s + k·p) / (n + k), k = 4; prior p = 0.9 − 0.3 × rank / (N − 1), from the config order.
// Families: agir (agir, banc agent) and texte (texte, resumer, relire, carte, video, lancer, banc); only ok and echec count.
// The summary line of meilleur does not count: its agir runs are already recorded.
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
// Lasting states (not configured): only counted, except with --via, to keep each output short.
const DURABLE = /^(unknown|disabled|key |variable |model not set)|not installed$/;
function liste(opts, profil) {
  const noms = opts.via ? opts.via.split(',') : router(cfg.profils[profil] || [], profil);
  const ok = [], sautes = [];
  let discrets = 0, absents = 0;
  for (const n of noms) {
    if (opts.discret && cfg.workers[n]?.entraine !== false) { discrets++; continue; }
    const s = etat(n);
    if (s === 'ok') ok.push(n); else if (!opts.via && DURABLE.test(s)) absents++; else sautes.push(`${n} (${s})`);
  }
  if (discrets) sautes.push(`${discrets} excluded by --private`);
  if (absents) sautes.push(`${absents} not configured, see status`);
  if (sautes.length) log('skipped:', sautes.join(', '));
  return ok;
}

// ---------- command-line workers (agents) ----------
const q = a => {
  if (/["%]/.test(a)) throw new Error(`argument refused (contains " or %): ${a}`);
  return /[\s&|<>^()!;,]/.test(a) ? `"${a}"` : a;
};
function tuer(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else try { process.kill(-pid, 'SIGKILL'); } catch {}
}
// Per-agent variables (env field): {VAR} read from the environment; goose expects GOOGLE_API_KEY, for example.
const envDe = w => Object.fromEntries(Object.entries(w.env || {}).map(([k, v]) => [k, String(v).replace(RE_VAR, (_, x) => process.env[x] || '')]));
// Running agent groups: on Unix each agent has its own group; if this process receives SIGTERM
// (lost race in best), it kills them before exiting so no orphan is left.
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
  if (r.status === 0) { const l = r.stdout.trim(); log(l ? `git status:\n${tete(l, 30)}` : 'git: no changes'); }
}
// Empty temp folder, full request in DEMANDE, answer read from REPONSE (failing that, standard output without ANSI codes).
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
async function cliTexte(w, contenu, base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-texte-'));
  try {
    fs.writeFileSync(path.join(dir, DEMANDE), contenu);
    const ligne = [w.cmd, ...w.args.map(a => a.replace('{modele}', w.modele || '').replace('{consigne}', CONSIGNE_TEXTE))].map(q).join(' ');
    const sortie = base + '.sortie.txt', code = await executer(ligne, dir, w.delai || 300, sortie, envDe(w));
    const brut = lire(sortie), fin = finSortie(brut);
    if (code === 124) throw new Error(`timed out (${w.delai || 300} s)`);
    if (code !== 0 && QUOTA.test(fin)) throw new ErreurQuota(queue(fin, 3), null);
    if (code !== 0) throw new Error(`code ${code}: ${queue(fin, 2).replace(ANSI, '').slice(0, 200)}`);
    const rep = (lire(path.join(dir, REPONSE)).trim() || brut.replace(ANSI, '').trim());
    if (!rep) throw new Error('empty response');
    return { t: rep, jetons: { entree: car4(contenu.length), sortie: car4(rep.length) } };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function agir(opts) {
  if (!opts.brief) throw new Error('--brief <file.md> is required');
  const dans = path.resolve(opts.dans || '.');
  if (!fs.existsSync(dans) || !fs.statSync(dans).isDirectory()) throw new Error(`folder not found: ${dans}`);
  const gp = pauseDe();
  if (gp) { log(MSG_PAUSE(gp)); return 5; }
  const travailleurs = liste(opts, 'agir').filter(n => cfg.workers[n].mode !== 'texte');
  if (!travailleurs.length) {
    const gv = pauseDe(opts.via ? opts.via.split(',') : cfg.profils.agir || []);
    if (gv) { log(MSG_PAUSE(gv)); return 5; }
    log('no worker available: use the mechanical agent'); return 4;
  }
  const essais = Number(opts.essais || 2), delai = Number(opts.delai || 1200);
  const noter = e => noterJ({ ...e, cmd: opts.cmd || 'agir', ...(opts.tache ? { tache: opts.tache } : {}) }); // banc : cmd banc, tâche agent
  let brief = fs.readFileSync(opts.brief, 'utf8') + REGLES, i = 0, tentes = 0;
  while (tentes < essais && travailleurs.length) {
    const nom = travailleurs[i % travailleurs.length], w = cfg.workers[nom], base = fichierJournal(nom);
    const gl = pauseDe([nom]); // pause set along the way: no new call (the running call has finished)
    if (gl) {
      if (P.vise(gl)) { finGit(dans); log(MSG_PAUSE(gl)); return 5; }
      travailleurs.splice(travailleurs.indexOf(nom), 1); continue;
    }
    fs.writeFileSync(path.join(dans, BRIEF), brief);
    fs.rmSync(path.join(dans, RAPPORT), { force: true });
    const ligne = [w.cmd, ...w.args.map(a => a.replace('{modele}', w.modele || '').replace('{consigne}', CONSIGNE))].map(q).join(' ');
    log(`try ${tentes + 1}/${essais}: ${nom}${w.modele ? ` (${w.modele})` : ''}…`);
    const t0 = Date.now(), finEC = EC.debut(JOURNAL, { travailleur: nom, modele: w.modele || null, cmd: opts.cmd || 'agir' });
    let code; try { code = await executer(ligne, dans, delai, base + '.txt', envDe(w)); } finally { finEC(); }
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
    log(`${nom}: code ${code} in ${duree} s${code === 124 ? ' (timed out)' : ''}`);
    if (rapport) console.log(tete(rapport, 40)); else if (sortie.trim()) console.log(queue(sortie, 15));
    if (D.demandeDecision(rapport)) { // the agent stopped at its question: it is recorded in the inbox, nothing waits
      noter({ cmd: 'agir', travailleur: nom, resultat: 'decision', duree, dans, journal: base + '.txt' });
      finGit(dans);
      if (opts.cmd) log('decision required (bench): ignored'); // the bench has nobody to ask
      else await decider({ cmd: 'agir', travailleur: nom, dans, opts, rapport, sortie: base + '.txt' });
      return 3;
    }
    let ok = code === 0;
    if (opts.critere) {
      const c = await executer(opts.critere, dans, Number(opts['delai-critere'] || 1800), base + '.critere.txt');
      const sc = lire(base + '.critere.txt');
      ok = c === 0;
      log(`check: ${ok ? 'OK' : `failed (code ${c})`}`);
      if (!ok) {
        console.log(queue(sc, 15));
        brief += `\n\n## Previous attempt (${nom}): the check failed\nCommand: ${opts.critere}\nEnd of output:\n\`\`\`\n${queue(sc, 40)}\n\`\`\`\nResume from the current state of the files and fix it.\n`;
      }
    }
    noter({ cmd: 'agir', travailleur: nom, resultat: ok ? 'ok' : 'echec', code, duree, dans, journal: base + '.txt' });
    if (ok) { finGit(dans); log(`log: ${base}.txt`); return 0; }
    i++;
  }
  finGit(dans);
  log(travailleurs.length ? `failed after ${tentes} try(ies)` : 'no worker left (quotas)');
  return travailleurs.length ? 2 : pauseDe(opts.via ? opts.via.split(',') : cfg.profils.agir || []) ? 5 : 4;
}

// ---------- API workers (text, video) ----------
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
// A single retry (cfg.reprise_ms, 2 s) on an HTTP 5xx or a brief network drop; a server that is down is not retried.
async function avecReprise(f) {
  try { return await f(); } catch (e) {
    if (!(e instanceof ErreurTransitoire || RESEAU.has(e.cause?.code))) throw e;
    await new Promise(r => setTimeout(r, cfg.reprise_ms ?? 2000));
    return f();
  }
}
const gemini = (w, parts) => avecReprise(() => geminiUne(w, parts));
const openai = (w, contenu) => avecReprise(() => openaiUne(w, contenu));
// ---------- Gemini Files API: local video too large for the request ----------
// An uploaded file belongs to the key's project: one upload per key and file (recognized by its bytes), deleted at the end of the command.
const televerses = new Map();
const attendreMs = ms => new Promise(r => setTimeout(r, ms));
const BASE_GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
async function televerser(w, f) {
  const base = baseDe(w, BASE_GEMINI), cle = process.env[w.cle], k = sha([base, cle, f.empreinte]);
  if (televerses.get(k)?.part) return televerses.get(k).part;
  const delai = cfg.video_delai_s ?? 600, h = { 'x-goog-api-key': cle };
  log(`${(f.taille / 1e6).toFixed(1)} MB to upload through the Files API (${f.chemin})`);
  // Resumable upload session; the chunks go without the key: the session address is enough.
  const r = await fetchDelai(`${base.replace(/\/v1beta$/, '')}/upload/v1beta/files`, { method: 'POST',
    headers: { ...h, 'content-type': 'application/json', 'x-goog-upload-protocol': 'resumable', 'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(f.taille), 'x-goog-upload-header-content-type': f.mime },
    body: JSON.stringify({ file: { display_name: `nissya-${k.slice(0, 12)}` } }) }, delai);
  verifier(r, await r.json().catch(() => null));
  const url = r.headers.get('x-goog-upload-url');
  if (!url) throw new Error('Files API: no upload address');
  const gran = Number(r.headers.get('x-goog-upload-chunk-granularity')) || 8388608;
  const morceau = gran * Math.max(1, Math.floor((cfg.video_morceau ?? 33554432) / gran));
  const fd = fs.openSync(f.chemin, 'r');
  let info;
  try {
    for (let off = 0; off < f.taille; off += morceau) {
      const n = Math.min(morceau, f.taille - off), buf = Buffer.alloc(n), dernier = off + n >= f.taille;
      for (let lu = 0; lu < n;) { const m = fs.readSync(fd, buf, lu, n - lu, off + lu); if (!m) throw new Error('file changed during upload'); lu += m; }
      const j = await avecReprise(async () => {
        const x = await fetchDelai(url, { method: 'POST', body: buf, headers: { 'x-goog-upload-offset': String(off), 'x-goog-upload-command': dernier ? 'upload, finalize' : 'upload' } }, delai);
        const y = await x.json().catch(() => null); verifier(x, y); return y;
      });
      if (dernier) info = j?.file;
    }
  } finally { fs.closeSync(fd); }
  if (!info?.name || !info.uri) throw new Error('Files API: response without a file');
  const e = { base, cle, name: info.name }; televerses.set(k, e);
  try {
    // A video stays PROCESSING while it is analyzed: wait for ACTIVE.
    const t0 = Date.now(), max = cfg.video_attente_s ?? 600;
    while (info.state && info.state !== 'ACTIVE') {
      if (info.state === 'FAILED') throw new Error('Files API: video processing rejected');
      if (Date.now() - t0 > max * 1000) throw new Error(`Files API: video still processing after ${max} s`);
      await attendreMs(cfg.video_sonde_ms ?? 3000);
      const g = await fetchDelai(`${base}/${info.name}`, { headers: h }, 60);
      const j = await g.json().catch(() => null); verifier(g, j);
      info = { ...info, ...j };
    }
  } catch (err) { televerses.delete(k); await supprimerFichier(e); throw err; }
  return (e.part = { file_data: { mime_type: info.mimeType || f.mime, file_uri: info.uri } });
}
async function supprimerFichier(e) {
  try { await fetchDelai(`${e.base}/${e.name}`, { method: 'DELETE', headers: { 'x-goog-api-key': e.cle } }, 30); } catch {} // otherwise the API deletes it on its own after 48 h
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
  if (!t) throw new Error(`empty response (${j?.candidates?.[0]?.finishReason || j?.promptFeedback?.blockReason || '?'})`);
  const u = j.usageMetadata;
  return { t, jetons: u ? { entree: u.promptTokenCount || 0, sortie: u.candidatesTokenCount || 0 } : null };
}
async function openaiUne(w, contenu) {
  const h = { 'content-type': 'application/json' };
  if (w.cle || w.jeton) h.authorization = `Bearer ${w.jeton || process.env[w.cle]}`; // jeton: key of an ephemeral host, never in the environment
  const r = await fetchDelai(baseDe(w) + '/chat/completions', { method: 'POST', headers: h,
    body: JSON.stringify({ model: w.modele, messages: [{ role: 'user', content: contenu }] }) }, w.delai);
  const j = await r.json().catch(() => null); verifier(r, j);
  const t = j?.choices?.[0]?.message?.content;
  if (!t) throw new Error('empty response');
  const u = j.usage;
  return { t, jetons: u ? { entree: u.prompt_tokens || 0, sortie: u.completion_tokens || 0 } : null };
}
// ---------- response cache ----------
const sha = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fCache = cle => path.join(JOURNAL, 'cache', `${cle}.json`);
function lireCache(opts, cle) {
  if (opts['sans-cache']) return null;
  try {
    const c = JSON.parse(fs.readFileSync(fCache(cle), 'utf8'));
    return Date.now() - Date.parse(c.quand) < (cfg.cache_heures ?? 24) * 3600e3 ? c : null;
  } catch { return null; }
}
// Entries older than cache_heures (file date): deleted on each new write.
function purgerCache() {
  const dir = path.join(JOURNAL, 'cache'), max = (cfg.cache_heures ?? 24) * 3600e3;
  let noms; try { noms = fs.readdirSync(dir); } catch { return; }
  for (const n of noms.filter(n => n.endsWith('.json'))) {
    const f = path.join(dir, n);
    try { if (Date.now() - fs.statSync(f).mtimeMs >= max) fs.rmSync(f, { force: true }); } catch {}
  }
}
const car4 = n => Math.ceil(n / 4);
// Prints the answer; returns the number of characters printed.
function montrer(opts, nom, rep, base, complet) {
  if (opts.sortie) { fs.writeFileSync(opts.sortie, rep); log(`${nom}: answer written to ${opts.sortie}`); const a = complet ? rep : tete(rep, 20); console.log(a); return a.length; }
  const a = complet ? rep : tete(rep, 150); console.log(a);
  if (base) log(`${nom} · full answer: ${base}.txt`);
  return a.length;
}
// Tokens the chief did not read: what the worker processed minus what is displayed.
const economie = (jetons, entree, rep, affiches) => Math.max(0, (jetons ? jetons.entree + jetons.sortie : car4(entree) + car4(rep.length)) - car4(affiches));
// cle: distinguishing elements of the request (file contents or the URL).
async function repondre(opts, profil, parts, brut, cmd, cle, complet) {
  const noms0 = opts.via ? opts.via.split(',') : (cfg.profils[profil] || []);
  const cleC = sha([cmd, noms0.filter(n => !cfg.workers[n]?.hote).map(n => `${n}:${cfg.workers[n]?.modele || ''}`), ...cle]), taille = brut ? brut.length : parts.reduce((n, p) => n + (p.text || '').length, 0);
  const c = lireCache(opts, cleC);
  if (c) {
    const a = montrer(opts, c.travailleur, c.reponse, null, complet);
    log(`${c.travailleur} · cached answer (${c.quand})`);
    noter({ cmd, travailleur: c.travailleur, modele: c.modele, resultat: 'cache', jetons: c.jetons, economise: economie(c.jetons, taille, c.reponse, a) });
    return 0;
  }
  const gp = pauseDe();
  if (gp) { log(MSG_PAUSE(gp)); return 5; } // the cache was served above: only a real request is refused
  const travailleurs = liste(opts, profil);
  for (const nom of travailleurs) {
    const w = cfg.workers[nom], t0 = Date.now(), base = fichierJournal(nom);
    if (pauseDe([nom])) { log(`${nom} skipped: paused`); continue; }
    if (!brut && w.type !== 'gemini') { log(`${nom} skipped: does not read videos`); continue; }
    if (w.type === 'cli' && w.mode !== 'texte') { log(`${nom} skipped: agent, not a text worker`); continue; }
    if (brut && w.contexte && taille / 3.5 > w.contexte) { log(`${nom} skipped: context too small (${w.contexte} tokens)`); continue; }
    if (w.hote && !(await H.pret(JOURNAL, w, nom, log))) continue; // ephemeral host: probed before use, skipped if unreachable
    const finEC = EC.debut(JOURNAL, { travailleur: nom, modele: w.modele || null, cmd });
    try {
      let rep, jetons;
      try { ({ t: rep, jetons } = w.type === 'gemini' ? await gemini(w, parts) : w.type === 'cli' ? await cliTexte(w, brut, base) : await openai(w, brut)); } finally { finEC(); }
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
      if (quota) pauser(nom, msg, e.attente); else log(`${nom}: ${msg}`);
      if (w.hote && !quota) H.echec(JOURNAL, w.hote, log, nom);
      noter({ cmd, travailleur: nom, resultat: quota ? 'quota' : 'echec', erreur: String(msg).slice(0, 200) });
    }
  }
  log('no worker answered');
  const gf = pauseDe(noms0);
  if (gf) { log(MSG_PAUSE(gf)); return 5; }
  return 4;
}
// Text too long: 20% of the budget at the start, 80% at the end, cut at line ends when possible
// (a giant line, such as minified JSON, is cut by character).
function couper(t, budget) {
  if (t.length <= budget) return t;
  const d = Math.floor(budget * 0.2), f = t.length - Math.floor(budget * 0.8);
  const nd = t.lastIndexOf('\n', d), nf = t.indexOf('\n', f);
  const a = nd > 0 ? nd : d, b = nf >= 0 && nf < t.length - 1 ? nf + 1 : f;
  const n = Math.max(1, t.slice(a, b).split('\n').length - 2);
  return `${t.slice(0, a)}\n[… ${n} lines cut …]\n${t.slice(b)}`;
}
const budget = () => cfg.max_caracteres || 400000;
// Worker input: a large JSON is compacted (lib/json.mjs) unless --raw; the gain is recorded in the journal (allege field).
function lireCompacte(opts, f) {
  const t = lireEntree(f);
  if (opts.brut || t.length < 4000) return t;
  const j = J.compacter(t);
  if (!j) return t;
  const a = car4(t.length), b = car4(j.texte.length);
  log(`${nomEntree(f)}: JSON compacted, ~${a} → ~${b} estimated tokens (--raw: sent as is)`);
  allege += a - b;
  return `${J.LEGENDE}\n${j.texte}`;
}
// Text request: the question followed by the files (--file), refused beyond max_caracteres. Also used by the manual relay.
function demandeTexte(opts, question) {
  if (!question) throw new Error('missing question');
  let contenu = question;
  for (const f of opts.fichier) contenu += `\n\n===== ${nomEntree(f)} =====\n` + lireCompacte(opts, f);
  if (contenu.length > budget()) throw new Error(`too long (${contenu.length} characters): split it`);
  return contenu;
}
function texte(opts, question) {
  const contenu = demandeTexte(opts, question);
  return repondre(opts, 'texte', [{ text: contenu }], contenu, 'texte', [question, contenu]);
}
const profilOu = (opts, p) => (opts.via || cfg.profils[p]) ? p : 'texte';
function resumer(opts, f, cmd = 'resumer') {
  if (!f) throw new Error('usage: summarize <file | -> [--instruction "…"] [--out f]');
  const consigne = `Summarize this log or output for a chief who will not read the original: final state, errors with their exact lines, failed attempts, useful warnings. 15 lines at most.${opts.consigne ? `\nExtra instruction: ${opts.consigne}` : ''}`;
  const contenu = `${consigne}\n\n===== ${nomEntree(f)} =====\n` + couper(lireCompacte(opts, f), budget() - consigne.length - 100);
  return repondre(opts, profilOu(opts, 'resumer'), [{ text: contenu }], contenu, cmd, [consigne, contenu]);
}
const git = (dans, ...a) => spawnSync('git', ['-C', dans, ...a], { encoding: 'utf8', maxBuffer: 256e6 });
// Readable text file of reasonable size? (null: binary or too big)
function texteDe(f, max = 100e3) {
  try {
    const b = fs.readFileSync(f);
    return b.length > max || b.subarray(0, 8192).includes(0) ? null : b.toString('utf8');
  } catch { return null; }
}
function relire(opts) {
  const dans = path.resolve(opts.dans || '.'), d = git(dans, 'diff', opts.base || 'HEAD');
  if (d.status !== 0) throw new Error(`git diff failed: ${(d.stderr || '').trim().slice(0, 200)}`);
  let diff = d.stdout;
  for (const f of git(dans, 'ls-files', '-z', '--others', '--exclude-standard').stdout.split('\0').filter(Boolean)) { // -z: accented names not quoted
    const t = texteDe(path.join(dans, f));
    diff += t == null ? `\n===== untracked file (binary or large): ${f} =====\n` : `\n===== untracked file: ${f} =====\n${t}\n`;
  }
  if (!diff.trim()) { log('nothing to review'); console.log('NOTHING'); return 0; }
  const consigne = 'Review this diff. Report only doubtful points (probable bug, edge case, security, inconsistency), one per line, in the format "file:line — problem", 15 at most. If there is nothing, answer only "NOTHING".';
  const contenu = `${consigne}\n\n${couper(diff, budget() - consigne.length - 100)}`;
  return repondre(opts, profilOu(opts, 'relire'), [{ text: contenu }], contenu, 'relire', [consigne, diff]);
}
const EXCLUS = new Set(['.git', 'node_modules', 'target', 'dist', 'build', 'journal']);
function parcourir(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(e => EXCLUS.has(e.name) ? [] :
    e.isDirectory() ? parcourir(dir, path.posix.join(rel, e.name)) : e.isFile() ? [path.posix.join(rel, e.name)] : []);
}
function carte(opts, dossier) {
  if (!dossier) throw new Error('usage: map <folder> [--out f]');
  const dir = path.resolve(dossier);
  const g = git(dir, 'ls-files', '-z'), suivis = g.status === 0 ? g.stdout.split('\0').filter(Boolean) : [], fichiers = suivis.length ? suivis : parcourir(dir);
  const lus = [], noms = [];
  for (const f of fichiers) { const t = texteDe(path.join(dir, f)); if (t == null) { if (fs.existsSync(path.join(dir, f)) && fs.statSync(path.join(dir, f)).size > 100e3) noms.push(f); } else lus.push([f, t]); }
  const consigne = 'Draw a map of this project in 200 lines at most: its purpose, how to build and test it, the role of each file in one line, the key functions.';
  const fmt = n => lus.map(([f, t]) => `===== ${f} =====\n${tete(t, n)}`).join('\n\n') + (noms.length ? `\n\nFiles too large, not read: ${noms.join(', ')}` : '');
  let contenu = '';
  for (const n of [Infinity, 120, 60, 30, 10]) { contenu = `${consigne}\n\n${fmt(n)}`; if (contenu.length <= budget()) break; }
  contenu = couper(contenu, budget());
  return repondre(opts, profilOu(opts, 'carte'), [{ text: contenu }], contenu, 'carte', [consigne, contenu], true);
}
function brief(opts, pos) {
  if (pos[0] !== 'nouveau') throw new Error('usage: brief new [code|doc|essais] [--out f]');
  const type = pos[1] || 'code', but = { code: 'Write or fix the code described below.', doc: 'Write or update the documentation described below.', essais: 'Write the tests described below.' }[type];
  if (!but) throw new Error('unknown type: code, doc or essais');
  const f = opts.sortie || 'brief.md';
  if (fs.existsSync(f)) throw new Error(`${f} already exists: nothing overwritten`);
  fs.writeFileSync(f, `# Brief (${type})\n\n## Goal\n${but}\n\n## Allowed files\n- \n\n## Success criterion\n- Command: \n- Expected result: \n\n## Forbidden\n- Touching other files; commit; push; installing anything.\n\n## Context\n- \n- \n- \n`);
  log(`brief written: ${f}`);
  return 0;
}
// Streaming hash: the file can weigh 2 GB.
async function empreinteFichier(f) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(f)) h.update(c);
  return h.digest('hex');
}
// Up to video_en_ligne bytes (18 MB): inside the request. Beyond that, up to video_max (2 GB): Files API, sent to the first Gemini worker that reads it.
async function video(opts, src, question) {
  if (!src || !question) throw new Error('usage: video <public YouTube url | file> "question"');
  let part, id = src;
  if (/^https?:\/\//.test(src)) part = { file_data: { file_uri: src } };
  else {
    const taille = fs.statSync(src).size, mime = MIME[path.extname(src).toLowerCase()] || 'application/octet-stream';
    if (taille > (cfg.video_max ?? 2e9)) throw new Error(`file of ${(taille / 1e6).toFixed(0)} MB: at most ${((cfg.video_max ?? 2e9) / 1e6).toFixed(0)} MB through the Files API (split or compress the video)`);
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

// ---------- status, log ----------
// Width of the names column: the longest name in the configuration.
const larg = () => Math.max(11, ...Object.keys(cfg.workers).map(n => n.length));
async function statut() {
  const gs = P.depuis(lireEtat()), att = D.enAttente(JOURNAL).length;
  if (gs) console.log(`${P.texte(gs)} (node nissya.mjs resume)`);
  if (att) console.log(`${att} decision(s) pending (node nissya.mjs decisions)`);
  console.log('Workers (priority order: see the profiles):');
  const L = larg(), fam = { agir: reussites('agir'), texte: reussites('texte') };
  for (const [nom, w] of Object.entries(cfg.workers)) {
    const s = etat(nom), r = reste(nom), ag = w.type === 'cli' && w.mode !== 'texte', m = fam[ag ? 'agir' : 'texte'][nom];
    console.log(`  ${nom.padEnd(L)} ${(ag ? 'agent' : 'text').padEnd(6)} ${s.padEnd(30)} ${(w.modele || '').padEnd(24)}${m ? ` success ${m.s}/${m.n}` : ''}${r != null ? ` ~${r}/day left (rpj${w.compte ? `, account ${w.compte}` : ''})` : ''}`);
  }
  const routage = cfg.routage === 'ordre' ? 'config order' : `config order adjusted by the successes of the last ${cfg.routage_jours ?? 30} days`;
  for (const [p, l] of Object.entries(cfg.profils)) console.log(`  profile ${p.padEnd(7)}: ${router(l, p).join(' > ')}`);
  console.log(`  profile order: ${routage}`);
  return 0;
}
// One call to a text worker, whatever its type (probe, bench).
const appeler = (nom, w, texte) => w.type === 'gemini' ? gemini(w, [{ text: texte }]) : w.type === 'cli' ? cliTexte(w, texte, fichierJournal(nom)) : openai(w, texte);
// A neutral question to each configured text worker, in parallel and without cache: validates the keys at once.
const SONDE = 'Answer only: ok';
const secondes = s => `${s.toFixed(1)} s`;
async function sonder(opts) {
  const textes = Object.keys(cfg.workers).filter(n => cfg.workers[n].type !== 'cli' || cfg.workers[n].mode === 'texte');
  const noms = opts.via ? opts.via.split(',') : textes.filter(n => cfg.workers[n].actif !== false);
  const desactives = opts.via ? 0 : textes.length - noms.length, delai = Number(opts.delai || 60);
  log(`probing ${noms.length} text worker(s): neutral question, no cache${desactives ? ` (${desactives} disabled excluded)` : ''}…`);
  const lignes = await Promise.all(noms.map(async nom => {
    const w = cfg.workers[nom];
    if (w?.type === 'cli' && w.mode !== 'texte') return [nom, 'skipped', 'agent: not probed (see status)'];
    const s = etat(nom);
    if (s !== 'ok') return [nom, 'skipped', s];
    const t0 = Date.now();
    try {
      const { jetons } = await appeler(nom, { ...w, delai }, SONDE);
      const d = (Date.now() - t0) / 1000;
      noter({ cmd: 'sonder', travailleur: nom, modele: w.modele, resultat: 'ok', duree: Math.round(d), jetons });
      return [nom, 'ok', `${secondes(d)}  ${w.modele}`];
    } catch (e) {
      const d = (Date.now() - t0) / 1000, quota = e instanceof ErreurQuota;
      const msg = String(e.name === 'AbortError' ? `timeout of ${delai} s exceeded` : e.cause?.code || e.message);
      if (quota) pauser(nom, msg, e.attente);
      noter({ cmd: 'sonder', travailleur: nom, modele: w.modele, resultat: quota ? 'quota' : 'echec', duree: Math.round(d), erreur: msg.slice(0, 200) });
      return [nom, quota ? 'quota' : 'error', `${secondes(d)}  ${msg.slice(0, 120)}`];
    }
  }));
  for (const [nom, r, x] of lignes) console.log(`  ${nom.padEnd(larg())} ${r.padEnd(7)} ${x}`);
  const ok = lignes.filter(l => l[1] === 'ok').length, sondes = lignes.filter(l => l[1] !== 'skipped').length;
  log(`${ok}/${sondes} ok${sondes < lignes.length ? `, ${lignes.length - sondes} not probed` : ''}`);
  return !sondes ? 4 : ok === sondes ? 0 : 1;
}
// run (lancer): executes a command (shell, current folder), keeps all its output, shows only the essentials.
const RE_ERREUR = /error|erreur|fail|échec|panic|exception|traceback|assert|✗|✖|not ok/i;
function lignesErreur(l, max = 20) {
  const r = [];
  l.forEach((t, i) => {
    if (!RE_ERREUR.test(t)) return;
    const p = r.at(-1);
    if (p && p.t === t && p.fin === i - 1) { p.fin = i; p.n++; } else r.push({ i: i + 1, t, fin: i, n: 1 });
  });
  const fmt = e => `${e.i}: ${e.t.length > 200 ? e.t.slice(0, 200) + '…' : e.t}${e.n > 1 ? ` (x${e.n})` : ''}`;
  return [...r.slice(0, max).map(fmt), ...(r.length > max ? [`… ${r.length - max} more error line(s)`] : [])];
}
async function lancer(opts, commande) {
  if (!commande.length) throw new Error('usage: run [--timeout s] [--lines n] [--summarize] [--raw] -- <command…>');
  // A single argument: a shell line (the hook passes the command this way). Several: each argument is quoted
  // (Unix: single quotes as soon as a shell character appears; Windows: double quotes around a space or a cmd special character).
  const ligne = commande.length === 1 ? commande[0] : commande.map(a => process.platform === 'win32' ? (/[\s&|<>^()]/.test(a) && !a.includes('"') ? `"${a}"` : a) : (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' '), max = Number(opts.lignes || 40), delai = Number(opts.delai || 1800);
  const b = fichierJournal('lancer'), t0 = Date.now(), fam = opts.brut ? null : F.famille(ligne);
  let f = b + '.txt'; for (let k = 2; fs.existsSync(f); k++) f = `${b}-${k}.txt`; // two runs in the same second do not share their output
  // git in English: the filters of lib/filtres.mjs read its English form.
  const code = await executer(ligne, process.cwd(), delai, f, fam?.startsWith('git-') ? { LC_ALL: 'C' } : {});
  const d = (Date.now() - t0) / 1000, sortie = lire(f);
  const l = sortie.split(/\r?\n/); if (l.at(-1) === '') l.pop();
  console.log(`code ${code}, ${secondes(d)}, ${l.length} lines, full output: ${f}`);
  let affiche = '', resume = false;
  const dire = t => { console.log(t); affiche += t + '\n'; };
  // Filter for the command's family (lib/filtres.mjs) or compacted JSON (lib/json.mjs); --raw: whole output, nothing filtered.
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
    if (!resume) { const e = lignesErreur(l); if (e.length) dire('errors:\n' + e.join('\n')); }
    dire(`last ${Math.min(15, l.length)} lines:\n` + l.slice(-15).join('\n'));
  }
  // With a summary, the "lancer" line is the worker call's (limits, tokens); otherwise a local line.
  // --crochet: launched by the agent's hook (lib/crochet.mjs); its savings are counted separately.
  if (!resume) noter({ cmd: opts.crochet ? 'crochet' : 'lancer', travailleur: 'local', resultat: 'ok', code, duree: Math.round(d), journal: f, famille: opts.brut ? 'brut' : filtre ? filtre.famille : 'autre', economise: Math.max(0, car4(sortie.length) - car4(affiche.length)) });
  return code;
}
function journal(n) {
  const l = entrees().filter(e => e.quand);
  for (const e of l.slice(-n)) console.log(`${new Date(e.quand).toLocaleString('sv-SE').slice(0, 16)}  ${String(e.cmd).padEnd(6)} ${String(e.travailleur).padEnd(larg())} ${e.resultat}${e.duree != null ? ` ${e.duree} s` : ''}`);
  const auj = jour(new Date()), compte = {};
  for (const e of l) if (jour(new Date(e.quand)) === auj) compte[e.travailleur] = (compte[e.travailleur] || 0) + 1;
  const eco = l.filter(e => jour(new Date(e.quand)) === auj).reduce((t, e) => t + (e.economise > 0 ? e.economise : 0), 0);
  console.log('today:', Object.entries(compte).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing', eco ? `· ~${eco} tokens saved for the chief` : '');
  return 0;
}

function competence(dossier) {
  if (!dossier) throw new Error("usage: skill <the agent's skills folder> (see README.md)");
  const dest = path.join(dossier.replace(/^~(?=$|[\\/])/, os.homedir()), 'delegate');
  fs.mkdirSync(dest, { recursive: true });
  const texte = lire(path.join(ICI, 'skill', 'delegate', 'SKILL.md')).replaceAll('<NISSYA>', ICI.replace(/\\/g, '/'));
  fs.writeFileSync(path.join(dest, 'SKILL.md'), texte);
  log(`skill installed: ${path.join(dest, 'SKILL.md')}`);
  return 0;
}

const AIDE = `nissya: delegate work to free models (see README.md)
  status                                     who is available
  probe [--via a,b] [--timeout 60]           one neutral question to each text worker: validates the keys
  bench [--via a,b] [--tasks t1,t2] [--agents] [--timeout s]   locally verified tasks (calc, json, code, error, review; agents: act)
  act --brief b.md [--in folder] [--check "cmd"] [--tries 2] [--via a,b] [--timeout s]
  text "question" [--file f|-]... [--out f] [--via a,b]
  video <public YouTube url | file> "question"
  summarize <file|-> [--instruction "…"] [--out f]   summary of a log or a long output
  run [--timeout s] [--lines n] [--summarize] [--raw] -- <command…>   runs, keeps the output, filters by command (tests, builds, git, listings, JSON); --raw: whole output
  hook install | remove | status ["command"] --settings <file>   PreToolUse hook: tests, builds, linters and installs go through run; the agent's settings file (or REGLAGES_AGENT, .env)
  review [--in folder] [--base ref]          review the diff (NOTHING if empty)
  map <folder> [--out f]                     project map (200 lines at most)
  manual "task" [--file f|-]… [--site name] [--wait s] [--verify "cmd"] [--out f] | manual --resume | manual --stdin   clipboard relay: you paste the prompt into the chat of your choice and copy the answer back (nothing automated)
  host add <name> <url> [--key k] [--model m] [--context n] | host remove <name> | host status   ephemeral GPU host (OpenAI-compatible endpoint, scripts/hote-cellule.sh), last in the text, summarize and map profiles
  brief new [code|doc|essais] [--out f]      brief template (brief.md, never overwrites)
  best --brief b.md --in repo --check "cmd" [--via a,b,c] [--n 3]   N agents in parallel, the first to pass wins
  queue add <nissya command…> | queue run | queue status | queue retry <id>   work queue
  pause [--duration 2h] [--via a,b] | resume suspends or restores calls to workers (code 5 during the pause)
  decisions [--all] | decisions close <id>   pending decisions: an agent stopped at its question
  answer <id> <choice|text> [--wait]         restarts the agent with the answer (resumes its session when possible)
  wake [--again] [--in folder]               opens the pilot agent if decisions are pending (REVEIL_COMMANDE, .env)
  dashboard [--port 4321]                    local dashboard (127.0.0.1); writes need TABLEAU_JETON
  options: --private (workers that do not train on your data), --no-cache (ignore the cache)
  help                                       this help
  log [n]                                    latest delegations
  skill <folder>                             installs the "delegate" skill in this folder
Exit codes: 0 ok, 1 error, 2 check failed, 3 decision required, 4 no worker, 5 global pause (wait for resume).
The former French command and option names (statut, lancer, --brut, ...) still work as aliases.`;
// English names -> internal (French) names. Persisted values keep the French names; the old names stay valid.
const CMDS = { status: 'statut', probe: 'sonder', bench: 'banc', act: 'agir', text: 'texte', summarize: 'resumer', run: 'lancer', hook: 'crochet', review: 'relire', map: 'carte',
  manual: 'manuel', host: 'hote', best: 'meilleur', queue: 'file', resume: 'reprendre', answer: 'repondre', wake: 'reveiller', dashboard: 'tableau', log: 'journal', skill: 'competence', help: 'aide' };
const SUBS = { file: { add: 'ajouter', run: 'executer', status: 'etat', retry: 'relancer' }, hote: { add: 'ajouter', remove: 'retirer', status: 'etat' },
  crochet: { rewrite: 'reecrire', install: 'installer', remove: 'retirer', status: 'etat' }, brief: { new: 'nouveau' }, decisions: { close: 'clore' } };
const FLAGS = { raw: 'brut', private: 'discret', 'no-cache': 'sans-cache', summarize: 'resumer', wait: 'attendre', all: 'tout', again: 'encore', resume: 'reprendre', in: 'dans', check: 'critere',
  tries: 'essais', timeout: 'delai', 'check-timeout': 'delai-critere', file: 'fichier', out: 'sortie', instruction: 'consigne', lines: 'lignes', tasks: 'taches', settings: 'reglages',
  duration: 'duree', key: 'cle', model: 'modele', context: 'contexte', verify: 'verifier' };
const DISPLAY = Object.fromEntries(Object.entries(FLAGS).map(([a, b]) => [b, a]));
// Options without a value (internal names).
const DRAPEAUX = new Set(['brut', 'discret', 'sans-cache', 'resumer', 'agents', 'crochet', 'attendre', 'tout', 'encore', 'reprendre', 'stdin']);
const OPTIONS = new Set(['brief', 'dans', 'critere', 'essais', 'delai', 'delai-critere', 'via', 'fichier', 'sortie', 'base', 'consigne', 'n', 'port', 'lignes', 'taches', 'reglages', 'duree', 'cle', 'modele', 'contexte', 'attendre', 'site', 'verifier']);
async function main() {
  let [cmd, ...r] = process.argv.slice(2), commande = [];
  if (cmd !== undefined && Object.hasOwn(CMDS, cmd)) cmd = CMDS[cmd];
  if (['aide', '--help', '-h'].includes(cmd)) { console.log(AIDE); return 0; }
  const sub = SUBS[cmd];
  if (sub && r[0] !== undefined && Object.hasOwn(sub, r[0])) r = [sub[r[0]], ...r.slice(1)];
  if (cmd === 'lancer') { const i = r.indexOf('--'); if (i >= 0) { commande = r.slice(i + 1); r = r.slice(0, i); } }
  const opts = { fichier: [] }, pos = [];
  // queue add: the queued command keeps its options (and its "--"); they are read when it runs.
  if (cmd === 'file' && r[0] === 'ajouter') { pos.push(...r); r = []; }
  for (let i = 0; i < r.length; i++) {
    if (!r[i].startsWith('--')) { pos.push(r[i]); continue; }
    const k = Object.hasOwn(FLAGS, r[i].slice(2)) ? FLAGS[r[i].slice(2)] : r[i].slice(2), nom = DISPLAY[k] || k;
    if (DRAPEAUX.has(k) && !(k === 'attendre' && cmd === 'manuel')) opts[k] = true; // manual: --wait takes a number of seconds
    else if (!OPTIONS.has(k)) throw new Error(`unknown option --${nom} (node nissya.mjs help)`);
    else if (r[i + 1] === undefined) throw new Error(`--${nom} expects a value`);
    else if (k === 'fichier') opts.fichier.push(r[++i]);
    else opts[k] = r[++i];
  }
  // Numbers: "--timeout 30s" would give NaN, and a NaN timeout kills the command at once.
  for (const k of ['essais', 'delai', 'delai-critere', 'lignes', 'n']) if (opts[k] !== undefined && !(Number(opts[k]) > 0)) throw new Error(`--${DISPLAY[k] || k} expects a positive number (got: ${opts[k]})`);
  // lib/ modules: each default-exports async (cmd, pos, opts, ctx) => exit code.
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
main().then(c => { process.exitCode = c ?? 0; }, e => { log('error:', e.message); process.exitCode = 1; });
