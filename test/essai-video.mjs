// Essai de la vidéo locale par l'API Files : node test/essai-video.mjs (faux serveur Gemini, aucun vrai modèle, code 0 si tout est vert).
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-video-'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const CLE_BONNE = 'cle-bonne-essai', CLE_QUOTA = 'cle-quota-essai';

// Faux serveur : envoi à reprise (start, morceaux, finalize), état PROCESSING puis ACTIVE, suppression, generateContent.
const fichiers = new Map(), morceaux = [], demandes = [], starts = [], gen = [];
let n = 0;
const srv = http.createServer((q, r) => {
  const bufs = []; q.on('data', d => bufs.push(d));
  q.on('end', () => {
    const corps = Buffer.concat(bufs), cle = q.headers['x-goog-api-key'], cmd = q.headers['x-goog-upload-command'];
    const json = (o, code = 200) => { r.statusCode = code; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
    demandes.push(`${q.method} ${q.url}`);
    if (q.method === 'POST' && q.url === '/upload/v1beta/files' && cmd === 'start') {
      starts.push({ cle, taille: Number(q.headers['x-goog-upload-header-content-length']), mime: q.headers['x-goog-upload-header-content-type'], protocole: q.headers['x-goog-upload-protocol'] });
      if (cle === CLE_QUOTA) return json({ error: { message: 'Rate limit exceeded' } }, 429);
      const id = `f${++n}`;
      fichiers.set(id, { id, cle, recu: [], total: 0, taille: starts.at(-1).taille, mime: starts.at(-1).mime, polls: 0, supprime: false, final: false });
      r.setHeader('x-goog-upload-url', `http://127.0.0.1:${PORT}/up/${id}`); r.setHeader('x-goog-upload-chunk-granularity', '262144');
      return json({});
    }
    const up = q.url.match(/^\/up\/(f\d+)$/);
    if (q.method === 'POST' && up) {
      const f = fichiers.get(up[1]), off = Number(q.headers['x-goog-upload-offset']);
      morceaux.push({ id: f.id, off, n: corps.length, cmd, cle });
      if (off !== f.total) return json({ error: { message: `offset ${off} au lieu de ${f.total}` } }, 400);
      f.recu.push(corps); f.total += corps.length;
      if (!/finalize/.test(cmd)) return json({});
      if (f.total !== f.taille) return json({ error: { message: 'taille incomplète' } }, 400);
      f.final = true; f.contenu = Buffer.concat(f.recu);
      return json({ file: { name: `files/${f.id}`, uri: `http://127.0.0.1:${PORT}/v1beta/files/${f.id}`, mimeType: f.mime, state: 'PROCESSING', sizeBytes: String(f.taille) } });
    }
    const fi = q.url.match(/^\/v1beta\/files\/(f\d+)$/);
    if (fi) {
      const f = fichiers.get(fi[1]);
      if (q.method === 'DELETE') { f.supprime = true; return json({}); }
      f.polls++;
      const refus = f.contenu.subarray(0, 4).toString() === 'FAIL';
      return json({ name: `files/${f.id}`, uri: `http://127.0.0.1:${PORT}/v1beta/files/${f.id}`, mimeType: f.mime, state: refus ? 'FAILED' : f.polls >= 2 ? 'ACTIVE' : 'PROCESSING' });
    }
    if (q.method === 'POST' && /:generateContent$/.test(q.url)) {
      const b = JSON.parse(corps.toString()), parts = b.contents[0].parts;
      gen.push({ cle, modele: q.url, parts });
      if (q.url.includes('/g-refuse:')) return json({ error: { message: 'modèle indisponible' } }, 400);
      const fd = parts.find(p => p.file_data), inl = parts.find(p => p.inline_data);
      let rep = 'rien';
      if (fd) {
        const f = [...fichiers.values()].find(x => fd.file_data.file_uri.endsWith(`/${x.id}`));
        rep = f && f.polls >= 2 && !f.supprime ? `fichier vu : ${f.total} octets, ${sha(f.contenu).slice(0, 16)}` : 'fichier inconnu ou pas prêt';
      } else if (inl) rep = `en ligne : ${Buffer.from(inl.inline_data.data, 'base64').length} octets`;
      return json({ candidates: [{ content: { parts: [{ text: rep }] } }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 20 } });
    }
    json({ error: { message: `route inconnue ${q.method} ${q.url}` } }, 404);
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port, API = `http://127.0.0.1:${PORT}/v1beta`;
const gem = (cle, modele = 'g') => ({ type: 'gemini', base: API, cle, modele });
const cfg = { reprise_ms: 20, video_en_ligne: 100000, video_morceau: 262144, video_sonde_ms: 20, video_max: 2000000,
  profils: { video: ['f-bon'] }, workers: { 'f-bon': gem('VCLE_BONNE'), 'f-quota': gem('VCLE_QUOTA'), 'f-refuse': gem('VCLE_BONNE', 'g-refuse'), 'f-bon2': gem('VCLE_BONNE', 'g2') } };
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: path.join(tmp, 'journal'), VCLE_BONNE: CLE_BONNE, VCLE_QUOTA: CLE_QUOTA };
const lancer = args => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env, cwd: tmp });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => res({ code, out }));
});
let echecs = 0;
const verifie = (nom, cond, out = '') => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };
const motif = (taille, graine = 0) => { const b = Buffer.alloc(taille); for (let i = 0; i < taille; i++) b[i] = (i * 7 + graine) % 251; return b; };

try {
  const grosse = motif(700000), petite = motif(50000), refusee = Buffer.concat([Buffer.from('FAIL'), motif(150000, 3)]), enorme = motif(2100000, 5);
  const ecrire = (nom, b) => { const f = path.join(tmp, nom); fs.writeFileSync(f, b); return f; };
  const fGrosse = ecrire('grosse.mp4', grosse), fPetite = ecrire('petite.mp4', petite), fRefusee = ecrire('refusee.mp4', refusee), fEnorme = ecrire('enorme.mp4', enorme);

  // Petite vidéo : dans la requête, aucun envoi.
  let r = await lancer(['video', fPetite, 'que vois-tu ?']);
  verifie('petite vidéo : en ligne, aucun envoi à l\'API Files', r.code === 0 && /en ligne : 50000 octets/.test(r.out) && !starts.length && !morceaux.length, r.out);

  // Grosse vidéo : session, morceaux dans l'ordre, finalisation, attente d'ACTIVE, réponse, suppression.
  r = await lancer(['video', fGrosse, 'que vois-tu ?']);
  const f1 = fichiers.get('f1');
  verifie('grosse vidéo : réponse sur les octets envoyés', r.code === 0 && r.out.includes(`fichier vu : 700000 octets, ${sha(grosse).slice(0, 16)}`), r.out);
  verifie('grosse vidéo : session ouverte avec taille, type et protocole à reprise', starts.length === 1 && starts[0].taille === 700000 && starts[0].mime === 'video/mp4' && starts[0].protocole === 'resumable' && starts[0].cle === CLE_BONNE, JSON.stringify(starts));
  verifie('grosse vidéo : trois morceaux dans l\'ordre, finalisation au dernier', morceaux.length === 3 && morceaux.map(m => m.off).join() === '0,262144,524288' && morceaux.map(m => m.n).join() === '262144,262144,175712' && morceaux.map(m => /finalize/.test(m.cmd)).join() === 'false,false,true', JSON.stringify(morceaux));
  verifie('grosse vidéo : la clé ne part pas avec les morceaux', morceaux.every(m => m.cle === undefined), JSON.stringify(morceaux));
  verifie('grosse vidéo : attend l\'état ACTIVE avant de demander', f1.polls >= 2 && gen.length === 2 && gen.at(-1).parts.some(p => p.file_data?.file_uri.endsWith('/f1') && p.file_data.mime_type === 'video/mp4'), JSON.stringify(gen.at(-1)));
  verifie('grosse vidéo : fichier supprimé de l\'API en fin de commande', f1.supprime === true && demandes.includes('DELETE /v1beta/files/f1'), demandes.join('\n'));
  verifie('grosse vidéo : aucune clé dans la sortie', !r.out.includes(CLE_BONNE), r.out);

  // Même demande : réponse du cache, aucun nouvel envoi ni nouvel appel.
  const avant = { s: starts.length, g: gen.length };
  r = await lancer(['video', fGrosse, 'que vois-tu ?']);
  verifie('même vidéo, même question : cache, aucun envoi ni appel', r.code === 0 && /cached answer/.test(r.out) && starts.length === avant.s && gen.length === avant.g, r.out);

  // Question différente : nouvel envoi (le premier a été supprimé).
  r = await lancer(['video', fGrosse, 'combien de personnes ?']);
  verifie('autre question : nouvel envoi du fichier', r.code === 0 && starts.length === avant.s + 1 && /fichier vu : 700000 octets/.test(r.out), r.out);

  // Deux travailleurs de la même clé : un seul envoi, le second réutilise le fichier.
  const s0 = starts.length;
  r = await lancer(['video', fGrosse, 'et le son ?', '--via', 'f-refuse,f-bon2']);
  verifie('même clé : le premier travailleur refuse, le second réutilise le fichier envoyé (un seul envoi)', r.code === 0 && starts.length === s0 + 1 && /fichier vu : 700000 octets/.test(r.out) && gen.filter(g => g.modele.includes('/g-refuse:')).length >= 1, r.out + JSON.stringify(starts.slice(s0)));

  // Clé en quota à l'ouverture de l'envoi : travailleur mis en pause, le suivant (autre clé) reprend.
  const s1 = starts.length;
  r = await lancer(['video', fGrosse, 'une dernière ?', '--via', 'f-quota,f-bon']);
  verifie('quota à l\'envoi : travailleur en pause, le suivant répond', r.code === 0 && starts.length === s1 + 2 && starts[s1].cle === CLE_QUOTA && /quota reached/.test(r.out) && /fichier vu : 700000 octets/.test(r.out), r.out);

  // Traitement refusé par l'API : échec net, fichier supprimé.
  r = await lancer(['video', fRefusee, 'que vois-tu ?']);
  const fr = [...fichiers.values()].find(f => f.contenu?.subarray(0, 4).toString() === 'FAIL');
  verifie('traitement refusé (FAILED) : aucun travailleur ne répond, fichier supprimé', r.code === 4 && /video processing rejected/.test(r.out) && fr?.supprime === true, r.out);

  // Fichier au-delà de la limite : refusé avant tout envoi.
  const s2 = starts.length;
  r = await lancer(['video', fEnorme, 'que vois-tu ?']);
  verifie('fichier au-delà de video_max : refusé avant tout envoi', r.code === 1 && /at most 2 MB/.test(r.out) && starts.length === s2, r.out);

  // Fichier introuvable : erreur claire, aucun envoi.
  r = await lancer(['video', path.join(tmp, 'absente.mp4'), 'que vois-tu ?']);
  verifie('fichier introuvable : erreur, aucun envoi', r.code === 1 && starts.length === s2, r.out);
} finally {
  srv.close(); srv.closeAllConnections?.();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(echecs ? `${echecs} échec(s)` : 'video : tout est vert');
process.exitCode = echecs ? 1 : 0;
