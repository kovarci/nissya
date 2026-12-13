// Mesure des filtres de `lancer` sur des sorties réelles (test/fixtures/filtres) : node test/mesure-filtres.mjs
// Jetons estimés = caractères / 4. « Après » est ce que `lancer` afficherait (famille de la commande, puis JSON compacté) ;
// une sortie courte ou sans filtre applicable est affichée telle quelle (0 %).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquer, famille, rendu } from '../lib/filtres.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(ICI, 'fixtures', 'filtres');
const t4 = n => Math.ceil(n / 4);
export function mesurer() {
  const index = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')), lignes = [];
  const fichiers = Object.entries(index).map(([nom, m]) => [nom, m.commande, path.join(DIR, nom + (m.json ? (nom.endsWith('journal') ? '.jsonl' : '.json') : '.txt'))]);
  fichiers.push(['config', 'cat nissya.config.json', path.join(ICI, '..', 'nissya.config.json')]);
  for (const [nom, commande, f] of fichiers) {
    const brut = fs.readFileSync(f, 'utf8'), fam = famille(commande), r = appliquer(fam, brut);
    const apres = r ? rendu(r, '<journal>', brut.length) : brut;
    lignes.push({ nom, commande, famille: r ? r.famille : fam || 'autre', filtre: !!r, avant: t4(brut.length), apres: t4(apres.length) });
  }
  return lignes;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const l = mesurer(), pct = (a, b) => `${a ? Math.round(100 - 100 * b / a) : 0} %`;
  console.log('| Sortie | Famille | Avant | Après | Économie |\n|---|---|---:|---:|---:|');
  for (const x of l.sort((a, b) => a.famille.localeCompare(b.famille) || a.nom.localeCompare(b.nom))) console.log(`| ${x.nom} | ${x.filtre ? x.famille : `${x.famille} (affichée telle quelle)`} | ${x.avant} | ${x.apres} | ${pct(x.avant, x.apres)} |`);
  const par = {};
  for (const x of l) { const p = par[x.famille] ||= { n: 0, avant: 0, apres: 0 }; p.n++; p.avant += x.avant; p.apres += x.apres; }
  console.log('\n| Famille | Cas | Avant | Après | Économie |\n|---|---:|---:|---:|---:|');
  for (const [k, p] of Object.entries(par).sort()) console.log(`| ${k} | ${p.n} | ${p.avant} | ${p.apres} | ${pct(p.avant, p.apres)} |`);
  const A = l.reduce((s, x) => s + x.avant, 0), B = l.reduce((s, x) => s + x.apres, 0);
  console.log(`| **tous** | ${l.length} | ${A} | ${B} | ${pct(A, B)} |`);
}
