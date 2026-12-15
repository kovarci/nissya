// Essais de file et meilleur : node test/essai-file.mjs (code 0 si tout est vert)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-file-'));
const fw = p => p.replace(/\\/g, '/');
const faux = fw(path.join(ICI, 'faux.mjs'));
fs.mkdirSync(path.join(tmp, 't'));
fs.writeFileSync(path.join(tmp, 'zero.mjs'), "import fs from 'node:fs'; fs.writeFileSync('sortie.txt','0'); fs.writeFileSync('.nissya-rapport.md','zero');");
fs.writeFileSync(path.join(tmp, 'verif.mjs'), "import fs from 'node:fs'; process.exit(fs.readFileSync('sortie.txt','utf8')==='42'?0:1);");
fs.writeFileSync(path.join(tmp, 'brief.md'), 'ECRIRE 42 dans sortie.txt');
const cfg = { profils: { agir: ['w-zero', 'w-42'] }, workers: {
  'w-zero': { type: 'cli', cmd: 'node', args: [fw(path.join(tmp, 'zero.mjs'))] },
  'w-42': { type: 'cli', cmd: 'node', args: [faux, 'ok'] } } };
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: path.join(tmp, 'journal'),
  TEMP: path.join(tmp, 't'), TMP: path.join(tmp, 't'), TMPDIR: path.join(tmp, 't') };
const lancer = (args, cwd) => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env, cwd });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => res({ code, out }));
});
const git = (...a) => spawnSync('git', ['-C', depot, ...a], { encoding: 'utf8' });
let echecs = 0;
const verifie = (nom, cond, out = '') => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };

const depot = path.join(tmp, 'depot');
fs.mkdirSync(depot);
git('init', '-q'); git('config', 'user.email', 'essai@example.invalid'); git('config', 'user.name', 'essai'); git('config', 'commit.gpgsign', 'false');
fs.writeFileSync(path.join(depot, 'a.txt'), 'a\n');
git('add', '-A'); git('commit', '-q', '-m', 'init');
const meilleur = extra => lancer(['meilleur', '--brief', path.join(tmp, 'brief.md'), '--dans', depot, '--critere', `node "${fw(path.join(tmp, 'verif.mjs'))}"`, ...extra], tmp);

try {
  fs.writeFileSync(path.join(depot, 'sale.txt'), 'x');
  let r = await meilleur([]);
  verifie('meilleur : arbre non propre refusé', r.code === 1 && /non propre/.test(r.out) && !fs.existsSync(path.join(depot, 'sortie.txt')), r.out);
  fs.rmSync(path.join(depot, 'sale.txt'));

  r = await meilleur(['--via', 'inconnu']);
  verifie('meilleur : aucun travailleur (code 4)', r.code === 4, r.out);

  r = await meilleur(['--via', 'w-zero']);
  verifie('meilleur : aucun critère passé (code 2)', r.code === 2 && !fs.existsSync(path.join(depot, 'sortie.txt')), r.out);

  r = await meilleur(['--via', 'w-zero,w-42']);
  const lignes = fs.readFileSync(path.join(tmp, 'journal', 'journal.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  verifie('meilleur : le travailleur 42 gagne, code 0', r.code === 0 && /w-42 gagne/.test(r.out), r.out);
  verifie('meilleur : fichier appliqué dans le dépôt', fs.existsSync(path.join(depot, 'sortie.txt')) && fs.readFileSync(path.join(depot, 'sortie.txt'), 'utf8') === '42');
  verifie('meilleur : worktrees retirés', git('worktree', 'list').stdout.trim().split('\n').length === 1 && fs.readdirSync(path.join(tmp, 't')).length === 0, git('worktree', 'list').stdout);
  verifie('meilleur : journalisé', lignes.some(l => l.cmd === 'meilleur' && l.travailleur === 'w-42' && l.resultat === 'ok'), JSON.stringify(lignes));

  // Routage : sans --via, meilleur prend ses agents dans l'ordre corrigé par les réussites du journal, pas dans l'ordre de la config (w-zero d'abord).
  git('add', '-A'); git('commit', '-q', '-m', 'sortie');
  const jf = path.join(tmp, 'journal', 'journal.jsonl'), quand = new Date().toISOString();
  const note = (travailleur, resultat) => JSON.stringify({ quand, cmd: 'agir', travailleur, resultat }) + '\n';
  const avant = fs.readFileSync(jf, 'utf8');
  fs.appendFileSync(jf, (avant.endsWith('\n') ? '' : '\n') + Array.from({ length: 6 }, () => note('w-zero', 'echec') + note('w-42', 'ok')).join(''));
  r = await meilleur(['--n', '1']);
  verifie('meilleur : sans --via, l\'ordre routé passe w-42 avant w-zero', r.code === 0 && /meilleur : w-42 en parallèle/.test(r.out) && /w-42 gagne/.test(r.out), r.out);

  // file : deux tâches statut
  const dossierFile = path.join(tmp, 'journal', 'file');
  await lancer(['file', 'ajouter', 'statut'], tmp);
  await lancer(['file', 'ajouter', 'statut'], tmp);
  verifie('file : deux tâches en attente', fs.readdirSync(dossierFile).filter(f => f.endsWith('.json')).length === 2);
  fs.writeFileSync(path.join(dossierFile, '.verrou'), '99999999'); // verrou d'un pid mort : périmé
  r = await lancer(['file', 'executer'], tmp);
  const taches = fs.readdirSync(dossierFile).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dossierFile, f), 'utf8')));
  verifie('file : deux tâches finies en code 0', r.code === 0 && taches.length === 2 && taches.every(t => t.statut === 'fini' && t.code === 0 && fs.existsSync(t.sortie)), r.out + JSON.stringify(taches));
  verifie('file : verrou retiré', !fs.existsSync(path.join(dossierFile, '.verrou')));
  r = await lancer(['file', 'etat'], tmp);
  verifie('file etat : une ligne par tâche', r.code === 0 && r.out.trim().split('\n').length === 2 && /fini/.test(r.out), r.out);

  // Tâche restée « encours » (exécuteur mort) : vue et notée interrompue, jamais relancée seule ; file relancer la remet en attente.
  const lireT = id => JSON.parse(fs.readFileSync(path.join(dossierFile, `${id}.json`), 'utf8'));
  const orph = 'zzzz-orpheline';
  fs.writeFileSync(path.join(dossierFile, `${orph}.json`), JSON.stringify({ id: orph, cree: new Date().toISOString(), args: ['statut'], cwd: tmp, statut: 'encours', debut: new Date().toISOString() }));
  fs.writeFileSync(path.join(dossierFile, '.verrou'), '99999999');
  r = await lancer(['file', 'etat'], tmp);
  verifie('file etat : tâche orpheline vue interrompue', new RegExp(`${orph}  interrompue`).test(r.out), r.out);
  await lancer(['file', 'ajouter', 'statut'], tmp);
  r = await lancer(['file', 'executer'], tmp);
  verifie('file executer : orpheline notée interrompue, pas relancée', lireT(orph).statut === 'interrompue' && lireT(orph).code == null
    && !fs.existsSync(path.join(dossierFile, `${orph}.txt`)) && /1 tâche\(s\) traitée/.test(r.out), r.out);
  r = await lancer(['file', 'relancer', orph], tmp);
  const deja = await lancer(['file', 'relancer', orph], tmp), absente = await lancer(['file', 'relancer', 'absente'], tmp);
  verifie('file relancer : remise en attente, refusée si déjà en attente ou introuvable', r.code === 0 && lireT(orph).statut === 'attente' && deja.code === 1 && absente.code === 1, r.out + deja.out + absente.out);
  r = await lancer(['file', 'executer'], tmp);
  verifie('file relancer puis executer : finie en code 0', r.code === 0 && lireT(orph).statut === 'fini' && lireT(orph).code === 0, r.out);

  // file ajouter garde les options de la commande mise en file, « -- » de lancer compris (option inconnue avant).
  r = await lancer(['file', 'ajouter', 'lancer', '--lignes', '5', '--', 'node', '-e', 'console.log(7*6)'], tmp);
  const id = (r.out.match(/file : (\S+) ajoutée/) || [])[1];
  verifie('file ajouter lancer -- commande : acceptée telle quelle', r.code === 0 && id && lireT(id).args.join(' ') === 'lancer --lignes 5 -- node -e console.log(7*6)', r.out);
  r = await lancer(['file', 'executer'], tmp);
  verifie('file executer : la commande lancer tourne, sortie gardée', r.code === 0 && lireT(id).code === 0 && /^42$/m.test(fs.readFileSync(lireT(id).sortie, 'utf8')), r.out);
} finally {
  git('worktree', 'prune');
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(echecs ? `${echecs} échec(s)` : 'file : tout est vert');
process.exitCode = echecs ? 1 : 0;
