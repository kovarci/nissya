// banc : tâches courtes dont la réponse est contrôlée localement, pour mesurer chaque travailleur.
// Export : async (cmd, pos, opts, ctx) => code. Résultats au journal (cmd banc) et dans journal/banc.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const JOURNAL_BANC = `[1/4] cc -c src/main.c -o build/main.o
src/main.c:12:5: warning: unused variable 'tmp' [-Wunused-variable]
[2/4] cc -c src/analyse.c -o build/analyse.o
src/analyse.c:128:9: error: 'compteur' undeclared (first use in this function)
src/analyse.c:128:9: note: each undeclared identifier is reported only once
[3/4] cc -c src/rendu.c -o build/rendu.o
src/rendu.c:57:14: error: expected ';' before '}' token
src/rendu.c:61:1: warning: control reaches end of non-void function
ninja: build stopped: subcommand failed.`;
// Nouveau fichier : lignes 10 à 18 ; le bogue (i <= t.length) est à la ligne 13.
const DIFF_BANC = `--- a/src/liste.js
+++ b/src/liste.js
@@ -10,7 +10,9 @@
 // Somme des éléments du tableau t.
 export function total(t) {
   let s = 0;
-  for (const x of t) s += x;
+  for (let i = 0; i <= t.length; i++) {
+    s += t[i];
+  }
   return s;
 }
 `;
const entiers = t => (t.replace(/(\d)[\s  ](?=\d{3}\b)/g, '$1').match(/-?\d+/g) || []).map(Number);
function objetJson(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  try { return a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null; } catch { return null; }
}
// Code du modèle : contexte vm vide, sans eval ni Function sur des chaînes, une seconde au plus.
function codeOk(t) {
  const c = ((t.match(/```[a-z]*\s*\n([\s\S]*?)```/i) || [, t])[1]).replace(/^\s*export\s+(default\s+)?/gm, '');
  try {
    // afterEvaluate : les microtâches (await sans fin) tournent sous le même délai, pas après lui sur la file de l'hôte.
    const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' }); // sans prototype : pas de chemin vers le Function de l'hôte
    const r = vm.runInContext(`${c}\n;typeof inverse === 'function' ? [inverse('abc'), inverse(''), inverse('nissya')].join('|') : ''`, ctx, { timeout: 1000 });
    return r === 'cba||ayssin';
  } catch { return false; }
}
export const TACHES = {
  calcul: { q: 'What is 17 × 23 + 4? Answer with the number only.', ok: t => entiers(t).at(-1) === 395 },
  json: { q: "Give the capital of Italy as a JSON object {\"pays\": \"...\", \"capitale\": \"...\"}, with no text around it.",
    ok: t => /^rom[ea]$/i.test(String(objetJson(t)?.capitale ?? '').trim()) },
  code: { q: "Write in JavaScript a function inverse(s) that returns the string s reversed. Answer with the code only.", ok: codeOk },
  erreur: { q: `Here is the output of a build. Give the file and the line of the first error, in the form file:line, and nothing else.\n\n${JOURNAL_BANC}`,
    ok: t => { const m = t.match(/([\w./\\-]+\.c):(\d+)/); return !!m && `${path.basename(m[1].replace(/\\/g, '/'))}:${m[2]}` === 'analyse.c:128'; } },
  relecture: { q: `Review this diff: it introduces a bug. Give only the number of the faulty line in the new file.\n\n${DIFF_BANC}`,
    ok: t => { const n = entiers(t).filter(x => x >= 10 && x <= 18); return n.length > 0 && n.every(x => x === 13); } },
};
const BRIEF_AGENT = "Create in this folder the file somme.mjs (ES module) that exports a function somme(a, b) returning a + b. Create nothing else.\n";
const CRITERE_AGENT = `node -e "import('./somme.mjs').then(m=>process.exit(m.somme(2,3)===5?0:1),()=>process.exit(1))"`;
const sansReflexion = t => String(t).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
const dormir = ms => new Promise(r => setTimeout(r, ms));

export default async function banc(cmd, pos, opts, ctx) {
  const { cfg, JOURNAL, log, noter, etat, pauser, appeler, agir, ErreurQuota } = ctx;
  const taches = opts.taches ? opts.taches.split(',') : Object.keys(TACHES);
  const inconnues = taches.filter(t => !TACHES[t]);
  if (inconnues.length) throw new Error(`unknown task: ${inconnues.join(', ')} (tasks: ${Object.keys(TACHES).join(', ')})`);
  const agent = n => cfg.workers[n]?.type === 'cli' && cfg.workers[n].mode !== 'texte';
  const noms = opts.via ? opts.via.split(',') : Object.keys(cfg.workers).filter(n => cfg.workers[n].actif !== false && cfg.workers[n].banc !== false && (opts.agents || !agent(n)));
  const prets = [], sautes = [];
  for (const n of noms) { const s = etat(n); if (s === 'ok') prets.push(n); else sautes.push(`${n} (${s})`); }
  if (!prets.length) { log('bench: no worker available', opts.via ? sautes.join(', ') : '(see status)'); return 4; }
  log(`bench: ${prets.length} worker(s), no cache; text: ${taches.join(', ')}${prets.some(agent) ? '; agents: act (somme.mjs)' : ''}...`);
  // --delai passe avant le délai du travailleur ; sans lui : celui du travailleur, sinon 120 s (texte) et 600 s (agents).
  const delaiT = opts.delai ? Number(opts.delai) : null, delaiA = Number(opts.delai || 600);

  async function texte(nom, tache) {
    const w = cfg.workers[nom], t0 = Date.now();
    try {
      const { t, jetons } = await appeler(nom, { ...w, delai: delaiT || w.delai || 120 }, TACHES[tache].q);
      const ok = TACHES[tache].ok(sansReflexion(t)), duree = (Date.now() - t0) / 1000;
      noter({ cmd: 'banc', tache, travailleur: nom, modele: w.modele, resultat: ok ? 'ok' : 'echec', duree: Math.round(duree), jetons, ...(ok ? {} : { reponse: t.slice(0, 200) }) });
      return { tache, ok, duree, ...(ok ? {} : { detail: `answer: ${t.slice(0, 200)}` }) };
    } catch (e) {
      const duree = (Date.now() - t0) / 1000, quota = e instanceof ErreurQuota;
      const msg = String(e.name === 'AbortError' ? 'timed out' : e.cause?.code || e.message).slice(0, 200);
      if (quota) pauser(nom, msg, e.attente);
      noter({ cmd: 'banc', tache, travailleur: nom, modele: w.modele, resultat: quota ? 'quota' : 'echec', duree: Math.round(duree), erreur: msg });
      return { tache, ok: false, duree, quota, detail: msg };
    }
  }
  async function agir1(nom) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-banc-')), brief = dir + '.brief.md', t0 = Date.now();
    try {
      fs.writeFileSync(brief, BRIEF_AGENT);
      const code = await agir({ brief, dans: dir, via: nom, essais: 1, delai: delaiA, critere: CRITERE_AGENT, cmd: 'banc', tache: 'agent' });
      return { tache: 'agent', ok: code === 0, duree: (Date.now() - t0) / 1000, ...(code ? { detail: `code ${code}` } : {}) };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(brief, { force: true }); }
  }
  // Agents et travailleurs en parallèle, tâches à la suite ; une limite par minute est attendue (65 s au plus), une autre arrête le travailleur.
  const av = console.log; console.log = () => {}; // agir et pauser écrivent : la console ne garde que le bilan
  let lignes;
  try {
    lignes = await Promise.all(prets.map(async nom => {
      if (agent(nom)) return { nom, res: [await agir1(nom)] };
      const res = [];
      for (const t of taches) {
        for (let i = 0; i < 13 && /^limite (rpm|tpm)/.test(etat(nom)); i++) await dormir(5000);
        const s = etat(nom);
        if (s !== 'ok') { res.push({ tache: t, ok: false, duree: 0, non_faite: true, detail: s }); continue; }
        const r = await texte(nom, t);
        res.push(r);
        if (r.quota) break;
      }
      return { nom, res };
    }));
  } finally { console.log = av; }

  const f = path.join(JOURNAL, 'banc.json');
  let b = {}; try { b = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const quand = new Date().toISOString(), L = Math.max(11, ...prets.map(n => n.length));
  let reussis = 0, total = 0;
  for (const { nom, res } of lignes) {
    const faits = res.filter(r => !r.non_faite), ok = faits.filter(r => r.ok);
    b[nom] = b[nom] || {};
    for (const r of faits) b[nom][r.tache] = { ok: r.ok, quand, duree: Math.round(r.duree * 10) / 10, modele: cfg.workers[nom]?.modele, ...(r.detail ? { detail: r.detail } : {}) };
    reussis += ok.length; total += faits.length;
    const moy = faits.length ? faits.reduce((s, r) => s + r.duree, 0) / faits.length : 0;
    const ratees = res.filter(r => !r.ok).map(r => r.non_faite ? `${r.tache} (not done)` : r.quota ? `${r.tache} (quota)` : r.tache);
    console.log(`  ${nom.padEnd(L)} ${`${ok.length}/${res.length}`.padStart(5)}  ${moy.toFixed(1).padStart(6)} s${ratees.length ? `  failed: ${ratees.join(', ')}` : ''}`);
  }
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(b, null, 1));
  if (sautes.length) log(opts.via ? `skipped: ${sautes.join(', ')}` : `${sautes.length} worker(s) unavailable, see status`);
  log(`bench: ${reussis}/${total} passed; details: ${f}`);
  return reussis === total ? 0 : 1;
}
