// Faux travailleur pour les essais : node faux.mjs <quota|decision|ok>
import fs from 'node:fs';
const mode = process.argv[2];
if (mode === 'quota') { console.error('Error: 429 Too Many Requests, rate limit exceeded'); process.exit(1); }
if (mode === 'decision') { fs.writeFileSync('.nissya-rapport.md', '## Décision requise\nQuel nom pour le module ?'); process.exit(0); }
const brief = fs.readFileSync('.nissya-brief.md', 'utf8');
fs.writeFileSync('sortie.txt', brief.includes('ECRIRE 42') ? '42' : '0');
fs.writeFileSync('.nissya-rapport.md', 'sortie.txt écrit.');
