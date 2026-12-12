// Vérifie avec le vrai programme de l'agent que le crochet joue son rôle, sans modèle ni quota (l'API est un faux serveur local) :
//   node test/verif-claude.mjs [chemin du programme]
// Le programme est cherché dans l'argument, CLAUDE_CODE_EXECPATH, puis le PATH. Réglages, journal et projet sont dans un dossier temporaire.
// Hors de la boucle de test/essai.mjs : il lance le vrai programme, ce que les autres essais ne font pas. Code 2 si le programme est introuvable.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NISSYA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nissya.mjs');
// Environnement propre : rien de ce que l'application hôte injecte (session parente, modules, jetons) ne passe au processus d'essai.
const propre = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => k === 'CLAUDE_CODE_GIT_BASH_PATH' || !/^(CLAUDE|ANTHROPIC|MCP_|DISABLE_|CC_|NISSYA_)/i.test(k)));
const version = c => { const t = spawnSync(c, ['--version'], { encoding: 'utf8', env: propre(), timeout: 30000 }); return t.status === 0 ? /\d+\.\d+\.\d+/.exec(t.stdout)?.[0] : null; };
const PROGRAMME = [process.argv[2], process.env.CLAUDE_CODE_EXECPATH, 'claude'].filter(Boolean).find(version);
if (!PROGRAMME) { console.log('ignoré : programme introuvable (passer son chemin en argument)'); process.exit(2); }
console.log(`programme : ${PROGRAMME} (${version(PROGRAMME)})`);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-verif-'));
const reglages = path.join(tmp, 'agent'), projet = path.join(tmp, 'projet'), journal = path.join(tmp, 'journal'), config = path.join(tmp, 'nissya.config.json');
fs.mkdirSync(reglages); fs.mkdirSync(projet);
fs.writeFileSync(config, JSON.stringify({ profils: {}, workers: {}, crochet: { commandes: ['node bruit.mjs'] } }));
fs.writeFileSync(path.join(projet, 'bruit.mjs'), "import fs from 'node:fs';\nfs.writeFileSync('a-tourne.txt', 'oui');\nconst n = Number(process.argv[2] || 100);\nfor (let i = 1; i <= n; i++) console.log(i === 7 ? 'ERREUR: boum' : 'ligne ' + i);\nprocess.exit(Number(process.argv[3] || 0));");
fs.writeFileSync(path.join(projet, 'autre.mjs'), "console.log('SORTIE-BRUTE');");

// Faux serveur de l'API : le « modèle » demande l'outil Bash avec la commande du scénario, puis conclut dès qu'il a le résultat.
let courant = null;
const sse = (r, evts) => { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); for (const [e, d] of evts) r.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`); r.end(); };
const debut = id => ['message_start', { type: 'message_start', message: { id, type: 'message', role: 'assistant', model: 'essai', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }];
const fin = (raison, n) => [['content_block_stop', { type: 'content_block_stop', index: 0 }], ['message_delta', { type: 'message_delta', delta: { stop_reason: raison, stop_sequence: null }, usage: { output_tokens: n } }], ['message_stop', { type: 'message_stop' }]];
const texte = (id, t) => [debut(id),['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }], ...fin('end_turn', 2)];
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d);
  q.on('end', () => {
    let j = null; try { j = JSON.parse(b); } catch {}
    if (q.method !== 'POST' || !/\/v1\/messages/.test(q.url)) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{}'); }
    const dernier = j?.messages?.at(-1), resultats = Array.isArray(dernier?.content) ? dernier.content.filter(c => c.type === 'tool_result') : [];
    if (!(j?.tools || []).some(t => t.name === 'Bash')) { // appel annexe (titre, résumé…)
      if (!j?.stream) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ id: 'msg_aux', type: 'message', role: 'assistant', model: 'essai', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } })); }
      return sse(r, texte('msg_aux', 'ok'));
    }
    if (resultats.length) { // le programme a rendu le résultat de l'outil : on le garde et on conclut
      if (courant) courant.resultat = resultats.map(x => ({ erreur: !!x.is_error, texte: typeof x.content === 'string' ? x.content : (x.content || []).map(c => c.text || '').join('\n') }))[0];
      return sse(r, texte('msg_fin', 'fini'));
    }
    sse(r, [debut('msg_outil'), ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_essai01', name: 'Bash', input: {} } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({ command: courant?.commande, description: 'essai' }) } }], ...fin('tool_use', 20)]);
  });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));

const env = { ...propre(), CLAUDE_CONFIG_DIR: reglages, NISSYA_CONFIG: config, NISSYA_JOURNAL: journal, HISTORIQUE_AGENT: path.join(tmp, 'pas-d-historique'),
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${srv.address().port}`, ANTHROPIC_API_KEY: 'cle-factice-pour-essai-local', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1' };
const fReglages = path.join(reglages, 'settings.json');

// Un scénario : crochet installé par la commande nissya (comme l'utilisateur), éventuelles règles de permission, une demande d'outil Bash.
async function scenario(commande, permissions) {
  fs.rmSync(fReglages, { force: true }); fs.rmSync(path.join(projet, 'a-tourne.txt'), { force: true }); fs.rmSync(journal, { recursive: true, force: true });
  const inst = spawnSync(process.execPath, [NISSYA, 'crochet', 'installer'], { env, encoding: 'utf8' });
  if (inst.status !== 0) return { erreurInstall: inst.stdout + inst.stderr };
  if (permissions) { const o = JSON.parse(fs.readFileSync(fReglages, 'utf8')); o.permissions = permissions; fs.writeFileSync(fReglages, JSON.stringify(o)); }
  courant = { commande, resultat: null };
  const debug = path.join(tmp, 'debug.log');
  const p = spawn(PROGRAMME, ['-p', 'lance la commande', '--permission-mode', 'bypassPermissions', '--no-session-persistence', '--max-turns', '3', '--model', 'sonnet', '--debug-file', debug], { cwd: projet, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; p.stdout.on('data', () => {}); p.stderr.on('data', d => err += d);
  const delai = await new Promise(res => { const t = setTimeout(() => { p.kill(); res(true); }, 90000); p.on('close', () => { clearTimeout(t); res(false); }); });
  const journalLignes = fs.existsSync(path.join(journal, 'journal.jsonl')) ? fs.readFileSync(path.join(journal, 'journal.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const s = { ...courant.resultat, tourne: fs.existsSync(path.join(projet, 'a-tourne.txt')), journal: journalLignes, delai, err: err.trim().slice(0, 300) };
  if (!courant.resultat) s.debug = (fs.existsSync(debug) ? fs.readFileSync(debug, 'utf8') : '').split('\n').slice(-15).join('\n');
  return s;
}

let echecs = 0;
const verifie = (nom, cond, info) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; if (info) console.log(info); } };
let s = await scenario('node bruit.mjs 100 3');
verifie('commande de la liste blanche : réécrite, code de sortie 3 gardé, erreur et fin visibles, sortie réduite, exécutée une fois',
  !!s.texte && s.erreur && /Exit code 3/.test(s.texte) && /code 3, \d+,\d s, 100 lignes, sortie complète : /.test(s.texte) && /7: ERREUR: boum/.test(s.texte) && /^ligne 100$/m.test(s.texte) && !/^ligne 50$/m.test(s.texte) && s.tourne, s);
verifie('journal : une ligne « crochet » avec une économie positive', s.journal?.length === 1 && s.journal[0].cmd === 'crochet' && s.journal[0].code === 3 && s.journal[0].economise > 0, s.journal);
s = await scenario('node bruit.mjs 100 3', { deny: ['Bash(node bruit.mjs:*)'] });
verifie('règle deny sur la commande : laissée telle quelle, refusée par l\'agent, jamais exécutée', !!s.texte && s.erreur && !s.tourne && !/sortie complète/.test(s.texte) && !s.journal.length, s);
s = await scenario('node autre.mjs');
verifie('commande hors liste blanche : exécutée telle quelle, sortie brute', !!s.texte && !s.erreur && /SORTIE-BRUTE/.test(s.texte) && !/sortie complète/.test(s.texte) && !s.journal.length, s);

srv.close(); srv.closeAllConnections?.();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
