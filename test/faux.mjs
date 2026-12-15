// Faux travailleur pour les essais : node faux.mjs <quota|pile|travail|decision|decision-options|sessions|ok|somme|texte|texte-env|texte-stdout|texte-quota>
import fs from 'node:fs';
import path from 'node:path';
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
// Agent qui pose une question à options tant que son brief ne contient pas la réponse (« Décision prise »), puis écrit sortie.txt ;
// FAUX_ARGS : ses arguments y sont notés, une ligne par appel.
if (mode === 'decision-options') {
  if (process.env.FAUX_ARGS) fs.appendFileSync(process.env.FAUX_ARGS, process.argv.slice(2).join(' ') + '\n');
  if (fs.readFileSync('.nissya-brief.md', 'utf8').includes('Décision prise')) { fs.writeFileSync('sortie.txt', '42'); fs.writeFileSync('.nissya-rapport.md', 'sortie.txt écrit.'); }
  else fs.writeFileSync('.nissya-rapport.md', '## Décision requise\nQuel nom pour le module ?\nOptions :\n- alpha\n- beta\n');
  process.exit(0);
}
// Liste de sessions au format d'OpenCode (reprise.session) : une session du dossier courant, une d'un autre dossier, plus récente.
// Le dossier est donné liens résolus, comme le fait getcwd sur Linux et macOS (/var/folders sous /private/var).
if (mode === 'sessions') {
  const ici = fs.realpathSync(process.cwd());
  console.log(JSON.stringify([{ id: 'sess-essai-1', title: 'essai', created: 1, updated: 10, directory: ici },
    { id: 'sess-ailleurs', title: 'autre', created: 1, updated: 20, directory: path.join(ici, 'ailleurs') }]));
  process.exit(0);
}
if (mode === 'texte-env') { fs.writeFileSync('.nissya-reponse.md', 'env : ' + process.env.FAUX_ENV); process.exit(0); }
if (mode === 'texte-stdout') { console.log('\x1b[32mréponse stdout\x1b[0m'); process.exit(0); }
if (mode === 'texte-quota') { console.error('Error: usage limit reached'); process.exit(1); }
const brief = fs.readFileSync('.nissya-brief.md', 'utf8');
fs.writeFileSync('sortie.txt', brief.includes('ECRIRE 42') ? '42' : '0');
fs.writeFileSync('.nissya-rapport.md', 'sortie.txt écrit.');
