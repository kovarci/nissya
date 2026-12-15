// crochet : crochet PreToolUse de l'agent qui réécrit les commandes Bash bruyantes (tests, builds, linters,
// installations) en `nissya lancer -- <commande>` : le chef lit le code de sortie, les lignes d'erreur et la fin,
// sans appel de modèle. Idée de RTK (rtk-ai/rtk, Apache-2.0), recodée sans dépendance.
// Le fichier de réglages de l'agent est indiqué par l'utilisateur (--reglages, ou REGLAGES_AGENT), jamais deviné.
// Export par défaut : async (cmd, pos, opts, ctx) => code. Sous-commandes : installer, retirer, etat ["commande"], reecrire.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------- analyse d'une commande ----------
// Un mot : des caractères que bash, sh et cmd.exe lisent pareil, ou des chaînes entre guillemets doubles d'ASCII imprimable sans $ ` \ ! % ^.
// Tout le reste (tube, redirection, &, ;, $, `, \, ', *, ~, #, saut de ligne, tabulation, tout caractère non ASCII : guillemets
// typographiques que PowerShell lit comme des guillemets, caractères pleine chasse que Windows convertit en " ou \) laisse la commande intacte.
const MOT = /(?:[A-Za-z0-9_@+=:,.\/-]|"[ #&-[\]_a-~]*")+/.source;
const RE_MOTS = new RegExp(`^${MOT}(?: +${MOT})*$`), RE_MOT = new RegExp(MOT, 'g'), RE_CD = new RegExp(`^(cd +${MOT}) +&& +(.+)$`);
// Jamais réécrits, même si la configuration les cite : écriture, suppression, réseau, élévation, interpréteurs, éditeurs.
const JAMAIS = new Set(('git gh rm rmdir del erase rd mv move ren rename cp copy xcopy robocopy mkdir md touch tee truncate sed awk chmod chown chgrp ln dd mkfs format diskpart '
  + 'sudo su doas runas ssh scp sftp rsync curl wget kill killall pkill taskkill shutdown reboot reg setx sc schtasks powershell pwsh cmd bash sh zsh eval exec source xargs find '
  + 'vim vi nano emacs less more man top htop ftp telnet nc ncat '
  // lanceurs qui exécutent leurs arguments, et commandes internes de cmd.exe (qui exécute la commande réécrite sous Windows) qui écrivent
  + 'env nohup nice time timeout start call wsl wt mklink assoc ftype attrib icacls cacls takeown net netsh wmic bcdedit date').split(' '));
// Programme sans extension Windows (git.exe, rm.cmd) : la liste noire ne se contourne pas par le nom du fichier.
const prog0 = w => w.toLowerCase().replace(/\.(?:exe|cmd|bat|com|ps1)$/, '');
// Mot tel que le shell le lit (guillemets retirés : pu"blish" est publish) : liste noire, options exclues et règles de l'agent le voient ainsi.
const nu = w => w.replace(/"/g, '');
// Seule exception à git : la lecture. Premier mot après git = status, diff ou log (pas d'option globale -c ou -C avant, qui pourrait changer la configuration),
// sans option qui écrit un fichier ou lance un programme. git accepte les options longues abrégées (--out pour --output) : tout début
// possible de --output, --open-files-in-pager, --ext-diff et --exec est refusé.
const GIT_LECTURE = new Set(['status', 'diff', 'log']);
const gitLecture = mots => prog0(mots[0]) === 'git' && GIT_LECTURE.has(mots[1] || '') && !mots.slice(2).some(w => /^--(?:o(?:$|[=up])|e(?:x?(?:$|=)|xt|xe))/i.test(w));
// Options qui écrivent un fichier, par programme (tree -o fichier).
const ECRIT = { tree: /^-[^-]*o/ };
const MOTS_JAMAIS = new Set(['publish', 'unpublish', 'deploy', 'login', 'logout', 'push', 'adduser', 'token']);
// Options interactives ou de surveillance : la commande ne finirait pas, ou attendrait quelqu'un. `exclure` (configuration) en ajoute.
const INTERACTIF = ['--watch', '--watchall', '--watch-all', '-w', '--interactive', '--inspect', '--inspect-brk', '--debug', '--pdb', '--serve', '--open', '--ui', '--repl'];
const q1 = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
// Chemin entre guillemets doubles (bash, sh, cmd.exe, PowerShell) ; entre guillemets simples s'il contient un caractère que bash interprète.
const citer = p => /^[A-Za-z0-9_@+=:,.\/ -]+$/.test(p) ? `"${p}"` : q1(p);
const base = w => w.replace(/^"|"$/g, '').split(/[\\/]/).pop().toLowerCase();
const estNissya = mots => mots.some(w => /^nissya(\.mjs)?$/.test(base(w)));
// Une règle Bash(spec) de deny ou d'ask vise-t-elle cette commande ? « spec:* » et « spec * » : spec suivi de n'importe quoi
// (sans frontière de mot, par prudence) ; sinon la commande entière ; * est un joker n'importe où.
function vise(spec, cmd) {
  let s = spec.trim();
  if (s === '' || s === '*') return true;
  const args = /[: ]\*$/.test(s);
  if (args) s = s.replace(/[: ]\*$/, '');
  const motif = s.replace(/[.+?^${}()|[\]\\]/g, c => '\\' + c).replace(/\*/g, '.*');
  return new RegExp('^' + motif + (args ? '' : '$')).test(cmd);
}

// Renvoie { commande } (la commande réécrite) ou { raison } (pourquoi elle reste telle quelle).
// sec : section `crochet` de la configuration ; opt : { ICI, timeoutMs, refus } (refus : liste de règles, ou fonction qui la rend).
export function analyser(commande, sec = {}, opt = {}) {
  const non = raison => ({ raison });
  if (sec.actif === false) return non('hook disabled (crochet.actif)');
  let c = String(commande ?? '').trim(), prefixe = '';
  if (!c) return non('empty command');
  if (c.length > 2000) return non('command too long');
  const cd = RE_CD.exec(c);
  if (cd) { prefixe = cd[1]; c = cd[2].trim(); } // « cd dossier && commande » : le cd reste dans le shell de l'outil Bash
  c = c.replace(/ +2>&1$/, ''); // lancer réunit déjà stdout et stderr
  if (!RE_MOTS.test(c)) return non('not a simple command (pipe, redirection, chain, variable, single quote, backslash)');
  const mots = c.match(RE_MOT), prog = mots[0], lus = mots.map(nu);
  c = mots.join(' '); // forme canonique : un espace entre les mots
  if (prog.includes('=')) return non('variable assignment first: command left as is (NISSYA_BRUT=1 before a command asks for this)');
  if (!/^[A-Za-z][A-Za-z0-9_.+-]*$/.test(prog)) return non('the first word must be a bare program name (not a path)');
  if (estNissya(mots)) return non('already wrapped by nissya');
  if ((JAMAIS.has(prog0(prog)) && !gitLecture(lus)) || lus.slice(1).some(w => MOTS_JAMAIS.has(w.toLowerCase())) || lus.slice(1).some(w => ECRIT[prog0(prog)]?.test(w))) return non('never rewritten (git except status, diff and log; deletion, writing, network, publishing...)');
  const exclus = new Set([...INTERACTIF, ...(sec.exclure || []).map(x => String(x).toLowerCase())]);
  const f = lus.slice(1).find(w => exclus.has(w.split('=')[0].toLowerCase()) || /watch/i.test(w)); // watch : option, script (test:watch) ou sous-commande
  if (f) return non(`${f}: interactive or watch mode`);
  const refus = typeof opt.refus === 'function' ? opt.refus() : opt.refus || [];
  const regle = refus.find(r => vise(r, c) || vise(r, lus.join(' ')) || vise(r, String(commande).trim()));
  if (regle) return non(`matched by the agent's Bash(${regle}) rule (deny or ask): left as is`);
  const entrees = (sec.commandes || []).map(e => String(e).trim().split(/ +/).filter(Boolean)).filter(m => m.length);
  // Une entrée est un début de commande, mot par mot ; un mot qui finit par * est un début de mot (test* : test, test:unit).
  if (!entrees.some(m => m.length <= mots.length && m.every((x, i) => x.endsWith('*') ? mots[i].startsWith(x.slice(0, -1)) : mots[i] === x))) return non('not in the allowlist (crochet.commandes)');
  // Délai de lancer un peu inférieur à celui de l'outil Bash : la commande est arrêtée proprement, sa fin reste visible.
  const delai = opt.timeoutMs > 0 ? Math.max(5, Math.floor(opt.timeoutMs / 1000) - 5) : 0;
  const nissya = path.join(opt.ICI || '.', 'nissya.mjs').replace(/\\/g, '/');
  return { commande: `${prefixe ? prefixe + ' && ' : ''}node ${citer(nissya)} run --crochet${delai ? ` --timeout ${delai}` : ''} -- ${q1(c)}` };
}

// ---------- règles de permission de l'agent ----------
// L'agent évalue les permissions sur la commande réécrite, pas sur l'originale (vérifié avec la version 2.1.345) : une règle deny ou ask
// qui visait `cargo install` ne verrait plus que `node …/nissya.mjs lancer`. Une commande visée par une telle règle n'est donc jamais réécrite.
const developper = p => path.resolve(String(p).trim().replace(/^~(?=$|[\\/])/, os.homedir()));
// Fichier de réglages de l'agent : --reglages, sinon REGLAGES_AGENT (.env compris), ~ développé. Aucune valeur par défaut.
export function fichierReglages(opts) {
  const v = String(opts?.reglages || process.env.REGLAGES_AGENT || '').trim();
  return v ? developper(v) : null;
}
// Règles Bash de deny et d'ask d'un fichier de réglages. Absent : aucune règle (sauf s'il est requis). Illisible ou mal formé : erreur,
// pour que l'appelant ne réécrive rien plutôt que d'ignorer une règle qu'il n'a pas pu lire.
function reglesDe(f, requis = false) {
  let brut;
  try { brut = fs.readFileSync(f, 'utf8'); } catch (e) {
    if (!requis && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return [];
    throw new Error(`${f}: ${e.code === 'ENOENT' ? 'not found' : e.message}`);
  }
  if (!brut.trim()) return [];
  let o; try { o = JSON.parse(brut.replace(/^﻿/, '')); } catch (e) { throw new Error(`${f}: invalid JSON (${e.message})`); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`${f}: a JSON object is expected`);
  const p = o.permissions;
  if (p === undefined) return [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error(`${f}: "permissions" must be an object`);
  const r = [];
  for (const k of ['deny', 'ask']) {
    if (p[k] === undefined) continue;
    if (!Array.isArray(p[k]) || p[k].some(s => typeof s !== 'string')) throw new Error(`${f}: "permissions.${k}" must be a list of strings`);
    for (const s of p[k]) {
      const m = /^Bash(?:\(([\s\S]*)\))?$/.exec(s.trim());
      if (m) r.push(m[1] ?? '*'); // « Bash » seul vise toutes les commandes
    }
  }
  return r;
}
// Règles deny et ask de Bash qui valent pour une commande lancée dans cwd :
// le fichier indiqué (obligatoire) ; dans le dossier courant et chacun de ses parents (le projet peut être plus haut), <dossier>/<nom du dossier du fichier indiqué>/
// settings.json et settings.local.json ; les fichiers de REGLAGES_AGENT_AUTRES (liste, séparateur du système : réglages gérés par exemple).
// Lève une erreur si le fichier indiqué manque ou si un fichier de règles est illisible : l'appelant ne réécrit alors rien.
export function reglesRefusees(cwd, reglages) {
  if (!reglages) throw new Error("agent settings file unknown (--settings or REGLAGES_AGENT)");
  const f0 = path.resolve(reglages), nom = path.basename(path.dirname(f0)), vus = new Set([f0]), r = [...reglesDe(f0, true)];
  const lire = f => { if (!vus.has(f)) { vus.add(f); r.push(...reglesDe(f)); } };
  if (nom) for (let d = path.resolve(cwd || '.'); ; d = path.dirname(d)) {
    for (const n of ['settings.json', 'settings.local.json']) lire(path.join(d, nom, n));
    if (path.dirname(d) === d) break;
  }
  for (const f of String(process.env.REGLAGES_AGENT_AUTRES || '').split(path.delimiter).filter(s => s.trim())) lire(developper(f));
  return r;
}

// ---------- crochet : JSON de l'agent en entrée, JSON de réponse (ou rien) en sortie ----------
// Aucune décision de permission n'est donnée : la commande réécrite suit le circuit normal des permissions.
// ctx.reglages : fichier de réglages de l'agent. Fichier inconnu ou règles illisibles : rien n'est réécrit.
export function reecrire(entree, ctx = {}) {
  if (process.env.NISSYA_CROCHET === '0') return null; // coupe-circuit pour une session
  let j; try { j = JSON.parse(entree); } catch { return null; }
  const ti = j?.tool_input;
  if (j?.tool_name !== 'Bash' || typeof ti?.command !== 'string' || ti.run_in_background) return null;
  if (j.hook_event_name && j.hook_event_name !== 'PreToolUse') return null;
  const ms = Number(ti.timeout) || Number(process.env.BASH_DEFAULT_TIMEOUT_MS) || 120000;
  let r;
  try { r = analyser(ti.command, ctx.cfg?.crochet || {}, { ICI: ctx.ICI, timeoutMs: ms, refus: () => reglesRefusees(typeof j.cwd === 'string' && j.cwd ? j.cwd : process.cwd(), ctx.reglages) }); } catch { return null; }
  return r.commande ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...ti, command: r.commande } } }) : null;
}
async function lireEntree() {
  if (process.stdin.isTTY) return '';
  const m = []; for await (const x of process.stdin) m.push(x);
  return Buffer.concat(m).toString('utf8');
}

// ---------- réglages de l'agent ----------
const SIGNATURE = /nissya\.mjs["']?\s+(?:crochet\s+reecrire|hook\s+rewrite)\b/;
const commandeCrochet = (ICI, f) => `node ${citer(path.join(ICI, 'nissya.mjs').replace(/\\/g, '/'))} hook rewrite --settings ${citer(f.replace(/\\/g, '/'))}`;
const estNotre = h => h && typeof h.command === 'string' && SIGNATURE.test(h.command);
function lireReglages(f) {
  let brut = null;
  try { brut = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (brut === null || !brut.trim()) return { obj: {}, brut };
  let obj; try { obj = JSON.parse(brut.replace(/^﻿/, '')); } catch (e) { throw new Error(`${f} is not valid JSON (${e.message}): nothing written`); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error(`${f}: a JSON object is expected, nothing written`);
  return { obj, brut };
}
// Copie de sauvegarde à côté, puis écriture par fichier temporaire et renommage : jamais de réglages tronqués.
function ecrireReglages(f, obj, brut) {
  const retrait = brut && /^\t/m.test(brut) ? '\t' : /^( +)"/m.exec(brut || '')?.[1].length || 2;
  let t = JSON.stringify(obj, null, retrait) + '\n';
  if (brut && brut.includes('\r\n')) t = t.replace(/\n/g, '\r\n');
  let sauvegarde = null;
  if (brut !== null) {
    const d = new Date(), base = `${f}.bak-${d.toLocaleDateString('sv-SE')}-${d.toLocaleTimeString('sv-SE').replace(/:/g, '')}`;
    sauvegarde = base; for (let k = 2; fs.existsSync(sauvegarde); k++) sauvegarde = `${base}-${k}`;
    fs.copyFileSync(f, sauvegarde);
  }
  const tmp = `${f}.nissya-${process.pid}.tmp`;
  fs.writeFileSync(tmp, t); fs.renameSync(tmp, f);
  return sauvegarde;
}
const entreesPre = obj => Array.isArray(obj.hooks?.PreToolUse) ? obj.hooks.PreToolUse : [];
const sansFichier = ctx => { ctx.log("agent settings file required: --settings <file> or REGLAGES_AGENT in .env (README.md, Hook)"); return 1; };

function installer(ctx, f) {
  if (!f) return sansFichier(ctx);
  const dossier = path.dirname(f);
  if (!fs.existsSync(dossier) || !fs.statSync(dossier).isDirectory()) throw new Error(`${dossier} does not exist (typo in the settings file path?): nothing written`);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) throw new Error(`${f} is a folder: give the settings file, not its folder`);
  const { obj, brut } = lireReglages(f), cmd = commandeCrochet(ctx.ICI, f);
  if (obj.hooks != null && (typeof obj.hooks !== 'object' || Array.isArray(obj.hooks))) throw new Error(`${f}: "hooks" must be an object, nothing written`);
  if (obj.hooks?.PreToolUse != null && !Array.isArray(obj.hooks.PreToolUse)) throw new Error(`${f}: "hooks.PreToolUse" must be a list, nothing written`);
  const notres = entreesPre(obj).flatMap(e => Array.isArray(e?.hooks) ? e.hooks.filter(estNotre) : []);
  let change = false;
  if (!notres.length) {
    ((obj.hooks ||= {}).PreToolUse ||= []).push({ matcher: 'Bash', hooks: [{ type: 'command', command: cmd, timeout: 10 }] });
    change = true;
  } else for (const h of notres) if (h.command !== cmd) { h.command = cmd; change = true; } // nissya déplacé : le chemin suit
  if (!change) { ctx.log(`hook: already installed in ${f}`); return 0; }
  const sauvegarde = ecrireReglages(f, obj, brut);
  ctx.log(`hook installed in ${f}${sauvegarde ? ` (backup: ${sauvegarde})` : ''}`);
  const autres = entreesPre(obj).filter(e => /Bash/.test(e?.matcher || '') && !(e.hooks || []).some(estNotre)).length;
  if (autres) ctx.log(`${autres} other PreToolUse hook(s) on Bash: if they also rewrite the command, only one wins`);
  ctx.log("agent sessions already open keep their hooks: restart them");
  return 0;
}
function retirer(ctx, f) {
  if (!f) return sansFichier(ctx);
  const { obj, brut } = lireReglages(f);
  let change = false;
  const reste = entreesPre(obj).flatMap(e => {
    if (!Array.isArray(e?.hooks) || !e.hooks.some(estNotre)) return [e];
    change = true;
    const h = e.hooks.filter(x => !estNotre(x));
    return h.length ? [{ ...e, hooks: h }] : [];
  });
  if (!change) { ctx.log(`hook: not in ${f}, nothing to remove`); return 0; }
  if (reste.length) obj.hooks.PreToolUse = reste; else { delete obj.hooks.PreToolUse; if (!Object.keys(obj.hooks).length) delete obj.hooks; }
  const sauvegarde = ecrireReglages(f, obj, brut);
  ctx.log(`hook removed from ${f}${sauvegarde ? ` (backup: ${sauvegarde})` : ''}`);
  return 0;
}

// ---------- état ----------
function etat(ctx, commande, f) {
  if (commande) { // à blanc : que ferait le crochet de cette commande ?
    let r;
    try { r = analyser(commande, ctx.cfg?.crochet || {}, { ICI: ctx.ICI, refus: () => reglesRefusees(process.cwd(), f) }); }
    catch (e) { r = { raison: `permission rules unknown (${e.message}): nothing is rewritten` }; }
    ctx.log(r.commande ? `"${commande}" would be rewritten: ${r.commande}` : `"${commande}" would be left as is: ${r.raison}`);
    return 0;
  }
  if (!f) ctx.log("hook: agent settings file unknown (--settings <file> or REGLAGES_AGENT): installation cannot be checked, nothing will be rewritten");
  else {
    const { obj } = lireReglages(f), notres = entreesPre(obj).flatMap(e => Array.isArray(e?.hooks) ? e.hooks.filter(estNotre) : []);
    const attendu = commandeCrochet(ctx.ICI, f);
    if (!notres.length) ctx.log(`hook: not in ${f} (node nissya.mjs hook install --settings ${f})`);
    else if (notres.some(h => h.command === attendu)) ctx.log(`hook: installed in ${f}`);
    else ctx.log(`hook: installed in ${f} for another path (${notres[0].command}); install updates it`);
    if (fs.existsSync(f)) {
      try { ctx.log(`permission rules: ${reglesRefusees(process.cwd(), f).length} deny or ask rule(s) on Bash read (given file, current folder and parents, REGLAGES_AGENT_AUTRES)`); }
      catch (e) { ctx.log(`permission rules: ${e.message}: nothing will be rewritten`); }
    }
  }
  const sec = ctx.cfg?.crochet || {}, n = (sec.commandes || []).length;
  ctx.log(sec.actif === false ? 'allowlist: disabled (crochet.actif)' : n ? `allowlist: ${n} entr${n === 1 ? 'y' : 'ies'}, crochet.commandes of the configuration` : 'allowlist: empty, no command will be rewritten (crochet.commandes)');
  const l = ctx.lire(path.join(ctx.JOURNAL, 'journal.jsonl')).split('\n').filter(Boolean).flatMap(x => { try { return [JSON.parse(x)]; } catch { return []; } }).filter(e => e.cmd === 'crochet');
  const auj = ctx.jour(new Date()), j = l.filter(e => e.quand && ctx.jour(new Date(e.quand)) === auj), s = a => a.reduce((t, e) => t + (e.economise > 0 ? e.economise : 0), 0);
  ctx.log(l.length ? `savings: ${l.length} command(s), ~${s(l)} tokens saved for the lead (today: ${j.length}, ~${s(j)})` : 'savings: no command rewritten yet');
  return 0;
}

export default async function crochet(cmd, pos, opts, ctx) {
  const [sous, ...reste] = pos, f = fichierReglages(opts);
  if (sous === 'reecrire' || sous === 'rewrite') { // jamais d'erreur ni de texte en trop : stdout ne porte que la réponse JSON
    try { const s = reecrire(await lireEntree(), { ...ctx, reglages: f }); if (s) process.stdout.write(s); } catch {}
    return 0;
  }
  if (sous === 'installer' || sous === 'install') return installer(ctx, f);
  if (sous === 'retirer' || sous === 'remove') return retirer(ctx, f);
  if (sous === 'etat' || sous === 'status') return etat(ctx, reste.join(' '), f);
  ctx.log("usage: hook install | remove | status [\"command\"] --settings <agent settings file> (or REGLAGES_AGENT) | rewrite (hook JSON on standard input)");
  return 1;
}
