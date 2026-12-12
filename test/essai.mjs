// Essais du relais sans aucun vrai modèle : node test/essai.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RELAIS = path.join(ICI, '..', 'relais.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'relais-essai-'));
const faux = path.join(ICI, 'faux.mjs').replace(/\\/g, '/');
const cli = mode => ({ type: 'cli', cmd: 'node', args: [faux, mode] });
const cfg = { profils: { agir: ['f-quota', 'f-ok'], dec: ['f-dec'], texte: ['f-mort', 'f-http'], prive: ['f-http'] },
  workers: { 'f-quota': cli('quota'), 'f-ok': cli('ok'), 'f-dec': cli('decision'),
    'f-mort': { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'x', local: true },
    'f-http': { type: 'openai', base: 'http://127.0.0.1:18765/v1', modele: 'x', local: true } } };
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
fs.writeFileSync(path.join(tmp, 'brief.md'), 'ECRIRE 42 dans sortie.txt');
fs.writeFileSync(path.join(tmp, 'verif.mjs'), "import fs from 'node:fs'; process.exit(fs.readFileSync('sortie.txt','utf8')==='42'?0:1);");
const env = { ...process.env, RELAIS_CONFIG: path.join(tmp, 'cfg.json'), RELAIS_JOURNAL: path.join(tmp, 'journal') };
const lancer = args => new Promise(res => {
  const p = spawn(process.execPath, [RELAIS, ...args], { env, cwd: tmp });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => res({ code, out }));
});
let echecs = 0;
const verifie = (nom, cond, out) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };

const srv = http.createServer((q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: 'réponse factice 7' } }] })); });
await new Promise(r => srv.listen(18765, '127.0.0.1', r));

let r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--critere', 'node verif.mjs']);
const etat = JSON.parse(fs.readFileSync(path.join(tmp, 'journal', 'etat.json'), 'utf8'));
verifie('agir : bascule après quota, critère OK', r.code === 0 && etat['f-quota'] && /critère : OK/.test(r.out), r.out);
verifie('agir : brief et rapport rangés hors du dossier', !fs.existsSync(path.join(tmp, '.relais-brief.md')) && !fs.existsSync(path.join(tmp, '.relais-rapport.md')), r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-quota']);
verifie('agir : travailleur en pause sauté (code 4)', r.code === 4 && /pause quota/.test(r.out), r.out);
r = await lancer(['agir', '--brief', 'brief.md', '--dans', tmp, '--via', 'f-dec']);
verifie('agir : décision requise (code 3)', r.code === 3, r.out);
r = await lancer(['texte', 'question', '--fichier', 'brief.md']);
verifie('texte : serveur mort sauté, réponse du suivant', r.code === 0 && /réponse factice 7/.test(r.out), r.out);
r = await lancer(['texte', 'question', '--prive', '--via', 'f-quota,f-http']);
verifie('texte --prive : refuse le non-local', r.code === 0 && /pas local/.test(r.out), r.out);
r = await lancer(['journal']);
verifie('journal', /aujourd'hui : .*f-ok/.test(r.out), r.out);
srv.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exitCode = echecs ? 1 : 0;
