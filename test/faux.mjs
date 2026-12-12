// Faux travailleur pour les essais : node faux.mjs <quota|pile|travail|decision|ok>
import fs from 'node:fs';
const mode = process.argv[2];
if (mode === 'quota') { console.error('Error: 429 Too Many Requests, rate limit exceeded'); process.exit(1); }
// Quota suivi d'une pile d'appels : c'est un quota.
if (mode === 'pile') { console.error('Error: 429 Too Many Requests'); for (let i = 0; i < 15; i++) console.error(`    at f${i} (agent.js:${i}:1)`); process.exit(1); }
// Le travail cite le quota (code lu ou modifié), l'erreur finale non : ce n'est pas un quota.
if (mode === 'travail') { console.log('const QUOTA = /rate.?limit|quota|429/;'); for (let i = 0; i < 30; i++) console.log(`travail ${i}`); console.error('Error: 3 essais en échec'); process.exit(1); }
if (mode === 'decision') { fs.writeFileSync('.nissya-rapport.md', '## Décision requise\nQuel nom pour le module ?'); process.exit(0); }
const brief = fs.readFileSync('.nissya-brief.md', 'utf8');
fs.writeFileSync('sortie.txt', brief.includes('ECRIRE 42') ? '42' : '0');
fs.writeFileSync('.nissya-rapport.md', 'sortie.txt écrit.');
