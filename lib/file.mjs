// file (file d'attente de commandes) et meilleur (meilleur de N travailleurs). Export : async (cmd, pos, opts, ctx) => code.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as P from './pause.mjs';
import { ecrireJson } from './stockage.mjs';

const git = (cwd, args, extra = {}) => spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, ...extra });
const tuer = pid => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    // SIGTERM d'abord : le nissya enfant tue alors le groupe de son agent ; SIGKILL ensuite s'il traîne.
    try { process.kill(-pid, 'SIGTERM'); } catch {}
    setTimeout(() => { try { process.kill(-pid, 'SIGKILL'); } catch {} }, 2000).unref();
  }
};
const AFF = { attente: 'waiting', encours: 'running', fini: 'done', decision: 'decision', interrompue: 'interrupted' }, aff = st => AFF[st] || st;
const vivant = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// ---------- file ----------
async function file(pos, ctx) {
  const dir = path.join(ctx.JOURNAL, 'file'), verrou = path.join(dir, '.verrou');
  const lireTaches = () => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; }
  }).filter(Boolean) : [];
  const ecrire = t => ecrireJson(path.join(dir, `${t.id}.json`), t); // atomique : file etat et decisions.majTache ne lisent jamais une tâche à moitié écrite
  // pid de l'exécuteur vivant qui tient le verrou, sinon 0.
  const executeur = () => { const pid = Number(ctx.lire(verrou)); return pid && vivant(pid) ? pid : 0; };
  const sub = pos[0];
  if (sub === 'ajouter') {
    const k = process.argv.findIndex((x, i) => i >= 3 && (x === 'add' || x === 'ajouter')), args = k < 0 ? [] : process.argv.slice(k + 1); // commande brute, options comprises
    if (!args.length) { ctx.log('queue add <nissya command...>'); return 1; }
    fs.mkdirSync(dir, { recursive: true });
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    ecrire({ id, cree: new Date().toISOString(), args, cwd: process.cwd(), statut: 'attente' });
    ctx.log(`queue: ${id} added (${args.join(' ')})`);
    return 0;
  }
  if (sub === 'etat') {
    const l = lireTaches().slice(-20), vif = executeur();
    if (!l.length) console.log('queue empty');
    // Sans exécuteur vivant, une tâche « encours » est orpheline : le prochain executer la notera interrompue.
    for (const t of l) console.log(`${t.id}  ${aff(t.statut === 'encours' && !vif ? 'interrompue' : t.statut)}${t.statut === 'decision' && t.decision ? ` ${t.decision}` : ''}${t.code != null ? ` (code ${t.code})` : ''}  ${t.args.join(' ').slice(0, 80)}`);
    const g = P.lire(ctx.JOURNAL);
    if (g) console.log(P.texte(g));
    return 0;
  }
  if (sub === 'relancer') {
    const t = lireTaches().find(x => x.id === pos[1]);
    if (!t) { ctx.log(`queue: task ${pos[1] || '?'} not found`); return 1; }
    if (t.statut === 'attente' || (t.statut === 'encours' && executeur())) { ctx.log(`queue: ${t.id} is already ${aff(t.statut)}`); return 1; }
    if (t.statut === 'decision') { ctx.log(`queue: ${t.id} is waiting for decision ${t.decision} (node nissya.mjs answer ${t.decision} <choice|text>, or decisions close ${t.decision})`); return 1; }
    for (const k of ['code', 'debut', 'fin', 'sortie', 'decision']) delete t[k];
    t.statut = 'attente'; ecrire(t);
    ctx.log(`queue: ${t.id} put back in the queue`);
    return 0;
  }
  if (sub === 'executer') {
    fs.mkdirSync(dir, { recursive: true });
    const prendre = () => { try { fs.writeFileSync(verrou, String(process.pid), { flag: 'wx' }); return true; } catch { return false; } };
    if (!prendre()) {
      const pid = executeur();
      if (pid) { ctx.log(`queue: already running (pid ${pid})`); return 1; }
      fs.rmSync(verrou, { force: true }); // verrou périmé : son exécuteur est mort
      if (!prendre()) { ctx.log('queue: another runner has just started'); return 1; }
    }
    const nissya = path.join(ctx.ICI, 'nissya.mjs');
    let n = 0;
    try {
      // Verrou pris : une tâche « encours » vient d'un exécuteur mort. Jamais relancée seule (son agir peut tourner
      // encore, ou elle a fait tomber l'exécuteur) : file relancer <id>.
      for (const t of lireTaches().filter(x => x.statut === 'encours')) {
        t.statut = 'interrompue'; ecrire(t);
        ctx.log(`queue: ${t.id} interrupted (runner stopped midway); queue retry ${t.id} to resume it`);
      }
      // Pause générale : aucune tâche ne démarre, l'exécuteur attend la reprise (ou l'échéance de la pause).
      // Une tâche dont l'agent pose une question reste « decision » : la décision est dans la boîte, les autres tâches continuent.
      for (;;) {
        if (!lireTaches().some(x => x.statut === 'attente')) break;
        await P.attendre(ctx.JOURNAL, ctx.log, ctx.cfg.pause_sonde_ms ?? 3000);
        const t = lireTaches().find(x => x.statut === 'attente');
        if (!t) break;
        t.statut = 'encours'; t.debut = new Date().toISOString(); ecrire(t);
        const sortie = path.join(dir, `${t.id}.txt`);
        const fd = fs.openSync(sortie, 'w');
        t.code = await new Promise(res => {
          const p = spawn(process.execPath, [nissya, ...t.args], { cwd: t.cwd, stdio: ['ignore', fd, fd], windowsHide: true, env: { ...process.env, NISSYA_TACHE: t.id } });
          p.on('error', () => res(127)); p.on('close', c => res(c ?? 1));
        });
        fs.closeSync(fd);
        if (t.code === 5 && P.vise(P.lire(ctx.JOURNAL))) { // une pause générale est tombée en cours de route : la tâche repart à la reprise
          t.statut = 'attente'; delete t.code; delete t.debut; ecrire(t);
          ctx.log(`queue: ${t.id} suspended by the pause`);
          continue;
        }
        const vue = lireTaches().find(x => x.id === t.id); // le fils a pu lier une décision à la tâche
        t.statut = vue?.statut === 'decision' ? 'decision' : 'fini';
        if (vue?.decision) t.decision = vue.decision;
        t.fin = new Date().toISOString(); t.sortie = sortie; ecrire(t);
        ctx.log(`queue: ${t.id} ${t.statut === 'decision' ? `waiting for decision ${t.decision || '?'}` : 'finished'} (code ${t.code})`);
        n++;
      }
    } finally { fs.rmSync(verrou, { force: true }); }
    ctx.log(`queue: ${n} task(s) handled`);
    return 0;
  }
  ctx.log('usage: queue add <nissya command...> | queue run | queue status | queue retry <id>');
  return 1;
}

// ---------- meilleur ----------
async function meilleur(opts, ctx) {
  const { cfg, log, noter } = ctx;
  if (!opts.brief || !opts.dans || !opts.critere) { log('best --brief b --in <clean git repo> --check "cmd" [--via a,b,c] [--n 3]'); return 1; }
  const dans = path.resolve(opts.dans), brief = path.resolve(opts.brief);
  const g = P.lire(ctx.JOURNAL);
  if (P.vise(g)) { log(`${P.texte(g)}: no calls (nissya resume)`); return 5; }
  if (git(dans, ['rev-parse', '--git-dir']).status !== 0) { log(`${dans} is not a git repository`); return 1; }
  const st = git(dans, ['status', '--porcelain']);
  if (st.stdout.trim()) { log('working tree not clean: commit or stash the changes before best'); return 1; }
  // Sans --via : l'ordre du profil agir, corrigé par les réussites récentes (comme agir).
  const noms = opts.via ? opts.via.split(',') : ctx.router(cfg.profils.agir || [], 'agir');
  const ok = [], sautes = [];
  for (const n of noms) {
    const s = opts.discret && cfg.workers[n]?.entraine !== false ? 'trains or unknown (--private)' : ctx.etat(n);
    s === 'ok' ? ok.push(n) : sautes.push(`${n} (${s})`);
  }
  if (sautes.length) log('skipped:', sautes.join(', '));
  const choisis = ok.slice(0, Number(opts.n || 3));
  if (!choisis.length) { log('no worker available'); return 4; }

  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-meilleur-'));
  const nissya = path.join(ctx.ICI, 'nissya.mjs'), courses = [];
  let gagnant = null;
  try {
    for (const nom of choisis) {
      const wt = path.join(racine, nom.replace(/[^\w.-]/g, '_'));
      const r = git(dans, ['worktree', 'add', '--detach', wt, 'HEAD']);
      if (r.status !== 0) { log(`${nom}: worktree impossible: ${r.stderr.trim()}`); continue; }
      courses.push({ nom, wt, fini: false, code: null, p: null });
    }
    if (!courses.length) return 4;
    log(`best: ${courses.map(c => c.nom).join(', ')} in parallel`);
    await Promise.all(courses.map(c => new Promise(res => {
      const args = [nissya, 'agir', '--brief', brief, '--dans', c.wt, '--via', c.nom, '--essais', '1', '--critere', opts.critere];
      if (opts.delai) args.push('--delai', opts.delai);
      // NISSYA_DECISION_VERS : la question d'un agent revient dans ce fichier ; la décision porte sur le dépôt, pas sur son worktree éphémère.
      c.decision = path.join(racine, `${path.basename(c.wt)}.decision.json`);
      c.p = spawn(process.execPath, args, { stdio: 'ignore', windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, NISSYA_DECISION_VERS: c.decision } });
      const fin = code => {
        if (c.fini) return; c.fini = true; c.code = code ?? 1; res();
        if (c.code === 0 && !gagnant) { gagnant = c; for (const o of courses) if (o !== c && !o.fini) tuer(o.p.pid); }
      };
      c.p.on('error', () => fin(127)); c.p.on('close', fin);
    })));
    // Une ligne de résumé par course : chaque agir a déjà noté ses propres appels (les limites ne comptent pas « meilleur »).
    if (!gagnant) {
      // Personne n'a passé le critère, mais un agent a posé une question : une seule décision, sur le dépôt.
      const q = courses.find(c => c.code === 3 && fs.existsSync(c.decision));
      let question = null;
      try { if (q) question = JSON.parse(fs.readFileSync(q.decision, 'utf8')); } catch {}
      if (question) {
        const { brief: _, ...entree } = question;
        const gardes = Object.fromEntries(['critere', 'delai', 'via', 'discret', 'n'].filter(k => opts[k] !== undefined).map(k => [k, opts[k]]));
        noter({ cmd: 'meilleur', travailleur: q.nom, resultat: 'decision', code: 3, dans });
        await (await import('./decisions.mjs')).enregistrer(ctx, { ...entree, cmd: 'meilleur', dossier: dans, session: null, opts: { ...gardes, dans } }, brief);
        return 3;
      }
      noter({ cmd: 'meilleur', travailleur: courses.map(c => c.nom).join(','), resultat: 'echec', code: 2, dans });
      log('best: no worker passed the check'); return 2;
    }
    git(gagnant.wt, ['add', '-A']);
    const diff = git(gagnant.wt, ['diff', '--cached', '--binary', 'HEAD']);
    if (diff.status !== 0) { log(`diff impossible: ${diff.stderr.trim()}`); return 1; }
    if (diff.stdout) {
      const a = git(dans, ['apply'], { input: diff.stdout });
      if (a.status !== 0) { log(`git apply failed: ${a.stderr.trim()}`); noter({ cmd: 'meilleur', travailleur: gagnant.nom, resultat: 'echec', dans }); return 1; }
    }
    noter({ cmd: 'meilleur', travailleur: gagnant.nom, resultat: 'ok', code: 0, dans });
    log(`best: ${gagnant.nom} wins, diff applied in ${dans}`);
    return 0;
  } finally {
    for (const c of courses) git(dans, ['worktree', 'remove', '--force', c.wt]);
    git(dans, ['worktree', 'prune']);
    try { fs.rmSync(racine, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} // Windows : fichiers encore tenus
  }
}

export default async (cmd, pos, opts, ctx) => cmd === 'file' ? file(pos, ctx) : meilleur(opts, ctx);
