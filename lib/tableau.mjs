// Local dashboard: node nissya.mjs dashboard [--port 4321]. Listens on 127.0.0.1 only; no tunnel is bundled.
// Accès :
// - requête locale (Host 127.0.0.1 ou localhost, sans en-tête de proxy) : lectures sans jeton ;
// - toute autre requête (tunnel, proxy, nom d'hôte de TABLEAU_HOTES) : jeton exigé pour /api/* et /journal ; la page est toujours servie ;
// - écritures (pause, reprise, décisions) : toujours le jeton TABLEAU_JETON (Bearer, 16 caractères au moins), en JSON, depuis la même origine.
//   Sans jeton valide le tableau reste en lecture seule et TABLEAU_HOTES est ignoré.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import * as D from './decisions.mjs';
import * as EC from './encours.mjs';
import * as P from './pause.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const J = 86400000;
const pad = n => String(n).padStart(2, '0');
const jourLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ajoute = (a, b) => { for (const k in b) a[k] = (a[k] || 0) + b[k]; return a; };
const COMPTES = new Set(['ok', 'echec', 'quota', 'decision']);
const RESULTATS = new Set([...COMPTES, 'cache']); // résultats comptés par jour (une autre valeur ne touche à aucun compteur)
const HOTES_LOCAUX = ['127.0.0.1', 'localhost'];
// En-têtes qu'ajoutent les proxys et les tunnels : un seul suffit à rendre la requête distante, même si Host dit « localhost ».
const ENTETES_PROXY = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'cf-ray', 'tailscale-user-login', 'via'];
const JETON_MIN = 16, CORPS_MAX = 16 * 1024, REPONSE_MAX = 4000, ECHECS_MAX = 10, ECHECS_FENETRE = 60000;
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Réponse d'erreur : code HTTP, message, en-têtes en plus.
class Refus extends Error { constructor(code, message, entetes) { super(message); this.code = code; this.entetes = entetes || {}; } }
const hoteDe = q => String(q.headers.host || '').toLowerCase().replace(/:\d+$/, '');
// TABLEAU_HOTES : noms d'hôte séparés par des virgules (« nom », « nom:port » ou « https://nom/ » acceptés).
const hotesDe = brut => String(brut || '').split(',').map(s => s.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/:].*$/, '')).filter(s => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(s));
const estLocal = q => HOTES_LOCAUX.includes(hoteDe(q)) && !ENTETES_PROXY.some(n => n in q.headers);
const empreinte = s => crypto.createHash('sha256').update(String(s)).digest();
const memeJeton = (a, b) => crypto.timingSafeEqual(empreinte(a), empreinte(b)); // deux condensats de même taille : durée indépendante du contenu
const memeOrigine = (origine, hote) => { try { return new URL(origine).host.toLowerCase() === String(hote || '').toLowerCase(); } catch { return false; } };

function lireJournal(ctx) {
  return ctx.lire(path.join(ctx.JOURNAL, 'journal.jsonl')).split('\n').filter(Boolean)
    .map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(e => e && e.quand && !isNaN(Date.parse(e.quand))); // date illisible : la ligne compterait dans « 7 jours »
}

// ---------- consommation de l'orchestrateur (transcriptions JSONL) ----------
const cacheFichiers = new Map();
function* fichiersJsonl(dir, depuis) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* fichiersJsonl(p, depuis);
    else if (e.name.endsWith('.jsonl')) { try { const s = fs.statSync(p); if (s.mtimeMs >= depuis) yield { p, mtime: s.mtimeMs, taille: s.size }; } catch {} }
  }
}
async function lireTranscription(f, racine) {
  const c = cacheFichiers.get(f.p);
  if (c && c.mtime === f.mtime && c.taille === f.taille) return c.lignes;
  const projet = path.relative(racine, f.p).split(path.sep)[0].replace(/\.jsonl$/, '');
  const lignes = [];
  const rl = readline.createInterface({ input: fs.createReadStream(f.p, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const l of rl) {
    if (!l.includes('"usage"')) continue;
    let o; try { o = JSON.parse(l); } catch { continue; }
    const m = o && o.message, u = m && m.usage;
    if (!u || !o.timestamp) continue;
    const d = new Date(o.timestamp); if (isNaN(d)) continue;
    lignes.push({ cle: m.id || o.requestId ? `${m.id}|${o.requestId}` : null, jour: jourLocal(d), projet, modele: m.model || 'inconnu',
      entree: u.input_tokens || 0, sortie: u.output_tokens || 0, cache_lecture: u.cache_read_input_tokens || 0, cache_creation: u.cache_creation_input_tokens || 0 });
  }
  cacheFichiers.set(f.p, { mtime: f.mtime, taille: f.taille, lignes });
  return lignes;
}
async function chef() {
  const racine = (process.env.HISTORIQUE_AGENT || '').replace(/^~(?=$|[\\/])/, os.homedir());
  if (!racine || !fs.existsSync(racine)) return { disponible: false, indication: 'HISTORIQUE_AGENT is not set: orchestrator usage is unavailable.' };
  const uniques = new Map(), libres = [], vus = new Set();
  for (const f of fichiersJsonl(racine, Date.now() - 8 * J)) {
    vus.add(f.p);
    for (const x of await lireTranscription(f, racine)) {
      if (!x.cle) { libres.push(x); continue; }
      const p = uniques.get(x.cle);
      if (!p || x.sortie >= p.sortie) uniques.set(x.cle, x); // un message tient sur plusieurs lignes : on garde la plus complète
    }
  }
  for (const p of cacheFichiers.keys()) if (!vus.has(p)) cacheFichiers.delete(p); // fichiers sortis de la fenêtre : le cache ne grossit pas sans fin
  const jours = Object.create(null), projets = Object.create(null), modeles = Object.create(null);
  for (const x of [...uniques.values(), ...libres]) {
    const v = { entree: x.entree, sortie: x.sortie, cache_lecture: x.cache_lecture, cache_creation: x.cache_creation };
    ajoute(jours[x.jour] ||= {}, v); ajoute(projets[x.projet] ||= {}, v); ajoute(modeles[x.modele] ||= {}, v);
  }
  const liste = o => Object.entries(o).map(([nom, v]) => ({ nom, ...v })).sort((a, b) => (b.entree + b.sortie + b.cache_creation) - (a.entree + a.sortie + a.cache_creation));
  return { disponible: true, par_jour: Object.entries(jours).map(([jour, v]) => ({ jour, ...v })).sort((a, b) => a.jour < b.jour ? -1 : 1),
    par_projet: liste(projets), par_modele: liste(modeles) };
}

// ---------- état des fournisseurs ----------
async function construire(ctx, ecriture) {
  const maintenant = Date.now(), j = jourLocal(new Date()), limiteSemaine = maintenant - 7 * J;
  const lignes = lireJournal(ctx), pauses = ctx.lireEtat();
  const vide = () => ({ appels: 0, ok: 0, echec: 0, quota: 0, decision: 0, cache: 0, entree: 0, sortie: 0, duree: 0, nd: 0 });
  const eco = { jour: 0, semaine: 0, total: 0 };
  const stats = Object.create(null); // clés venues du journal (« constructor », « __proto__ ») : sans prototype
  // Économies estimées (hors résumés `meilleur`, jamais négatives) : jours calendaires locaux.
  const jourAvant = n => { const d = new Date(); d.setDate(d.getDate() - n); return jourLocal(d); };
  const d7 = jourAvant(6), d30 = jourAvant(29);
  const economies = { jour: 0, sept_jours: 0, trente_jours: 0, total: 0, par_commande: Object.create(null), par_travailleur: Object.create(null), par_famille: Object.create(null), allege: { total: 0, sept_jours: 0 } };
  // Activité des 14 derniers jours (jours calendaires locaux), tous travailleurs confondus.
  const activite = {};
  for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); activite[jourLocal(d)] = { jour: jourLocal(d), ok: 0, echec: 0, quota: 0, cache: 0, decision: 0, economise: 0 }; }
  for (const e of lignes) {
    const t = Date.parse(e.quand), n = e.economise > 0 ? e.economise : 0;
    eco.total += n; if (t >= limiteSemaine) eco.semaine += n; if (jourLocal(new Date(t)) === j) eco.jour += n;
    const ja = activite[jourLocal(new Date(t))];
    if (ja) ja.economise += n;
    if (e.cmd !== 'meilleur' && n > 0) {
      const jl = jourLocal(new Date(t));
      economies.total += n; if (jl >= d30) economies.trente_jours += n; if (jl >= d7) economies.sept_jours += n; if (jl === j) economies.jour += n;
      economies.par_commande[e.cmd] = (economies.par_commande[e.cmd] || 0) + n;
      economies.par_travailleur[e.travailleur] = (economies.par_travailleur[e.travailleur] || 0) + n;
      if (e.famille) economies.par_famille[e.famille] = (economies.par_famille[e.famille] || 0) + n; // filtres de lancer : famille de la commande
    }
    // JSON compacté avant l'envoi à un travailleur (texte, resumer) : jetons d'entrée en moins, comptés à part (ni total ni ratio).
    if (e.cmd !== 'meilleur' && e.allege > 0) { economies.allege.total += e.allege; if (jourLocal(new Date(t)) >= d7) economies.allege.sept_jours += e.allege; }
    if (e.cmd === 'meilleur') continue; // résumé : les appels de ses agir sont déjà comptés
    if (ja && RESULTATS.has(e.resultat)) ja[e.resultat]++;
    const s = stats[e.travailleur] ||= { jour: vide(), semaine: vide(), rpj: 0, tpj: 0, recents: [] };
    if (RESULTATS.has(e.resultat)) { s.recents.push(e.resultat); if (s.recents.length > 12) s.recents.shift(); }
    if (COMPTES.has(e.resultat)) s.derniere = { resultat: e.resultat, quand: e.quand, erreur: e.erreur ? String(e.erreur).slice(0, 200) : null };
    for (const [cle, ok] of [['jour', jourLocal(new Date(t)) === j], ['semaine', t >= limiteSemaine]]) {
      if (!ok) continue;
      const a = s[cle]; a.appels++; if (RESULTATS.has(e.resultat)) a[e.resultat]++;
      if (e.jetons) { a.entree += e.jetons.entree || 0; a.sortie += e.jetons.sortie || 0; }
      if (typeof e.duree === 'number') { a.duree += e.duree; a.nd++; }
    }
    if (COMPTES.has(e.resultat) && t >= maintenant - J) { s.rpj++; s.tpj += e.jetons ? (e.jetons.entree || 0) + (e.jetons.sortie || 0) : 0; }
  }
  const fin = a => { const { duree, nd, ...r } = a; return { ...r, duree_moy: nd ? Math.round(duree / nd * 10) / 10 : null }; };
  // Quota partagé : les entrées d'un même compte additionnent leurs appels des dernières 24 h (comme le routage).
  const compteDe = n => ctx.cfg.workers?.[n]?.compte || n, parCompte = Object.create(null);
  for (const [n, s] of Object.entries(stats)) { const k = compteDe(n), a = parCompte[k] ||= { rpj: 0, tpj: 0 }; a.rpj += s.rpj; a.tpj += s.tpj; }
  const fournisseurs = Object.entries(ctx.cfg.workers || {}).map(([nom, w]) => {
    const s = stats[nom] || { jour: vide(), semaine: vide(), rpj: 0, tpj: 0, recents: [] }, l = w.limites || {};
    const p = pauses[nom];
    return { nom, type: w.type, modele: w.modele || null, etat: ctx.etat(nom), pause: p && p.jusqua > maintenant ? { depuis: p.depuis ?? null, jusqua: p.jusqua, raison: p.raison || null } : null,
      compte: w.compte || null, derniere: s.derniere || null, recents: s.recents,
      limites: { rpm: l.rpm ?? null, rpj: l.rpj ?? null, tpm: l.tpm ?? null, tpj: l.tpj ?? null },
      jour: fin(s.jour), semaine: fin(s.semaine),
      restant: { rpj: l.rpj != null ? Math.max(0, l.rpj - s.rpj) : null, tpj: l.tpj != null ? Math.max(0, l.tpj - s.tpj) : null },
      restant_compte: (c => ({ rpj: l.rpj != null ? Math.max(0, l.rpj - c.rpj) : null, tpj: l.tpj != null ? Math.max(0, l.tpj - c.tpj) : null }))(parCompte[compteDe(nom)] || { rpj: 0, tpj: 0 }) };
  });
  const dernieres = lignes.slice(-30).reverse().map(e => ({ quand: e.quand, cmd: e.cmd, travailleur: e.travailleur, resultat: e.resultat, duree: e.duree ?? null,
    dans: e.dans || null, lien: lienJournal(e.journal) }));
  const c = await chef();
  economies.par_famille = Object.entries(economies.par_famille).map(([nom, jetons]) => ({ nom, jetons })).sort((a, b) => b.jetons - a.jetons);
  economies.par_travailleur = Object.entries(economies.par_travailleur).map(([nom, jetons]) => ({ nom, jetons })).sort((a, b) => b.jetons - a.jetons).slice(0, 5);
  // Ratio : économies des 7 derniers jours calendaires / consommation de l'orchestrateur sur les mêmes jours (sans cache lu).
  economies.ratio_chef_7j = null;
  if (c.disponible) {
    const conso = c.par_jour.filter(x => x.jour >= d7).reduce((a, x) => a + x.entree + x.sortie + x.cache_creation, 0);
    if (conso > 0) economies.ratio_chef_7j = Math.round(economies.sept_jours / conso * 1000) / 1000;
  }
  return { fournisseurs, dernieres, decisions: decisionsOuvertes(ctx), pause: infoPause(P.lire(ctx.JOURNAL)), ecriture: { possible: ecriture },
    economise: eco, economies, activite: Object.values(activite), chef: c, en_cours: EC.lister(ctx.JOURNAL), pause_quota_min: ctx.cfg.pause_quota_min ?? 60 };
}

// ---------- décisions et pause : lecture ----------
// Sortie purgée (journal_jours) : plus de lien.
const lienJournal = f => f && fs.existsSync(f) ? `/journal?f=${encodeURIComponent(f)}` : null;
const infoPause = g => g && { depuis: g.depuis, jusqua: g.jusqua ?? null, via: g.via?.length ? g.via : null, par: g.par ?? null, texte: P.texte(g) };
const RANG = { attente: 0, reponse: 1, relance: 2 };
// Décisions de la boîte qui ne sont pas closes : celles qui attendent d'abord (la plus ancienne en tête), puis les réponses, puis les relances.
function decisionsOuvertes(ctx) {
  return D.lister(ctx.JOURNAL).map(d => ({ d, statut: D.effectif(d) })).filter(x => x.statut !== 'close')
    .sort((a, b) => (RANG[a.statut] ?? 3) - (RANG[b.statut] ?? 3) || Date.parse(a.d.cree) - Date.parse(b.d.cree))
    .map(({ d, statut }) => ({ id: d.id, statut, cmd: d.cmd, travailleur: d.travailleur, question: d.question, options: d.options || [], dossier: d.dossier, cree: d.cree,
      session: !!d.session, reponse: d.reponse ? { texte: d.reponse.texte, option: d.reponse.option ?? null, quand: d.reponse.quand, par: d.reponse.par ?? null } : null,
      relance: d.relance ? { debut: d.relance.debut, mode: d.relance.mode } : null,
      lien: lienJournal(d.sortie), lien_relance: lienJournal(path.join(ctx.JOURNAL, 'decisions', `${d.id}.log`)) }));
}

// ---------- écritures : pause, reprise, décisions ----------
function actionPause(ctx, corps) {
  let ms = null;
  if (corps.duree !== undefined && corps.duree !== null && corps.duree !== '') {
    if (typeof corps.duree !== 'string' && typeof corps.duree !== 'number') throw new Refus(400, 'duree: a text (30m, 2h, 1h30) or a number of minutes is expected');
    if (!(ms = P.duree(String(corps.duree)))) throw new Refus(400, `unreadable or out-of-range duration (1 s to 30 days): ${String(corps.duree).slice(0, 40)}`);
  }
  let via = null;
  if (corps.via !== undefined && corps.via !== null) {
    if (!Array.isArray(corps.via) || corps.via.length > 100 || corps.via.some(n => typeof n !== 'string')) throw new Refus(400, 'via: a list of worker names is expected');
    via = [...new Set(corps.via.map(n => n.trim()).filter(Boolean))];
    const inconnus = via.filter(n => !Object.hasOwn(ctx.cfg.workers || {}, n));
    if (inconnus.length) throw new Refus(400, `unknown worker: ${inconnus.slice(0, 5).join(', ').slice(0, 200)}`);
  }
  const g = P.poser(ctx.JOURNAL, { duree: ms, via, par: 'tableau' });
  ctx.log(`dashboard: ${P.texte(g)}`);
  return { pause: infoPause(g) };
}
function actionReprendre(ctx) {
  const avant = P.reprendre(ctx.JOURNAL);
  ctx.log(avant ? `dashboard: resume, ${P.texte(avant)} lifted` : 'dashboard: resume requested, no pause in progress');
  return { avant: infoPause(avant) };
}
function decisionDe(ctx, id) {
  const d = D.trouver(ctx.JOURNAL, id);
  if (!d || d.id !== id) throw new Refus(404, 'Decision not found');
  return d;
}
function actionRepondre(ctx, id, corps) {
  const d = decisionDe(ctx, id), saisie = typeof corps.reponse === 'string' ? corps.reponse.trim() : '';
  if (!saisie) throw new Refus(400, 'reponse: a non-empty text is expected (an option number or free text)');
  if (saisie.length > REPONSE_MAX) throw new Refus(400, `reponse: ${REPONSE_MAX} characters at most`);
  const e = D.effectif(d);
  if (e !== 'attente') throw new Refus(409, e === 'close' ? 'Decision already closed' : e === 'relance' ? 'Restart already in progress' : 'Decision already answered');
  const r = D.repondre(ctx.JOURNAL, d.id, { ...D.resoudre(d, saisie), quand: new Date().toISOString(), par: 'tableau' });
  if (!r) throw new Refus(409, 'Decision already answered'); // une autre réponse est arrivée entre-temps
  ctx.log(`dashboard: answer to ${d.id} saved (${r.reponse.option ? `option ${r.reponse.option}` : 'free text'})`);
  return { id: d.id, statut: 'reponse', reponse: { texte: r.reponse.texte, option: r.reponse.option, quand: r.reponse.quand },
    relance: relancer(ctx, d.id) ? 'lancee' : 'non_lancee', attend_reprise: P.vise(P.lire(ctx.JOURNAL)) };
}
function actionClore(ctx, id) {
  const d = decisionDe(ctx, id), e = D.effectif(d);
  if (e === 'close') throw new Refus(409, 'Decision already closed');
  if (e === 'relance') throw new Refus(409, 'Restart in progress: the decision will be closed when it ends');
  if (!D.clore(ctx.JOURNAL, d.id, 'tableau')) throw new Refus(409, 'Decision already closed');
  ctx.log(`dashboard: decision ${d.id} closed, no restart`);
  return { id: d.id, statut: 'close' };
}
// La réponse est déjà dans la boîte ; `repondre <id> --attendre` relance l'agent (il attend la fin d'une pause générale) dans un processus détaché,
// dont la sortie va dans journal/decisions/<id>.log. NISSYA_RELANCE_FICHIER (essais) : la commande est écrite dans ce fichier au lieu d'être lancée.
function relancer(ctx, id) {
  const commande = { programme: process.execPath, args: [path.join(ctx.ICI, 'nissya.mjs'), 'repondre', id, '--attendre'] };
  if (process.env.NISSYA_RELANCE_FICHIER) { fs.writeFileSync(process.env.NISSYA_RELANCE_FICHIER, JSON.stringify(commande)); return true; }
  try {
    const dossier = path.join(ctx.JOURNAL, 'decisions');
    fs.mkdirSync(dossier, { recursive: true });
    const sortie = fs.openSync(path.join(dossier, `${id}.log`), 'a');
    try {
      fs.writeSync(sortie, `--- ${new Date().toISOString()}: restart of ${id} ---\n`);
      const env = { ...process.env }; delete env.TABLEAU_JETON; // le jeton du tableau n'a rien à faire dans l'environnement d'un agent
      const p = spawn(commande.programme, commande.args, { cwd: ctx.ICI, env, stdio: ['ignore', sortie, sortie], detached: true, windowsHide: true });
      p.on('error', e => ctx.log(`restart of ${id} failed: ${e.message}`));
      p.unref();
    } finally { fs.closeSync(sortie); }
    return true;
  } catch (e) { ctx.log(`restart of ${id} failed: ${e.message}`); return false; }
}

// Corps d'une requête : 16 Ko au plus, lu seulement après le contrôle du jeton, de l'origine et du type.
function lireCorps(q) {
  return new Promise((ok, ko) => {
    if (Number(q.headers['content-length']) > CORPS_MAX) { q.resume(); return ko(new Refus(413, `Body too large (${CORPS_MAX / 1024} KB at most)`, { connection: 'close' })); }
    const morceaux = []; let total = 0, refuse = false;
    q.on('data', d => {
      if (refuse) return; // la suite est lue et jetée, sans être gardée
      total += d.length;
      if (total > CORPS_MAX) { refuse = true; ko(new Refus(413, `Body too large (${CORPS_MAX / 1024} KB at most)`, { connection: 'close' })); } else morceaux.push(d);
    });
    q.on('end', () => ok(Buffer.concat(morceaux).toString('utf8')));
    q.on('error', ko);
  });
}

export default async function tableau(cmd, pos, opts, ctx) {
  const page = fs.readFileSync(path.join(ICI, 'tableau.html'), 'utf8'), pageModeles = fs.readFileSync(path.join(ICI, 'modeles.html'), 'utf8');
  const racine = path.resolve(ctx.JOURNAL), port = opts.port === undefined ? 4321 : Number(opts.port);
  // Jeton des écritures (lu au démarrage) : 16 caractères au moins, sinon lecture seule.
  const jeton = String(process.env.TABLEAU_JETON || '').trim(), ecriture = jeton.length >= JETON_MIN, supplement = hotesDe(process.env.TABLEAU_HOTES);
  // Noms d'hôte d'un tunnel : pris en compte seulement si un jeton valide protège l'accès.
  const hotes = new Set([...HOTES_LOCAUX, ...(ecriture ? supplement : [])]);
  if (!ecriture) ctx.log(jeton ? `TABLEAU_JETON too short (${JETON_MIN} characters at least): dashboard is read-only` : 'TABLEAU_JETON not set: dashboard is read-only (see README)');
  if (supplement.length && !ecriture) ctx.log('TABLEAU_HOTES ignored: it needs a valid token');
  const echecs = []; // instants (ms) des échecs d'authentification de la dernière minute

  // Lève un refus sauf si la requête présente le bon jeton. 10 échecs par minute au plus : ensuite 429, même avec le bon jeton.
  const exigerJeton = (q, ecrit) => {
    if (!ecriture) throw new Refus(403, `${ecrit ? 'Writing' : 'Remote access'} disabled: TABLEAU_JETON missing or too short (${JETON_MIN} characters at least)`);
    const t = Date.now();
    while (echecs.length && echecs[0] <= t - ECHECS_FENETRE) echecs.shift();
    if (echecs.length >= ECHECS_MAX) throw new Refus(429, 'Too many authentication failures: try again in a minute', { 'retry-after': String(Math.max(1, Math.ceil((echecs[0] + ECHECS_FENETRE - t) / 1000))) });
    const present = q.headers.authorization, m = /^Bearer[ \t]+(.+?)[ \t]*$/i.exec(present || '');
    if (m && memeJeton(m[1], jeton)) return;
    if (present) { echecs.push(t); ctx.log(`dashboard: token rejected (${echecs.length} failure(s) in the last minute)`); }
    throw new Refus(401, 'Token required or rejected', { 'www-authenticate': 'Bearer realm="nissya"' });
  };

  async function lecture(q, u, envoie) {
    if (u.pathname === '/') return envoie(200, 'text/html', page, { 'content-security-policy': CSP }); // aucune donnée : toujours servie
    if (u.pathname === '/modeles') return envoie(200, 'text/html', pageModeles, { 'content-security-policy': CSP });
    if (u.pathname !== '/api/etat' && u.pathname !== '/journal') throw new Refus(404, 'Not found');
    if (!estLocal(q)) exigerJeton(q, false);
    if (u.pathname === '/api/etat') return envoie(200, 'application/json', JSON.stringify(await construire(ctx, ecriture)));
    const f = u.searchParams.get('f') || '';
    let reel; try { reel = fs.realpathSync(path.resolve(f)); } catch { throw new Refus(404, 'Not found'); }
    let base = racine; try { base = fs.realpathSync(racine); } catch {}
    if (!(reel === base || reel.startsWith(base + path.sep)) || !fs.statSync(reel).isFile()) throw new Refus(403, 'Access denied');
    return envoie(200, 'text/plain', fs.readFileSync(reel, 'utf8'));
  }

  // Écritures : jeton, origine, route, type de contenu, corps (16 Ko au plus), puis l'action.
  async function ecrit(q, u, envoie) {
    exigerJeton(q, true);
    if (q.headers.origin !== undefined && !memeOrigine(q.headers.origin, q.headers.host)) throw new Refus(403, 'Origin refused');
    let action, m;
    if (u.pathname === '/api/pause') action = corps => actionPause(ctx, corps);
    else if (u.pathname === '/api/reprendre') action = () => actionReprendre(ctx);
    else if ((m = /^\/api\/decisions\/([^/]+)\/(repondre|clore)$/.exec(u.pathname))) {
      let id; try { id = decodeURIComponent(m[1]); } catch { throw new Refus(404, 'Not found'); }
      action = m[2] === 'repondre' ? corps => actionRepondre(ctx, id, corps) : () => actionClore(ctx, id);
    } else throw new Refus(404, 'Not found');
    if (!/^application\/json[ \t]*(;|$)/i.test(q.headers['content-type'] || '')) throw new Refus(415, 'Content-Type: application/json expected');
    const texte = await lireCorps(q);
    let corps = {};
    if (texte.trim()) { try { corps = JSON.parse(texte); } catch { throw new Refus(400, 'Unreadable JSON body'); } }
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw new Refus(400, 'A JSON object is expected');
    envoie(200, 'application/json', JSON.stringify({ ok: true, ...action(corps) }));
  }

  const serveur = http.createServer(async (q, r) => {
    let api = false;
    const envoie = (code, type, corps, plus = {}) => {
      r.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', ...plus });
      r.end(corps);
    };
    try {
      let u; try { u = new URL(q.url, 'http://127.0.0.1'); } catch { throw new Refus(400, 'Unreadable address'); }
      api = u.pathname.startsWith('/api/');
      // Hôte connu seulement : une page web ne peut pas lire ce serveur par rebond DNS.
      if (!hotes.has(hoteDe(q))) throw new Refus(403, 'Host refused');
      if (q.method === 'GET') return await lecture(q, u, envoie);
      if (q.method === 'POST') return await ecrit(q, u, envoie);
      throw new Refus(405, 'Method refused', { allow: 'GET, POST' });
    } catch (e) {
      if (r.headersSent) return r.end();
      if (e instanceof Refus) return envoie(e.code, api ? 'application/json' : 'text/plain', api ? JSON.stringify({ erreur: e.message }) : e.message, e.entetes);
      envoie(500, 'text/plain', 'Error: ' + e.message);
    }
  });
  await new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, '127.0.0.1', ok); });
  ctx.log(`dashboard: http://127.0.0.1:${serveur.address().port}/`);
  return new Promise(() => {}); // tourne jusqu'à l'arrêt du processus
}
