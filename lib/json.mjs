// json: deterministic compactor for large JSON, no model and no dependency.
// Idea from Headroom (JSON and array compression), recoded: identical items deduplicated with a count, arrays of objects as
// columns + rows (the key schema is written once), long arrays reduced to their head and tail with the count of omitted
// items, very long strings cut. The result stays valid JSON; the original stays in the journal of `run`.
export const LEGENDE = 'JSON compacted: arrays of objects as {columns, rows} (missing key = null), duplicates as {"×": n, "value": …}, "… n items omitted" ("rows omitted" for the columns form), strings cut';
const DEF = { tete: 4, fin: 2, seuil: 10, chaine: 160, profondeur: 7, cles: 30 };
const canon = v => JSON.stringify(v);
const objet = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function tronquer(liste, o, mot, omisMot) {
  if (liste.length <= o.seuil) return liste;
  const omis = liste.length - o.tete - o.fin;
  return [...liste.slice(0, o.tete), `… ${omis} ${mot} ${omisMot}`, ...liste.slice(-o.fin)];
}

function reduire(v, o, p) {
  if (typeof v === 'string') return v.length > o.chaine ? `${v.slice(0, o.chaine)}… (+${v.length - o.chaine} chars)` : v;
  if (v === null || typeof v !== 'object') return v;
  if (p >= o.profondeur) return Array.isArray(v) ? `[… ${v.length} items]` : `{… ${Object.keys(v).length} keys}`;
  if (Array.isArray(v)) return reduireTableau(v, o, p);
  const cles = Object.keys(v), r = {};
  for (const k of cles.slice(0, o.cles)) r[k] = reduire(v[k], o, p + 1);
  if (cles.length > o.cles) r['…'] = `${cles.length - o.cles} keys omitted`;
  return r;
}

function reduireTableau(a, o, p) {
  if (!a.length) return a;
  const vus = new Map(), uniques = [];
  for (const x of a) {
    const c = canon(x), e = vus.get(c);
    if (e) e.n++; else { const n = { x, n: 1 }; vus.set(c, n); uniques.push(n); }
  }
  const dedoublonne = a.length > 4 && a.length - uniques.length >= 2;
  const elems = dedoublonne ? uniques : a.map(x => ({ x, n: 1 }));
  // Variante liste : chaque élément réduit, les doublons marqués.
  const liste = tronquer(elems.map(e => e.n > 1 ? { '×': e.n, value: reduire(e.x, o, p + 1) } : reduire(e.x, o, p + 1)), o, 'items', 'omitted');
  if (elems.length < 3 || !elems.every(e => objet(e.x))) return liste;
  // Columns variant: kept si elle est plus courte (clés communes, pas trop clairsemées).
  const cols = [...new Set(elems.flatMap(e => Object.keys(e.x)))];
  if (cols.length > 30 || elems.reduce((s, e) => s + Object.keys(e.x).length, 0) < 0.4 * cols.length * elems.length) return liste;
  const avecN = elems.some(e => e.n > 1);
  const lignes = tronquer(elems.map(e => [...cols.map(c => c in e.x ? reduire(e.x[c], o, p + 1) : null), ...(avecN ? [e.n] : [])]), o, 'rows', 'omitted');
  const tab = { columns: avecN ? [...cols, '×'] : cols, rows: lignes };
  return canon(tab).length < canon(liste).length ? tab : liste;
}

// Écriture : une ligne quand ça tient, sinon un élément par ligne (indentation d'un espace).
function ecrire(v, ind = '') {
  const court = JSON.stringify(v);
  if (court.length <= 200 || v === null || typeof v !== 'object') return court;
  const dedans = ind + ' ';
  if (Array.isArray(v)) return `[\n${v.map(x => dedans + ecrire(x, dedans)).join(',\n')}\n${ind}]`;
  // Les lignes d'un tableau en colonnes tiennent chacune sur une ligne : c'est tout l'intérêt de la forme.
  const ligne = (k, x) => k === 'rows' && Array.isArray(x) ? `[\n${x.map(r => `${dedans} ${JSON.stringify(r)}`).join(',\n')}\n${dedans}]` : ecrire(x, dedans);
  return `{\n${Object.keys(v).map(k => `${dedans}${JSON.stringify(k)}: ${ligne(k, v[k])}`).join(',\n')}\n${ind}}`;
}

// Renvoie { texte, jsonl } ou null : pas du JSON, entiers trop grands pour être réécrits sans perte, ou gain trop faible.
export function compacter(texte, opts = {}) {
  const t = String(texte).replace(/^﻿/, '').trim(), o = { ...DEF, ...opts };
  if (!/^[\[{]/.test(t) || /[:\[,]\s*-?\d{16,}\b/.test(t)) return null;
  let v, jsonl = false;
  try { v = JSON.parse(t); } catch {
    const l = t.split(/\r?\n/).filter(x => x.trim());
    if (l.length < 2) return null;
    try { v = l.map(x => JSON.parse(x)); jsonl = true; } catch { return null; }
  }
  const r = ecrire(reduire(v, o, 0));
  return r.length < t.length * 0.85 ? { texte: r, jsonl } : null;
}
