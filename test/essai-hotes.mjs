// Essai des hôtes GPU éphémères : node test/essai-hotes.mjs (code 0 si tout est vert).
// Aucun réseau : faux serveur compatible OpenAI sur 127.0.0.1 (port éphémère) ; script de cellule essayé avec de faux nvidia-smi,
// llama-server, cloudflared, curl et df placés en tête du PATH (test/faux-hote.mjs). Sans bash utilisable, la partie script est sautée.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fusionner } from '../lib/hotes.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.join(ICI, '..'), NISSYA = path.join(RACINE, 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-hotes-'));
const fw = p => p.replace(/\\/g, '/');
let echecs = 0;
const verifie = (nom, cond, info) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; if (info !== undefined) console.log(info); } };

// ---------- faux serveur compatible OpenAI ----------
const K1 = 'cle-essai-1', CLES = new Set([K1]);
let mort = false; // tunnel arrêté : tout répond 530
const reqs = [];
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d);
  q.on('end', () => {
    let modele = ''; try { modele = JSON.parse(b).model; } catch {}
    reqs.push({ methode: q.method, url: q.url, auth: q.headers.authorization, modele });
    r.setHeader('content-type', 'application/json');
    if (mort) { r.statusCode = 530; return r.end('error code: 1033'); }
    if (!CLES.has((q.headers.authorization || '').replace(/^Bearer /, ''))) { r.statusCode = 401; return r.end(JSON.stringify({ error: { message: 'Invalid API Key' } })); }
    if (q.url === '/v1/models') return r.end(JSON.stringify({ data: [{ id: 'modele-serveur' }] }));
    if (modele === 'q429') { r.statusCode = 429; return r.end(JSON.stringify({ error: { message: 'Rate limit exceeded' } })); }
    if (modele === 'casse') { r.statusCode = 500; return r.end(JSON.stringify({ error: { message: 'boum' } })); }
    r.end(JSON.stringify({ choices: [{ message: { content: 'réponse hôte' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const URL_HOTE = `http://127.0.0.1:${srv.address().port}`;
const portLibre = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const URL_MORT = `http://127.0.0.1:${await portLibre()}`; // port fermé : connexion refusée (fetch refuse les ports 1 et 9)

// ---------- nissya sur une configuration d'essai ----------
const cfg = { max_caracteres: 20000, reprise_ms: 50, routage: 'ordre',
  profils: { texte: ['f-mort'], resumer: ['f-mort'], carte: ['f-mort'], relire: ['f-mort'] },
  workers: { 'f-mort': { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'x' }, 'hote-pris': { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'x' } } };
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
const JOURNAL = path.join(tmp, 'journal');
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: JOURNAL };
const nissya = args => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env, cwd: tmp });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => res({ code, out }));
});
const hotes = () => { try { return JSON.parse(fs.readFileSync(path.join(JOURNAL, 'hotes.json'), 'utf8')); } catch { return {}; } };
const jl = () => fs.readFileSync(path.join(JOURNAL, 'journal.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const ajouter = (nom, url, ...plus) => nissya(['host', 'add', nom, url, ...plus]);

// ---------- hote ajouter ----------
let r = await ajouter('gpu', URL_HOTE, '--key', K1, '--model', 'm1', '--context', '8192');
let h = hotes().gpu;
verifie('ajouter : enregistré (URL complétée par /v1, clé, modèle, contexte, aucun échec), sonde joignable', r.code === 0 && h?.url === `${URL_HOTE}/v1` && h.cle === K1 && h.modele === 'm1' && h.contexte === 8192 && h.echecs === 0 && /host hote-gpu added/.test(r.out) && /probe: reachable/.test(r.out), r.out + JSON.stringify(hotes()));
verifie('ajouter : la clé n\'est jamais affichée', !r.out.includes(K1), r.out);
r = await ajouter('auto', `${URL_HOTE}/v1/`, '--key', K1);
verifie('ajouter : sans --modele, le modèle annoncé par le serveur ; barre finale retirée ; sans --contexte, aucun contexte', r.code === 0 && hotes().auto?.modele === 'modele-serveur' && hotes().auto.url === `${URL_HOTE}/v1` && hotes().auto.contexte === undefined, r.out + JSON.stringify(hotes().auto));
r = await ajouter('sans', URL_HOTE);
verifie('ajouter : sans clé, avertissement ; clé refusée par le serveur : enregistré quand même, sonde en échec', r.code === 0 && /no key/.test(r.out) && /unreachable \(key refused \(HTTP 401\)\)/.test(r.out) && hotes().sans?.modele === 'local' && !('cle' in hotes().sans), r.out);
r = await nissya(['host', 'remove', 'sans']);
verifie('retirer : l\'hôte quitte le fichier', r.code === 0 && !hotes().sans && /host hote-sans removed/.test(r.out), r.out);
r = await ajouter('mort', URL_MORT, '--key', K1, '--model', 'm0');
verifie('ajouter : hôte injoignable enregistré quand même (un tunnel neuf met quelques secondes)', r.code === 0 && /probe: unreachable/.test(r.out) && hotes().mort?.url === `${URL_MORT}/v1`, r.out);
const avant = JSON.stringify(hotes());
const refus = [['a b', URL_HOTE], ['../x', URL_HOTE], ['x'.repeat(32), URL_HOTE], ['pris', URL_HOTE], ['bon', 'ftp://h/v1'], ['bon', 'pas une url'], ['bon', 'https://u:p@h/v1'], ['bon', 'https://h/v1?k=1'], ['bon', 'https://h/v1#x']];
const refusees = [];
for (const [n, u] of refus) { const x = await ajouter(n, u); if (x.code !== 1 || !/error/.test(x.out)) refusees.push([n, u, x.code, x.out]); }
verifie('ajouter : nom ou URL invalide, nom pris par la configuration : refusé, code 1, fichier intact', !refusees.length && JSON.stringify(hotes()) === avant, refusees);
const refus2 = [['--context', '12'], ['--context', 'abc'], ['--context', '1.5'], ['--key', 'a b']];
const refusees2 = [];
for (const o of refus2) { const x = await ajouter('bon', URL_HOTE, ...o); if (x.code !== 1 || hotes().bon) refusees2.push([o, x.code, x.out]); }
verifie('ajouter : --contexte non entier ou trop petit, --cle avec espace : refusé', !refusees2.length, refusees2);
r = await nissya(['host']);
verifie('hote sans sous-commande : usage, code 1', r.code === 1 && /usage: host add/.test(r.out), r.out);
r = await ajouter('http', 'http://hote.exemple.invalid/v1', '--key', K1, '--model', 'x');
verifie('ajouter : http vers un hôte non local avec une clé : avertissement', /http without encryption/.test(r.out), r.out);
await nissya(['host', 'remove', 'http']);

// ---------- hote etat ----------
r = await nissya(['host', 'status']);
verifie('etat : une ligne par hôte (joignable, échecs, modèle, contexte, clé oui/non), code 1 si l\'un est injoignable, clé jamais affichée',
  r.code === 1 && /hote-gpu +reachable \(\d+ ms\).*failures 0\/3 · m1 · context 8192 · key yes/.test(r.out) && /hote-auto +reachable.*modele-serveur · context unknown/.test(r.out) && /hote-mort +unreachable: ECONNREFUSED/.test(r.out) && !r.out.includes(K1), r.out);
verifie('etat : n\'ajoute aucun échec', hotes().mort.echecs === 0, hotes().mort);

// ---------- fusion dans la configuration, profils ----------
r = await nissya(['status']);
verifie('statut : l\'hôte est un travailleur texte, en dernier des profils texte, resumer et carte ; pas de relire', r.code === 0 && /hote-gpu +text +ok +m1/.test(r.out) && /profile? (?:texte|text|summarize|map|review) *: f-mort > hote-gpu > hote-auto > hote-mort/.test(r.out)
  && /profile? (?:resumer|text|summarize|map|review) *: f-mort > hote-gpu/.test(r.out) && /profile? (?:carte|text|summarize|map|review) *: f-mort > hote-gpu/.test(r.out) && /profile? (?:relire|text|summarize|map|review) *: f-mort\s*$/m.test(r.out), r.out);
verifie('statut : la clé n\'apparaît pas', !r.out.includes(K1), r.out);
{
  const j = fs.mkdtempSync(path.join(tmp, 'f-'));
  fs.writeFileSync(path.join(j, 'hotes.json'), JSON.stringify({ x: { url: 'https://h/v1', modele: 'm', cle: 'k', contexte: 1000 }, sanscle: { url: 'https://h/v1', modele: 'm' }, pris: { url: 'https://h/v1', modele: 'm' }, 'a b': { url: 'https://h/v1', modele: 'm' }, mal: { url: 'ftp://h', modele: 'm' }, vide: { url: 'https://h/v1' } }));
  const c = { profils: { texte: ['a'], resumer: ['a'] }, workers: { a: { type: 'openai' }, 'hote-pris': { type: 'openai', modele: 'config' } } };
  fusionner(c, j); fusionner(c, j);
  verifie('fusionner : hôte texte sans doublon, entraine false, clé dans jeton (pas dans cle), configuration prioritaire, entrées mal formées ignorées, profil absent non créé',
    c.workers['hote-x']?.type === 'openai' && c.workers['hote-x'].entraine === false && c.workers['hote-x'].jeton === 'k' && !('cle' in c.workers['hote-x']) && c.workers['hote-x'].contexte === 1000 && c.workers['hote-x'].hote === 'x'
    && !('jeton' in c.workers['hote-sanscle']) && c.workers['hote-pris'].modele === 'config' && !c.workers['hote-a b'] && !c.workers['hote-mal'] && !c.workers['hote-vide']
    && JSON.stringify(c.profils.texte) === '["a","hote-x","hote-sanscle"]' && JSON.stringify(c.profils.resumer) === '["a","hote-x","hote-sanscle"]' && !('carte' in c.profils), JSON.stringify(c));
}

// ---------- usage : sondé avant l'appel, clé envoyée, mêmes journal et limites ----------
reqs.length = 0;
r = await nissya(['text', 'question hôte un']);
const e1 = jl().at(-1);
verifie('texte : le travailleur en échec est sauté, l\'hôte répond', r.code === 0 && /réponse hôte/.test(r.out) && /f-mort: /.test(r.out), r.out);
verifie('texte : sonde GET /v1/models puis POST /v1/chat/completions, tous deux avec la clé (Bearer), modèle de l\'hôte',
  reqs.length === 2 && reqs[0].methode === 'GET' && reqs[0].url === '/v1/models' && reqs[1].methode === 'POST' && reqs[1].url === '/v1/chat/completions' && reqs.every(x => x.auth === `Bearer ${K1}`) && reqs[1].modele === 'm1', JSON.stringify(reqs));
verifie('texte : ligne de journal du travailleur hote-gpu (ok, modèle, jetons)', e1.travailleur === 'hote-gpu' && e1.resultat === 'ok' && e1.modele === 'm1' && e1.jetons?.entree === 10 && e1.jetons?.sortie === 5, JSON.stringify(e1));
r = await nissya(['text', '--private', 'question hôte discret']);
verifie('--discret : l\'hôte (entraine false) est gardé', r.code === 0 && /réponse hôte/.test(r.out) && jl().at(-1).travailleur === 'hote-gpu', r.out);
fs.writeFileSync(path.join(tmp, 'journal-long.txt'), 'ligne de journal\n'.repeat(50));
r = await nissya(['summarize', 'journal-long.txt']);
verifie('resumer : l\'hôte répond (profil resumer)', r.code === 0 && /réponse hôte/.test(r.out) && jl().at(-1).cmd === 'resumer' && jl().at(-1).travailleur === 'hote-gpu', r.out);
fs.mkdirSync(path.join(tmp, 'projet')); fs.writeFileSync(path.join(tmp, 'projet', 'a.txt'), 'contenu du projet\n');
r = await nissya(['map', 'projet']);
verifie('carte : l\'hôte répond (profil carte)', r.code === 0 && /réponse hôte/.test(r.out) && jl().at(-1).cmd === 'carte' && jl().at(-1).travailleur === 'hote-gpu', r.out);
// Le cache ne dépend pas des hôtes : en ajouter ou en retirer n'invalide rien.
await nissya(['text', 'question en cache']);
await ajouter('autre', URL_HOTE, '--key', K1, '--model', 'm2');
const n1 = reqs.length;
r = await nissya(['text', 'question en cache']);
verifie('cache : réponse en cache servie après l\'ajout d\'un hôte, sans nouvel appel', r.code === 0 && /cached answer/.test(r.out) && reqs.length === n1, r.out + reqs.length);
await nissya(['host', 'remove', 'autre']);
// Contexte trop petit : sauté avant toute sonde.
await ajouter('petit', URL_HOTE, '--key', K1, '--model', 'mp', '--context', '256');
fs.writeFileSync(path.join(tmp, 'gros.txt'), 'x'.repeat(2000));
reqs.length = 0;
r = await nissya(['text', '--via', 'hote-petit', 'question', '--file', 'gros.txt']);
verifie('contexte : hôte au contexte trop petit sauté, aucune requête (pas de sonde)', r.code === 4 && /hote-petit skipped: context too small \(256 tokens\)/.test(r.out) && reqs.length === 0, r.out + JSON.stringify(reqs));
await nissya(['host', 'remove', 'petit']);

// ---------- injoignable : sauté, retiré après 3 échecs ----------
const tour = async q => nissya(['text', '--via', 'hote-mort', q]);
r = await tour('mort un');
verifie('injoignable : sauté (code 4), un échec noté', r.code === 4 && /hote-mort skipped: unreachable \(ECONNREFUSED\)/.test(r.out) && hotes().mort?.echecs === 1, r.out + JSON.stringify(hotes().mort));
r = await tour('mort deux');
verifie('injoignable : deuxième échec', hotes().mort?.echecs === 2, r.out);
r = await tour('mort trois');
verifie('injoignable : retiré au troisième échec, le fichier ne le contient plus', r.code === 4 && /hote-mort removed after 3 failures/.test(r.out) && !hotes().mort, r.out + JSON.stringify(hotes()));
r = await tour('mort quatre');
verifie('retiré : le travailleur n\'existe plus (inconnu)', r.code === 4 && /hote-mort \(unknown\)/.test(r.out), r.out);
r = await nissya(['host', 'status']);
verifie('etat : sans hôte injoignable, code 0', r.code === 0 && !/hote-mort/.test(r.out), r.out);

// ---------- un succès remet le compteur à zéro ; tunnel arrêté = HTTP 530 ----------
mort = true;
r = await nissya(['text', '--via', 'hote-gpu', 'tunnel un']);
await nissya(['text', '--via', 'hote-gpu', 'tunnel deux']);
verifie('tunnel arrêté (530) : sauté, deux échecs notés', r.code === 4 && /unreachable \(HTTP 530: tunnel stopped\)/.test(r.out) && hotes().gpu?.echecs === 2, r.out + JSON.stringify(hotes().gpu));
mort = false;
r = await nissya(['text', '--via', 'hote-gpu', 'tunnel trois']);
verifie('un appel réussi remet les échecs à zéro', r.code === 0 && hotes().gpu?.echecs === 0, r.out + JSON.stringify(hotes().gpu));

// ---------- quota et erreur serveur ----------
await ajouter('quota', URL_HOTE, '--key', K1, '--model', 'q429');
r = await nissya(['text', '--via', 'hote-quota', 'quota un']);
const pause = JSON.parse(fs.readFileSync(path.join(JOURNAL, 'etat.json'), 'utf8'))['hote-quota'];
verifie('quota (429) : pause du travailleur, ce n\'est pas un échec de l\'hôte', r.code === 4 && pause?.jusqua > Date.now() && hotes().quota?.echecs === 0, r.out + JSON.stringify(pause));
r = await nissya(['status']);
verifie('statut : hôte en pause quota', /hote-quota +text +quota pause/.test(r.out), r.out);
await nissya(['host', 'remove', 'quota']);
await ajouter('casse', URL_HOTE, '--key', K1, '--model', 'casse');
reqs.length = 0;
r = await nissya(['text', '--via', 'hote-casse', 'casse un']);
verifie('erreur serveur (500) : une reprise, puis un échec noté (l\'hôte reste inscrit)', r.code === 4 && reqs.filter(x => x.methode === 'POST').length === 2 && hotes().casse?.echecs === 1, r.out + JSON.stringify(reqs));
await nissya(['host', 'remove', 'casse']);

// ---------- retirer, fichier abîmé, clé ----------
r = await nissya(['host', 'remove', 'inconnu']);
verifie('retirer : hôte inconnu, code 1', r.code === 1 && /unknown host: inconnu/.test(r.out), r.out);
r = await nissya(['host', 'remove']);
verifie('retirer sans nom : usage, code 1', r.code === 1 && /usage: host remove/.test(r.out), r.out);
const clePartout = (dir, cle, sauf) => fs.readdirSync(dir, { withFileTypes: true }).some(e => { const f = path.join(dir, e.name); return e.isDirectory() ? clePartout(f, cle, sauf) : e.name !== sauf && fs.readFileSync(f, 'utf8').includes(cle); });
verifie('la clé n\'est écrite que dans hotes.json (ni journal, ni sorties, ni état, ni cache)', clePartout(JOURNAL, K1, 'hotes.json') === false && fs.readFileSync(path.join(JOURNAL, 'hotes.json'), 'utf8').includes(K1));
if (process.platform !== 'win32') verifie('hotes.json lisible par son seul propriétaire (0600)', (fs.statSync(path.join(JOURNAL, 'hotes.json')).mode & 0o077) === 0);
fs.writeFileSync(path.join(JOURNAL, 'hotes.json'), '{ pas du json');
r = await nissya(['status']);
verifie('fichier hotes.json abîmé : ignoré, nissya démarre', r.code === 0 && !/hote-/.test(r.out.replace(/hote-pris/g, '')), r.out);
r = await nissya(['host', 'status']);
verifie('fichier abîmé : etat dit qu\'il n\'y a aucun hôte', r.code === 0 && /no host/.test(r.out), r.out);
fs.rmSync(path.join(JOURNAL, 'hotes.json'), { force: true });

// ---------- script de cellule ----------
const SCRIPT = path.join(RACINE, 'scripts', 'hote-cellule.sh');
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
const cleP = Object.keys(process.env).find(k => k.toLowerCase() === 'path') || 'PATH';
const FAUX_JS = fw(path.join(ICI, 'faux-hote.mjs'));
const ecrireBin = (nom, texte) => fs.writeFileSync(path.join(bin, nom), texte, { mode: 0o755 });
ecrireBin('nvidia-smi', `#!/bin/bash
[ "$FAUX_VRAM" = aucun ] && exit 9
case "$1" in --query-gpu=*) printf '%s\\n' "$FAUX_VRAM" ;; *) echo '| NVIDIA-SMI 570.00  Driver Version: 570.00  CUDA Version: 12.8 |' ;; esac
`);
ecrireBin('df', `#!/bin/bash
printf 'Filesystem 1048576-blocks Used Available Capacity Mounted on\\nfaux 9999999 1 %s 1%% /\\n' "\${FAUX_DF:-9999999}"
`);
ecrireBin('llama-server', '#!/bin/bash\nexec node "$FAUX_JS" llama "$@"\n');
ecrireBin('cloudflared', '#!/bin/bash\nexec node "$FAUX_JS" cloudflared "$@"\n');
// curl : les adresses de téléchargement sont notées et « téléchargent » un fichier factice ; le reste (127.0.0.1) passe au vrai curl.
ecrireBin('curl', `#!/bin/bash
sortie=""; prec=""
for a in "$@"; do
  [ "$prec" = "-o" ] && sortie="$a"
  case "$a" in https://*) echo "$a" >> "$FAUX_TRACE/curl.txt"; trouve=1 ;; esac
  prec="$a"
done
if [ -n "\${trouve:-}" ]; then [ -n "$sortie" ] && echo gguf-factice > "$sortie"; exit 0; fi
exec "$FAUX_CURL_REEL" "$@"
`);
let nCel = 0;
async function cellule(vram, plus = {}) {
  const k = ++nCel, dir = path.join(tmp, `cel-${k}`), trace = path.join(tmp, `trace-${k}`), arret = path.join(trace, 'arret'), port = await portLibre();
  fs.mkdirSync(dir); fs.mkdirSync(trace);
  const e = { ...process.env, [cleP]: bin + path.delimiter + process.env[cleP] + (B.plus ? path.delimiter + B.plus : ''), FAUX_VRAM: vram, FAUX_TRACE: fw(trace), FAUX_ARRET: fw(arret), FAUX_JS, FAUX_CURL_REEL: B.curl,
    HOTE_DIR: fw(dir), HOTE_PORT: String(port), HOTE_NOM: 'essai',
    // Ceinture et bretelles : un vrai curl qui s'échapperait du faux ne joindrait pas Internet (proxy mort), sauf 127.0.0.1.
    https_proxy: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', ...plus };
  const x = await new Promise(res => {
    const p = spawn(B.bash, [fw(SCRIPT)], { env: e });
    let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', code => res({ code, out }));
  });
  fs.writeFileSync(arret, ''); // arrête les faux serveurs
  const lire = f => { try { return fs.readFileSync(path.join(trace, f), 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
  const cmd = /^node nissya\.mjs host add essai (\S+) --key ([0-9a-f]{48}) --model (\S+) --context (\d+)\r?$/m.exec(x.out);
  return { ...x, dir, port, cmd: cmd && { url: cmd[1], cle: cmd[2], modele: cmd[3], contexte: Number(cmd[4]) },
    llama: lire('llama.jsonl').map(l => JSON.parse(l)).find(a => a.includes('-m')), tunnel: lire('cloudflared.jsonl').map(l => JSON.parse(l)), curl: lire('curl.txt') };
}
// Un bash qui voit le PATH de l'essai : NISSYA_BASH, bash, puis (Windows) ceux de Git for Windows ; le bash de WSL ne convient pas.
// Le PATH de l'essai met les faux programmes en tête ; avec le bash de Git lancé hors de son wrapper, ses outils (coreutils, vrai curl) sont ajoutés en fin de PATH.
function trouverBash() {
  const git = process.platform === 'win32' ? (spawnSync('where', ['git'], { encoding: 'utf8' }).stdout || '').split(/\r?\n/)[0].trim() : '';
  const racine = git ? path.dirname(path.dirname(git)) : '';
  const suffixe = racine ? [path.join(racine, 'usr', 'bin'), path.join(racine, 'mingw64', 'bin')].join(path.delimiter) : '';
  const cand = [[process.env.NISSYA_BASH, ''], ['bash', ''], ...(racine ? [[path.join(racine, 'usr', 'bin', 'bash.exe'), suffixe], [path.join(racine, 'bin', 'bash.exe'), suffixe]] : [])].filter(c => c[0] && (c[0] === 'bash' || fs.existsSync(c[0])));
  for (const [c, plus] of cand) {
    const avecFaux = extra => ({ ...process.env, [cleP]: bin + path.delimiter + process.env[cleP] + (plus ? path.delimiter + plus : ''), ...extra });
    const t = spawnSync(c, ['-c', 'nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits'], { encoding: 'utf8', env: avecFaux({ FAUX_VRAM: '777' }) });
    const curl = (spawnSync(c, ['-c', 'command -v curl'], { encoding: 'utf8', env: { ...process.env, [cleP]: process.env[cleP] + (plus ? path.delimiter + plus : '') } }).stdout || '').trim();
    // Les cinq faux programmes doivent passer avant les vrais (le wrapper bin/bash.exe de Git for Windows réordonne le PATH) : sinon un vrai curl téléchargerait.
    const premiers = spawnSync(c, ['-c', 'for p in curl df nvidia-smi llama-server cloudflared; do command -v $p; done'], { encoding: 'utf8', env: avecFaux({}) }).stdout || '';
    if (t.status === 0 && (t.stdout || '').trim() === '777' && curl && premiers.trim().split(/\r?\n/).filter(l => l.includes(path.basename(tmp))).length === 5) return { bash: c, curl, plus };
  }
  return null;
}
const B = trouverBash();
if (!B) console.log('SAUTÉ script de cellule : bash avec le PATH de l\'essai introuvable (Git Bash, Linux, macOS)');
else {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  verifie('script : fins de ligne LF, syntaxe bash valide', !src.includes('\r') && spawnSync(B.bash, ['-n', fw(SCRIPT)]).status === 0);
  const DEPOT = 'unsloth/gemma-4-26B-A4B-it-GGUF';
  const paliers = [['4096', 'unsloth/gemma-4-E2B-it-GGUF', 'gemma-4-E2B-it-Q4_K_M.gguf', 'gemma-4-e2b-it', 8192], ['8192', 'unsloth/gemma-4-E4B-it-GGUF', 'gemma-4-E4B-it-Q4_K_M.gguf', 'gemma-4-e4b-it', 8192],
    ['15360', 'unsloth/gemma-4-12b-it-GGUF', 'gemma-4-12b-it-Q4_K_M.gguf', 'gemma-4-12b-it', 16384], ['23028', DEPOT, 'gemma-4-26B-A4B-it-UD-Q4_K_M.gguf', 'gemma-4-26b-a4b-it', 16384],
    ['15360\n15360', DEPOT, 'gemma-4-26B-A4B-it-UD-Q4_K_M.gguf', 'gemma-4-26b-a4b-it', 16384], ['81920', DEPOT, 'gemma-4-26B-A4B-it-UD-Q5_K_M.gguf', 'gemma-4-26b-a4b-it', 32768]];
  const res = await Promise.all(paliers.map(p => cellule(p[0])));
  paliers.forEach(([vram, depot, gguf, alias, ctx], i) => {
    const c = res[i];
    verifie(`script : VRAM ${vram.replace('\n', '+')} MiB -> ${gguf}, context ${ctx}`, c.code === 0 && c.cmd?.modele === alias && c.cmd.contexte === ctx && c.curl.includes(`https://huggingface.co/${depot}/resolve/main/${gguf}`)
      && c.llama?.[c.llama.indexOf('-m') + 1]?.endsWith(`/${gguf}`) && c.llama[c.llama.indexOf('-c') + 1] === String(ctx) && c.llama[c.llama.indexOf('--alias') + 1] === alias, c.out + JSON.stringify(c.llama) + JSON.stringify(c.curl));
  });
  const c = res[3], a = c.llama;
  verifie('script : llama-server lancé avec --api-key (celle affichée), 127.0.0.1, le port, -ngl 99, un seul créneau, sans interface web',
    c.cmd && a?.[a.indexOf('--api-key') + 1] === c.cmd.cle && a[a.indexOf('--host') + 1] === '127.0.0.1' && a[a.indexOf('--port') + 1] === String(c.port) && a[a.indexOf('-ngl') + 1] === '99' && a[a.indexOf('-np') + 1] === '1' && a.includes('--no-webui'), JSON.stringify(a));
  verifie('script : tunnel sans compte vers le serveur local (cloudflared tunnel --url), adresse trycloudflare affichée avec /v1', JSON.stringify(c.tunnel.at(-1)) === JSON.stringify(['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${c.port}`]) && c.cmd?.url === 'https://faux-essai-hote.trycloudflare.com/v1', JSON.stringify(c.tunnel) + c.out);
  verifie('script : la clé (48 hexadécimaux, différente à chaque lancement) n\'est écrite dans aucun fichier du dossier de travail', c.cmd && !clePartout(c.dir, c.cmd.cle) && new Set(res.map(x => x.cmd?.cle)).size === res.length && !src.includes(c.cmd.cle));
  const sans = (x, motif) => x.code === 1 && motif.test(x.out) && !x.cmd;
  let x = await cellule('aucun');
  verifie('script : sans GPU (nvidia-smi muet) : arrêt, code 1', sans(x, /no NVIDIA GPU detected/) && !x.llama, x.out);
  x = await cellule('15360', { HOTE_NOM: 'gpu; rm -rf ~' });
  verifie('script : HOTE_NOM refusé par nissya : arrêt avant tout téléchargement ou serveur', sans(x, /HOTE_NOM refused/) && !x.curl.length && !x.llama, x.out);
  x = await cellule('3000');
  verifie('script : VRAM trop petite : arrêt avant tout téléchargement', sans(x, /too little for a useful model/) && !x.curl.length, x.out);
  x = await cellule('15360', { FAUX_DF: '100' });
  verifie('script : disque trop plein : arrêt avant le téléchargement', sans(x, /disk: 100 MiB free/) && !x.curl.length, x.out);
  x = await cellule('15360', { FAUX_SANS_CLE: '1' });
  verifie('script : un serveur qui répond sans clé n\'est jamais exposé (pas de tunnel)', sans(x, /answers HTTP 200 without a key/) && !x.tunnel.length, x.out);
  x = await cellule('15360', { FAUX_SANS_ADRESSE: '1' });
  verifie('script : tunnel sans adresse : arrêt, code 1, aucune commande affichée', sans(x, /no tunnel address/), x.out);
  // La commande affichée, adresse du tunnel remplacée par le faux serveur, est acceptée telle quelle par nissya.
  CLES.add(c.cmd.cle);
  r = await nissya(['host', 'add', 'essai', `${URL_HOTE}/v1`, '--key', c.cmd.cle, '--model', c.cmd.modele, '--context', String(c.cmd.contexte)]);
  verifie('commande affichée : acceptée par nissya (clé, modèle et contexte du script)', r.code === 0 && hotes().essai?.cle === c.cmd.cle && hotes().essai.modele === c.cmd.modele && hotes().essai.contexte === c.cmd.contexte && /probe: reachable/.test(r.out), r.out);
  reqs.length = 0;
  r = await nissya(['text', '--via', 'hote-essai', 'question de bout en bout']);
  verifie('commande affichée : l\'hôte répond avec la clé générée par le script', r.code === 0 && /réponse hôte/.test(r.out) && reqs.every(q => q.auth === `Bearer ${c.cmd.cle}`) && reqs.at(-1).modele === c.cmd.modele, r.out + JSON.stringify(reqs));
}

srv.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
