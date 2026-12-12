// Faux travailleur pour les essais : node faux.mjs <quota|pile|travail|decision|ok|somme|texte|texte-env|texte-stdout|texte-quota>
import fs from 'node:fs';
const mode = process.argv[2];
if (mode === 'quota') { console.error('Error: 429 Too Many Requests, rate limit exceeded'); process.exit(1); }
// Quota suivi d'une pile d'appels : c'est un quota.
if (mode === 'pile') { console.error('Error: 429 Too Many Requests'); for (let i = 0; i < 15; i++) console.error(`    at f${i} (agent.js:${i}:1)`); process.exit(1); }
// Le travail cite le quota (code lu ou modifié), l'erreur finale non : ce n'est pas un quota.
if (mode === 'travail') { console.log('const QUOTA = /rate.?limit|quota|429/;'); for (let i = 0; i < 30; i++) console.log(`travail ${i}`); console.error('Error: 3 essais en échec'); process.exit(1); }
if (mode === 'decision') { fs.writeFileSync('.nissya-rapport.md', '## Décision requise\nQuel nom pour le module ?'); process.exit(0); }
// Travailleurs texte : la demande est dans .nissya-demande.md du dossier courant.
if (mode === 'texte') {
  const d = fs.readFileSync('.nissya-demande.md', 'utf8');
  if (process.env.FAUX_CWD) fs.writeFileSync(process.env.FAUX_CWD, process.cwd() + '\n' + process.argv.slice(3).join(' '));
  if (d.includes('LENT')) await new Promise(r => setTimeout(r, 15000));
  fs.writeFileSync('.nissya-reponse.md', 'réponse cli : ' + d.slice(0, 30) + '\n'); process.exit(0);
}
// Banc des agents : crée somme.mjs comme demandé.
if (mode === 'somme') { fs.writeFileSync('somme.mjs', 'export const somme = (a, b) => a + b;\n'); fs.writeFileSync('.nissya-rapport.md', 'somme.mjs écrit.'); process.exit(0); }
if (mode === 'texte-env') { fs.writeFileSync('.nissya-reponse.md', 'env : ' + process.env.FAUX_ENV); process.exit(0); }
if (mode === 'texte-stdout') { console.log('\x1b[32mréponse stdout\x1b[0m'); process.exit(0); }
if (mode === 'texte-quota') { console.error('Error: usage limit reached'); process.exit(1); }
const brief = fs.readFileSync('.nissya-brief.md', 'utf8');
fs.writeFileSync('sortie.txt', brief.includes('ECRIRE 42') ? '42' : '0');
fs.writeFileSync('.nissya-rapport.md', 'sortie.txt écrit.');
