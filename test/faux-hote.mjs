// Faux llama-server et faux cloudflared pour l'essai du script de cellule : node faux-hote.mjs <llama|cloudflared> [arguments du vrai programme]
// FAUX_TRACE : dossier où chaque faux programme écrit ses arguments ; FAUX_ARRET : fichier dont la présence l'arrête (sinon 60 s) ;
// FAUX_SANS_CLE=1 : le serveur répond sans clé ; FAUX_SANS_ADRESSE=1 : le tunnel n'affiche aucune adresse et s'arrête.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [mode, ...args] = process.argv.slice(2), trace = process.env.FAUX_TRACE, arret = process.env.FAUX_ARRET;
const valeur = nom => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };
const attendre = () => { const t = setInterval(() => { if (!arret || fs.existsSync(arret)) process.exit(0); }, 100); setTimeout(() => process.exit(0), 60000).unref(); return t; };
if (trace) fs.appendFileSync(path.join(trace, `${mode}.jsonl`), JSON.stringify(args) + '\n');

if (mode === 'llama') {
  if (args.includes('--version')) { console.log('version: faux'); process.exit(0); }
  if (args.includes('--list-devices')) { console.log('Available devices:\n  CUDA0: Faux GPU (24000 MiB, 23000 MiB free)'); process.exit(0); }
  const cle = valeur('--api-key'), alias = valeur('--alias');
  http.createServer((q, r) => {
    r.setHeader('content-type', 'application/json');
    if (q.url === '/health') return r.end('{"status":"ok"}');
    if (!process.env.FAUX_SANS_CLE && q.headers.authorization !== `Bearer ${cle}`) { r.statusCode = 401; return r.end('{"error":{"message":"Invalid API Key","code":401}}'); }
    r.end(JSON.stringify({ data: [{ id: alias }] }));
  }).listen(Number(valeur('--port')), valeur('--host'), attendre);
} else if (mode === 'cloudflared') {
  if (process.env.FAUX_SANS_ADRESSE) { console.error('failed to request quick tunnel'); process.exit(1); }
  console.error('INF Requesting new quick Tunnel on trycloudflare.com...');
  console.error('INF |  https://faux-essai-hote.trycloudflare.com  |');
  attendre();
}
