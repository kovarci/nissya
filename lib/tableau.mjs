// Tableau de bord local : node nissya.mjs tableau [--port 4321]. Lecture seule, 127.0.0.1 uniquement.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const J = 86400000;
const pad = n => String(n).padStart(2, '0');
const jourLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ajoute = (a, b) => { for (const k in b) a[k] = (a[k] || 0) + b[k]; return a; };
const COMPTES = new Set(['ok', 'echec', 'quota', 'decision']);
const HOTES = new Set(['127.0.0.1', 'localhost']);

function lireJournal(ctx) {
  return ctx.lire(path.join(ctx.JOURNAL, 'journal.jsonl')).split('\n').filter(Boolean)
    .map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(e => e && e.quand);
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
  if (!racine || !fs.existsSync(racine)) return { disponible: false, indication: 'Variable HISTORIQUE_AGENT non définie : consommation de l\'orchestrateur indisponible.' };
  const uniques = new Map(), libres = [];
  for (const f of fichiersJsonl(racine, Date.now() - 8 * J)) {
    for (const x of await lireTranscription(f, racine)) {
      if (!x.cle) { libres.push(x); continue; }
      const p = uniques.get(x.cle);
      if (!p || x.sortie >= p.sortie) uniques.set(x.cle, x); // un message tient sur plusieurs lignes : on garde la plus complète
    }
  }
  const jours = {}, projets = {}, modeles = {};
  for (const x of [...uniques.values(), ...libres]) {
    const v = { entree: x.entree, sortie: x.sortie, cache_lecture: x.cache_lecture, cache_creation: x.cache_creation };
    ajoute(jours[x.jour] ||= {}, v); ajoute(projets[x.projet] ||= {}, v); ajoute(modeles[x.modele] ||= {}, v);
  }
  const liste = o => Object.entries(o).map(([nom, v]) => ({ nom, ...v })).sort((a, b) => (b.entree + b.sortie + b.cache_creation) - (a.entree + a.sortie + a.cache_creation));
  return { disponible: true, par_jour: Object.entries(jours).map(([jour, v]) => ({ jour, ...v })).sort((a, b) => a.jour < b.jour ? -1 : 1),
    par_projet: liste(projets), par_modele: liste(modeles) };
}

// ---------- état des fournisseurs ----------
async function construire(ctx) {
  const maintenant = Date.now(), j = jourLocal(new Date()), limiteSemaine = maintenant - 7 * J;
  const lignes = lireJournal(ctx), pauses = ctx.lireEtat();
  const vide = () => ({ appels: 0, ok: 0, echec: 0, quota: 0, decision: 0, cache: 0, entree: 0, sortie: 0, duree: 0, nd: 0 });
  const eco = { jour: 0, semaine: 0, total: 0 };
  const stats = {};
  // Économies estimées (hors résumés `meilleur`, jamais négatives) : jours calendaires locaux.
  const jourAvant = n => { const d = new Date(); d.setDate(d.getDate() - n); return jourLocal(d); };
  const d7 = jourAvant(6), d30 = jourAvant(29);
  const economies = { jour: 0, sept_jours: 0, trente_jours: 0, total: 0, par_commande: {}, par_travailleur: {} };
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
    }
    if (e.cmd === 'meilleur') continue; // résumé : les appels de ses agir sont déjà comptés
    if (ja && ja[e.resultat] !== undefined) ja[e.resultat]++;
    const s = stats[e.travailleur] ||= { jour: vide(), semaine: vide(), rpj: 0, tpj: 0 };
    for (const [cle, ok] of [['jour', jourLocal(new Date(t)) === j], ['semaine', t >= limiteSemaine]]) {
      if (!ok) continue;
      const a = s[cle]; a.appels++; if (a[e.resultat] !== undefined) a[e.resultat]++;
      if (e.jetons) { a.entree += e.jetons.entree || 0; a.sortie += e.jetons.sortie || 0; }
      if (typeof e.duree === 'number') { a.duree += e.duree; a.nd++; }
    }
    if (COMPTES.has(e.resultat) && t >= maintenant - J) { s.rpj++; s.tpj += e.jetons ? (e.jetons.entree || 0) + (e.jetons.sortie || 0) : 0; }
  }
  const fin = a => { const { duree, nd, ...r } = a; return { ...r, duree_moy: nd ? Math.round(duree / nd * 10) / 10 : null }; };
  const fournisseurs = Object.entries(ctx.cfg.workers || {}).map(([nom, w]) => {
    const s = stats[nom] || { jour: vide(), semaine: vide(), rpj: 0, tpj: 0 }, l = w.limites || {};
    const p = pauses[nom];
    return { nom, type: w.type, modele: w.modele || null, etat: ctx.etat(nom), pause: p && p.jusqua > maintenant ? { jusqua: p.jusqua, raison: p.raison || null } : null,
      limites: { rpm: l.rpm ?? null, rpj: l.rpj ?? null, tpm: l.tpm ?? null, tpj: l.tpj ?? null },
      jour: fin(s.jour), semaine: fin(s.semaine),
      restant: { rpj: l.rpj != null ? Math.max(0, l.rpj - s.rpj) : null, tpj: l.tpj != null ? Math.max(0, l.tpj - s.tpj) : null } };
  });
  // Sortie purgée (journal_jours) : plus de lien.
  const lien = e => e.journal && fs.existsSync(e.journal) ? `/journal?f=${encodeURIComponent(e.journal)}` : null;
  const dernieres = lignes.slice(-30).reverse().map(e => ({ quand: e.quand, cmd: e.cmd, travailleur: e.travailleur, resultat: e.resultat, duree: e.duree ?? null,
    dans: e.dans || null, lien: lien(e) }));
  const decisions = lignes.filter((e, i) => e.resultat === 'decision' && !lignes.slice(i + 1).some(x => x.cmd === 'agir' && x.resultat === 'ok' && x.dans === e.dans))
    .map(e => ({ quand: e.quand, travailleur: e.travailleur, dans: e.dans || null, lien: lien(e) }));
  const c = await chef();
  economies.par_travailleur = Object.entries(economies.par_travailleur).map(([nom, jetons]) => ({ nom, jetons })).sort((a, b) => b.jetons - a.jetons).slice(0, 5);
  // Ratio : économies des 7 derniers jours calendaires / consommation de l'orchestrateur sur les mêmes jours (sans cache lu).
  economies.ratio_chef_7j = null;
  if (c.disponible) {
    const conso = c.par_jour.filter(x => x.jour >= d7).reduce((a, x) => a + x.entree + x.sortie + x.cache_creation, 0);
    if (conso > 0) economies.ratio_chef_7j = Math.round(economies.sept_jours / conso * 1000) / 1000;
  }
  return { fournisseurs, dernieres, decisions, economise: eco, economies, activite: Object.values(activite), chef: c };
}

export default async function tableau(cmd, pos, opts, ctx) {
  const page = fs.readFileSync(path.join(ICI, 'tableau.html'), 'utf8');
  const racine = path.resolve(ctx.JOURNAL), port = opts.port === undefined ? 4321 : Number(opts.port);
  const serveur = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://127.0.0.1');
    const envoie = (code, type, corps) => { r.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }); r.end(corps); };
    try {
      // Hôte local seulement : une page web ne peut pas lire ce serveur par rebond DNS.
      if (!HOTES.has((q.headers.host || '').replace(/:\d+$/, ''))) return envoie(403, 'text/plain', 'Hôte refusé');
      if (q.method !== 'GET') return envoie(405, 'text/plain', 'Méthode refusée');
      if (u.pathname === '/') return envoie(200, 'text/html', page);
      if (u.pathname === '/api/etat') return envoie(200, 'application/json', JSON.stringify(await construire(ctx)));
      if (u.pathname === '/journal') {
        const f = u.searchParams.get('f') || '';
        let reel; try { reel = fs.realpathSync(path.resolve(f)); } catch { return envoie(404, 'text/plain', 'Introuvable'); }
        let base = racine; try { base = fs.realpathSync(racine); } catch {}
        if (!(reel === base || reel.startsWith(base + path.sep)) || !fs.statSync(reel).isFile()) return envoie(403, 'text/plain', 'Accès refusé');
        return envoie(200, 'text/plain', fs.readFileSync(reel, 'utf8'));
      }
      envoie(404, 'text/plain', 'Introuvable');
    } catch (e) { envoie(500, 'text/plain', 'Erreur : ' + e.message); }
  });
  await new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, '127.0.0.1', ok); });
  ctx.log(`tableau : http://127.0.0.1:${serveur.address().port}/`);
  return new Promise(() => {}); // tourne jusqu'à l'arrêt du processus
}
