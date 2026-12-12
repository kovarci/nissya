// Pause globale : drapeau `_pause` de journal/etat.json, à côté des pauses de quota (une entrée par travailleur).
// { depuis, jusqua (ms, null : jusqu'à « reprendre »), via (travailleurs visés, null : tous), par }
import path from 'node:path';
import { lireJson, modifierJson } from './stockage.mjs';

const fichier = journal => path.join(journal, 'etat.json');
const heure = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const JOUR = 864e5, MAX = 30 * JOUR;

// Pause en cours, ou null : une pause échue n'existe plus.
export function lire(journal) {
  const g = lireJson(fichier(journal), {})._pause;
  return g && (!g.jusqua || g.jusqua > Date.now()) ? g : null;
}
// Même lecture sur un état déjà chargé (etat.json entier).
export const depuis = e => { const g = e && e._pause; return g && (!g.jusqua || g.jusqua > Date.now()) ? g : null; };

// La pause g vise-t-elle ce travailleur ? Sans nom : la pause est-elle générale ?
export const vise = (g, nom) => !!g && (!g.via?.length || (nom != null && g.via.includes(nom)));

export const texte = g => `${g.via?.length ? `pause de ${g.via.join(', ')}` : 'pause globale'} ${g.jusqua ? `jusqu'à ${heure(g.jusqua)}` : "jusqu'à « reprendre »"}`;

// '2h', '90' (minutes), '1h30', '45m', '30s', '1j', '1,5h' : durée en millisecondes, ou null si illisible, nulle ou au-delà de 30 jours.
export function duree(s) {
  const U = { j: JOUR, d: JOUR, h: 36e5, min: 6e4, m: 6e4, s: 1e3 };
  let reste = String(s ?? '').trim().toLowerCase().replace(/,/g, '.'), ms = 0;
  if (!reste) return null;
  while (reste) {
    const m = /^(\d+(?:\.\d+)?)\s*(j|d|h|min|m|s)?\s*/.exec(reste);
    if (!m) return null;
    ms += Number(m[1]) * (m[2] ? U[m[2]] : 6e4); // un nombre sans unité compte en minutes : « 1h30 », « 90 »
    reste = reste.slice(m[0].length);
  }
  return ms > 0 && ms <= MAX ? Math.round(ms) : null;
}

export function poser(journal, { duree: ms = null, via = null, par = 'cli' } = {}) {
  const g = { depuis: new Date().toISOString(), jusqua: ms ? Date.now() + ms : null, via: via?.length ? via : null, par };
  modifierJson(fichier(journal), {}, e => { e._pause = g; });
  return g;
}

// Lève la pause ; renvoie celle qui était en cours (ou null). Les pauses de quota ne sont pas touchées.
export function reprendre(journal) {
  let avant = null;
  modifierJson(fichier(journal), {}, e => { avant = depuis(e); delete e._pause; });
  return avant;
}

// Attend la fin d'une pause générale (reprise ou échéance) ; renvoie la durée attendue en ms (0 : aucune pause).
export async function attendre(journal, log, sondeMs = 3000) {
  const t0 = Date.now();
  let g = lire(journal);
  if (!vise(g)) return 0;
  log(`${texte(g)} : en attente de la reprise (nissya reprendre)`);
  while (vise(g = lire(journal))) await new Promise(r => setTimeout(r, sondeMs));
  log('reprise');
  return Date.now() - t0;
}
