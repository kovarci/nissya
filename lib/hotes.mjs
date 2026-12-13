// Hôtes éphémères : un point d'accès compatible OpenAI (le serveur d'un notebook GPU derrière un tunnel) inscrit dans journal/hotes.json.
//   hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n] | hote retirer <nom> | hote etat
// Au chargement, nissya.mjs fusionne chaque hôte dans cfg.workers sous le nom « hote-<nom> » (type openai, entraine false)
// et le met en dernier des profils texte, resumer et carte. Avant chaque usage il est sondé (GET <url>/models) ;
// injoignable, il est sauté ; après MAX_ECHECS échecs de suite (sonde ou appel, un quota n'en est pas un) il est retiré du fichier.
import fs from 'node:fs';
import path from 'node:path';
import { lireJson, modifierJson } from './stockage.mjs';

export const PREFIXE = 'hote-';
export const MAX_ECHECS = 3;
const SONDE_S = 8, DELAI_S = 600;
const PROFILS = ['texte', 'resumer', 'carte'];
const NOM = /^[A-Za-z0-9][A-Za-z0-9_-]{0,30}$/;
const fichier = journal => path.join(journal, 'hotes.json');

// Entrées bien formées seulement : un fichier abîmé ne casse jamais nissya.
export function lireHotes(journal) {
  const d = lireJson(fichier(journal), {}), r = {};
  if (d && typeof d === 'object') for (const [n, h] of Object.entries(d)) if (NOM.test(n) && h && typeof h.url === 'string' && /^https?:\/\//.test(h.url) && typeof h.modele === 'string' && h.modele) r[n] = h;
  return r;
}

// Chaque hôte devient un travailleur texte ; la configuration passe avant un hôte de même nom.
// La clé reste dans le champ jeton du travailleur (jamais dans l'environnement : les agents lancés en héritent).
export function fusionner(cfg, journal) {
  for (const [nom, h] of Object.entries(lireHotes(journal))) {
    const n = PREFIXE + nom;
    if (cfg.workers[n]) continue;
    cfg.workers[n] = { type: 'openai', base: h.url, ...(h.cle ? { jeton: h.cle } : {}), modele: h.modele, ...(h.contexte ? { contexte: h.contexte } : {}), entraine: false, delai: DELAI_S, hote: nom,
      note: "hôte éphémère (hote ajouter) : serveur du notebook de l'utilisateur derrière un tunnel ; le modèle n'entraîne pas, mais la plate-forme du notebook et le tunnel voient le trafic" };
    for (const p of PROFILS) if (Array.isArray(cfg.profils?.[p]) && !cfg.profils[p].includes(n)) cfg.profils[p].push(n);
  }
}

// Sonde : GET <url>/models. Joignable = le serveur répond, sauf clé refusée (401, 403) et erreur serveur (5xx : un tunnel arrêté répond 530).
export async function sonder(url, cle, delaiS = SONDE_S) {
  const t0 = Date.now();
  try {
    const r = await fetch(url.replace(/\/$/, '') + '/models', { headers: cle ? { authorization: `Bearer ${cle}` } : {}, signal: AbortSignal.timeout(delaiS * 1000) });
    const ms = Date.now() - t0;
    if (r.status === 401 || r.status === 403) return { ok: false, ms, raison: `clé refusée (HTTP ${r.status})` };
    if (r.status >= 500) return { ok: false, ms, raison: `HTTP ${r.status}${r.status === 530 ? ' : tunnel arrêté' : ''}` };
    const j = r.ok ? await r.json().catch(() => null) : null;
    return { ok: true, ms, ids: Array.isArray(j?.data) ? j.data.map(x => x?.id).filter(x => typeof x === 'string' && x) : [] };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, raison: e.name === 'TimeoutError' ? `pas de réponse en ${delaiS} s` : String(e.cause?.code || e.cause?.message || e.message).slice(0, 120) };
  }
}

// Avant usage : l'hôte est-il encore inscrit (un autre processus a pu le retirer) et joignable ?
export async function pret(journal, w, nom, log) {
  if (!lireHotes(journal)[w.hote]) { log(`${nom} sauté : retiré`); return false; }
  const s = await sonder(w.base, w.jeton);
  if (s.ok) return true;
  log(`${nom} sauté : injoignable (${s.raison})`);
  echec(journal, w.hote, log, nom);
  return false;
}

// Un échec de plus ; au troisième de suite l'hôte quitte le fichier.
export function echec(journal, hote, log, nom) {
  let retire = false;
  modifierJson(fichier(journal), {}, d => {
    const h = d[hote];
    if (!h) return;
    h.echecs = (h.echecs || 0) + 1;
    if (h.echecs >= MAX_ECHECS) { delete d[hote]; retire = true; }
  });
  if (retire) log(`${nom} retiré après ${MAX_ECHECS} échecs de suite (node nissya.mjs hote ajouter pour le remettre)`);
  return retire;
}

// Un appel réussi remet le compteur à zéro (lecture seule tant qu'il est déjà à zéro).
export function succes(journal, hote) {
  if (lireHotes(journal)[hote]?.echecs) modifierJson(fichier(journal), {}, d => { if (d[hote]) d[hote].echecs = 0; });
}

// <url> normalisée : http ou https, sans identifiants ni paramètres, chemin /v1 par défaut.
function normaliser(u) {
  let x; try { x = new URL(u); } catch { throw new Error(`URL invalide : ${u}`); }
  if (!/^https?:$/.test(x.protocol)) throw new Error(`URL en http ou https seulement : ${u}`);
  if (x.username || x.password) throw new Error('URL avec identifiants refusée : la clé se donne avec --cle');
  if (x.search || x.hash) throw new Error('URL sans paramètres ni ancre : seulement la base de l\'API, par exemple https://hôte/v1');
  return x.origin + (x.pathname.replace(/\/+$/, '') || '/v1');
}
const local = u => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(u).hostname);

async function ajouter(pos, opts, ctx) {
  const { cfg, JOURNAL, log } = ctx, [, nom, brut] = pos;
  if (!nom || !brut) throw new Error('usage : hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n]');
  if (!NOM.test(nom)) throw new Error(`nom refusé : ${nom} (lettres, chiffres, - et _, 31 caractères au plus)`);
  const n = PREFIXE + nom;
  if (cfg.workers[n] && !cfg.workers[n].hote) throw new Error(`${n} existe déjà dans la configuration : choisis un autre nom`);
  const url = normaliser(brut), cle = opts.cle;
  if (cle !== undefined && !/^[\x21-\x7e]+$/.test(cle)) throw new Error('--cle : caractères ASCII visibles seulement, sans espace');
  let contexte;
  if (opts.contexte !== undefined) {
    contexte = Number(opts.contexte);
    if (!Number.isInteger(contexte) || contexte < 256) throw new Error(`--contexte : nombre entier de jetons, 256 au moins (reçu : ${opts.contexte})`);
  }
  const s = await sonder(url, cle);
  const modele = opts.modele || s.ids?.[0] || 'local';
  const existait = !!lireHotes(JOURNAL)[nom];
  modifierJson(fichier(JOURNAL), {}, d => { d[nom] = { url, ...(cle ? { cle } : {}), modele, ...(contexte ? { contexte } : {}), ajoute: new Date().toISOString(), echecs: 0 }; });
  try { fs.chmodSync(fichier(JOURNAL), 0o600); } catch {} // la clé y est en clair : lisible par le seul utilisateur (sans effet sous Windows)
  log(`hôte ${n} ${existait ? 'remplacé' : 'ajouté'} : ${url} · modèle ${modele}${contexte ? ` · contexte ${contexte}` : ''} · ${cle ? 'clé enregistrée dans journal/hotes.json (jamais affichée)' : 'sans clé'}`);
  log(s.ok ? `sonde : joignable (${s.ms} ms)` : `sonde : injoignable (${s.raison}) ; enregistré quand même : un tunnel neuf met parfois quelques secondes à répondre (hote etat)`);
  if (!opts.modele && !s.ids?.[0]) log("modèle non lu : « local » enregistré ; un serveur qui exige le nom exact (vLLM) veut --modele");
  if (!cle) log("sans clé : quiconque connaît l'adresse utilise ce GPU ; préfère un serveur lancé avec une clé");
  if (cle && !/^https:/.test(url) && !local(url)) log('http sans chiffrement : la clé circule en clair vers cet hôte');
  log(`${n} : en dernier des profils texte, resumer et carte ; éphémère (retiré après ${MAX_ECHECS} échecs de suite ou par hote retirer)`);
  return 0;
}

function retirer(pos, ctx) {
  const nom = pos[1];
  if (!nom) throw new Error('usage : hote retirer <nom>');
  let existait = false;
  modifierJson(fichier(ctx.JOURNAL), {}, d => { existait = Object.hasOwn(d, nom); delete d[nom]; });
  if (!existait) throw new Error(`hôte inconnu : ${nom} (node nissya.mjs hote etat)`);
  ctx.log(`hôte ${PREFIXE}${nom} retiré`);
  return 0;
}

// Sonde chaque hôte en parallèle, sans compter d'échec : un état n'est pas un usage. Code 1 si l'un est injoignable.
async function etat(ctx) {
  const hs = lireHotes(ctx.JOURNAL), noms = Object.keys(hs);
  if (!noms.length) { console.log('aucun hôte (node nissya.mjs hote ajouter <nom> <url> --cle <clé>)'); return 0; }
  const l = Math.max(...noms.map(n => (PREFIXE + n).length));
  const sondes = await Promise.all(noms.map(n => sonder(hs[n].url, hs[n].cle)));
  noms.forEach((n, i) => {
    const h = hs[n], s = sondes[i], w = PREFIXE + n;
    console.log(`  ${w.padEnd(l)} ${s.ok ? `joignable (${s.ms} ms)` : `injoignable : ${s.raison}`} · nissya : ${ctx.etat(w)} · échecs ${h.echecs || 0}/${MAX_ECHECS} · ${h.modele} · contexte ${h.contexte ?? 'inconnu'} · clé ${h.cle ? 'oui' : 'non'} · ${h.url}`);
  });
  return sondes.every(s => s.ok) ? 0 : 1;
}

export default async function (cmd, pos, opts, ctx) {
  switch (pos[0]) {
    case 'ajouter': return ajouter(pos, opts, ctx);
    case 'retirer': return retirer(pos, ctx);
    case 'etat': return etat(ctx);
    default: throw new Error('usage : hote ajouter <nom> <url> [--cle k] [--modele m] [--contexte n] | hote retirer <nom> | hote etat');
  }
}
