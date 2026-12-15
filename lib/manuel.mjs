// Relais manuel par le presse-papiers : `manuel "tâche" [--fichier f]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f]`,
// `manuel --reprendre` (lit le presse-papiers sans rien envoyer), `manuel --stdin` (réponse lue sur l'entrée standard).
// Aucun site n'est ouvert ni automatisé : nissya place le prompt dans le presse-papiers, l'humain le colle dans le chat de son choix
// et copie la réponse ; nissya la prend dès que le presse-papiers change. Le prompt se construit comme celui de `texte`.
// Presse-papiers : PowerShell (Windows), pbcopy (macOS), wl-copy, xclip ou xsel (Linux). NISSYA_PRESSE_PAPIERS=<fichier> le remplace
// par un fichier (essais ; « - » : aucun presse-papiers). Sans outil : le prompt est écrit dans le journal et la réponse se rend avec --stdin.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ecrireJson, lireJson } from './stockage.mjs';
// Locale UTF-8 des outils de presse-papiers : celle de l'utilisateur si elle est en UTF-8 ; sinon en_US.UTF-8 sous macOS
// (C.UTF-8 manque sur d'anciennes versions) et C.UTF-8 ailleurs.
const localeUtf8 = (env = process.env, plateforme = process.platform) => {
  const l = env.LC_ALL || env.LC_CTYPE || env.LANG || '';
  return /utf-?8$/i.test(l) ? l : plateforme === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';
};

export const VAR_PRESSE = 'NISSYA_PRESSE_PAPIERS', VAR_SONDE = 'NISSYA_MANUEL_SONDE_MS';
const ATTENTE_S = 600, SONDE_MS = 500;
const SITE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,30}$/;
const car4 = n => Math.ceil(n / 4);
// Texte comparé : fins de ligne LF, lignes vides de tête et espaces de fin retirés (le presse-papiers de Windows rend CRLF).
export const net = t => String(t ?? '').replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
const dormirSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// ---------- presse-papiers ----------
const existe = c => spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { stdio: 'ignore' }).status === 0;
// Scripts PowerShell passés en -EncodedCommand (UTF-16 en base64) : aucun guillemet à protéger. La lecture rend le texte en base64 UTF-8,
// l'écriture lit un fichier UTF-8 : le codage de la console n'intervient jamais.
const ps = script => ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
const PS_LIRE = '$t = Get-Clipboard -Raw; if ($null -ne $t) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$t)) }';
const PS_ECRIRE = 'Set-Clipboard -Value ([IO.File]::ReadAllText($env:NISSYA_PP, (New-Object Text.UTF8Encoding $false)))';

// Les outils du système ; trouver(commande) dit si un programme existe. null : aucun presse-papiers utilisable.
export function outils(plateforme = process.platform, env = process.env, trouver = existe) {
  if (plateforme === 'win32') return { nom: 'PowerShell', lire: { cmd: 'powershell.exe', args: ps(PS_LIRE), base64: true }, ecrire: { cmd: 'powershell.exe', args: ps(PS_ECRIRE), fichier: true } };
  // Ailleurs, lecture et écriture sous une locale UTF-8 (pbcopy et pbpaste suivent LC_ALL et LANG) : sans elle, pbpaste rend les
  // accents dans un autre codage et le prompt copié ne se reconnaît plus.
  const u = (nom, lire, ecrire) => ({ nom, lire: { ...lire, utf8: true }, ecrire: { ...ecrire, utf8: true } });
  if (plateforme === 'darwin') return u('pbcopy', { cmd: 'pbpaste', args: [] }, { cmd: 'pbcopy', args: [] });
  if (env.WAYLAND_DISPLAY && trouver('wl-copy') && trouver('wl-paste')) return u('wl-copy', { cmd: 'wl-paste', args: ['--no-newline'] }, { cmd: 'wl-copy', args: [] });
  if (env.DISPLAY && trouver('xclip')) return u('xclip', { cmd: 'xclip', args: ['-selection', 'clipboard', '-out'] }, { cmd: 'xclip', args: ['-selection', 'clipboard', '-in'] });
  if (env.DISPLAY && trouver('xsel')) return u('xsel', { cmd: 'xsel', args: ['--clipboard', '--output'] }, { cmd: 'xsel', args: ['--clipboard', '--input'] });
  return null;
}

// { nom, lire(), ecrire(texte, fichier) } ou null. lire et ecrire sont synchrones et lèvent une erreur si l'outil échoue.
export function presse({ env = process.env, plateforme, trouver } = {}) {
  const f = env[VAR_PRESSE];
  if (f === '-') return null; // essais : aucun presse-papiers
  if (f) return { nom: "presse-papiers d'essai", lire: () => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, ecrire: t => fs.writeFileSync(f, t) };
  const o = outils(plateforme, env, trouver);
  if (!o) return null;
  const lancer = (c, opt) => {
    const r = spawnSync(c.cmd, c.args, { windowsHide: true, timeout: 30000, maxBuffer: 512e6, ...opt, ...(c.utf8 ? { env: { ...process.env, LC_ALL: localeUtf8(env, plateforme) } } : {}) });
    if (r.error || r.status !== 0) throw new Error(`${c.cmd} : ${String(r.error?.message || r.stderr || `code ${r.status}`).trim().slice(0, 160)}`);
    return r.stdout;
  };
  return {
    nom: o.nom,
    lire() {
      const s = lancer(o.lire, { encoding: 'utf8' });
      return o.lire.base64 ? Buffer.from(s.trim(), 'base64').toString('utf8') : s;
    },
    ecrire(texte, fichier) {
      if (o.ecrire.fichier) {
        const tmp = fichier || path.join(os.tmpdir(), `nissya-pp-${process.pid}.txt`);
        if (!fichier) fs.writeFileSync(tmp, texte);
        try { lancer(o.ecrire, { env: { ...process.env, NISSYA_PP: path.resolve(tmp) } }); } finally { if (!fichier) fs.rmSync(tmp, { force: true }); }
      } else lancer(o.ecrire, { input: texte, stdio: ['pipe', 'ignore', 'ignore'] });
    },
  };
}

// Le presse-papiers a-t-il pris le texte ? (quelques lectures : l'écriture peut mettre un instant)
export function aPris(p, texte) {
  const ref = net(texte);
  for (let i = 0; i < 8; i++) {
    try { if (net(p.lire()) === ref) return true; } catch {}
    dormirSync(250);
  }
  return false;
}

// Attend que le presse-papiers prenne une valeur non vide, différente de ref, et la même à deux lectures de suite (une copie en cours
// n'est pas prise à moitié). Renvoie le texte net, ou null au bout de delaiS secondes. Une erreur de lecture isolée (presse-papiers
// occupé) est ignorée ; 20 de suite sont une vraie erreur.
export async function attendre(lire, { ref, delaiS = ATTENTE_S, sondeMs = SONDE_MS, dormir = ms => new Promise(r => setTimeout(r, ms)), maintenant = Date.now } = {}) {
  const fin = maintenant() + delaiS * 1000, r = net(ref);
  let vu = null, erreurs = 0;
  for (;;) {
    let t = null;
    try { t = net(lire()); erreurs = 0; } catch (e) { if (++erreurs >= 20) throw e; }
    if (t !== null) {
      if (t && t !== r) { if (t === vu) return t; vu = t; } else vu = null;
    }
    if (vu === null && maintenant() >= fin) return null;
    await dormir(Math.max(1, Math.min(sondeMs, vu === null ? fin - maintenant() : sondeMs)));
  }
}

// ---------- garde-fou : aucun secret dans le prompt ----------
const NOM_SECRET = /(?:API_?KEY|TOKEN|SECRET|PASSW(?:OR)?D|JETON|SUJET|CREDENTIAL)/i;
// Valeur de .env utilisable comme secret : 8 caractères au moins, sans espace, ni adresse ni chemin (un réglage, pas une clé).
const secretPlausible = v => v.length >= 8 && !/\s/.test(v) && !/^(?:https?:\/\/|[A-Za-z]:[\\/]|[\/~.])/.test(v);

function lireEnvFichier(f) {
  const r = {};
  let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch { return r; }
  for (const l of t.split(/\r?\n/)) {
    const m = l.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    // Valeur entre guillemets ou nue, suivie ou non d'un commentaire « # … » : la clé est ce qui précède le commentaire.
    const q = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(m[2]), x = q ? q[2] : m[2].replace(/\s+#.*$/, '');
    if (secretPlausible(x)) r[m[1]] = x;
  }
  return r;
}
// Valeurs à ne jamais envoyer, avec le nom qui les porte : .env de nissya et du dossier courant, clés des travailleurs lues dans
// l'environnement, jetons des hôtes éphémères, variables d'environnement dont le nom dit « clé », « jeton », « secret »…
export function valeursSecretes({ cfg = {}, ICI, cwd = process.cwd(), env = process.env } = {}) {
  const m = new Map();
  const ajout = (nom, v) => { if (typeof v === 'string' && secretPlausible(v) && !m.has(v)) m.set(v, nom); };
  for (const f of new Set([ICI && path.join(ICI, '.env'), path.join(cwd, '.env')].filter(Boolean))) for (const [k, v] of Object.entries(lireEnvFichier(f))) ajout(k, v);
  for (const w of Object.values(cfg.workers || {})) {
    if (w.cle) ajout(w.cle, env[w.cle]);
    if (w.jeton) ajout('jeton de ' + (w.hote ? `l'hôte ${w.hote}` : 'un travailleur'), w.jeton);
    for (const v of Object.values(w.env || {})) for (const x of String(v).matchAll(/\{([A-Z][A-Z0-9_]*)\}/g)) ajout(x[1], env[x[1]]);
  }
  for (const [k, v] of Object.entries(env)) if (NOM_SECRET.test(k)) ajout(k, v);
  return m;
}
// Ce que le texte contient de secret : [{ quoi, ligne }], jamais la valeur elle-même. Seules les valeurs connues sont cherchées :
// une détection par forme de jeton donnerait des faux positifs et n'ajouterait rien à celle-ci.
export function secretsDans(texte, valeurs) {
  const r = [], ligne = i => texte.slice(0, i).split('\n').length;
  for (const [v, nom] of valeurs) { const i = texte.indexOf(v); if (i >= 0) r.push({ quoi: `valeur de ${nom}`, ligne: ligne(i) }); }
  return r;
}

// ---------- commande ----------
const attente = JOURNAL => path.join(JOURNAL, 'manuel-attente.json');
const lireStdin = () => { try { return fs.readFileSync(0, 'utf8'); } catch { return ''; } };
const nomSite = (opts, att) => opts.site ?? att?.site ?? 'web';

function usage(cfg, log) {
  console.log(`usage : manuel "tâche" [--fichier f|-]… [--site nom] [--attendre s] [--verifier "cmd"] [--sortie f] [--dans dossier]
        manuel --reprendre [--site nom] [--verifier "cmd"]   lit le presse-papiers sans rien envoyer (l'attente a expiré)
        manuel --stdin [--site nom]                          réponse lue sur l'entrée standard (sans presse-papiers)`);
  const s = Object.entries(cfg.manuel || {});
  if (s.length) {
    console.log('Sites suggérés (indicatif : nissya n\'ouvre rien et n\'envoie rien) :');
    for (const [k, x] of s) console.log(`  ${k.padEnd(10)} ${x.nom || k}  ${x.adresse || ''}${x.gratuit ? `  : ${x.gratuit}` : ''}`);
  }
  log('exemple : node nissya.mjs manuel "Traduis en anglais" --fichier a.md --site gemini');
}

export default async function manuel(cmd, pos, opts, ctx) {
  const { cfg, JOURNAL, ICI, log } = ctx;
  const tache = pos.join(' ').trim(), reprise = !!opts.reprendre || (!!opts.stdin && !tache && !opts.fichier.length);
  if (opts.reprendre && (tache || opts.fichier.length)) throw new Error('--reprendre ne prend ni tâche ni fichier : il lit seulement la réponse');
  if (!reprise && !tache) { usage(cfg, log); return 1; }
  if (opts.site !== undefined && !SITE.test(opts.site)) throw new Error('--site : un nom de lettres, chiffres, point, tiret ou souligné (30 caractères au plus)');
  const delaiS = opts.attendre === undefined ? ATTENTE_S : Number(opts.attendre);
  if (!(delaiS >= 0)) throw new Error('--attendre attend un nombre de secondes (0 : copier sans attendre)');
  if (opts.stdin && opts.fichier.includes('-')) throw new Error('--stdin et --fichier - lisent tous deux l\'entrée standard');
  const fAtt = attente(JOURNAL), att0 = lireJson(fAtt, null);

  // Reprise : la réponse vient du presse-papiers ou de l'entrée standard ; rien n'est envoyé.
  if (reprise) {
    const site = nomSite(opts, att0);
    let brut;
    if (opts.stdin) brut = lireStdin();
    else {
      const p = presse();
      if (!p) { log('aucun presse-papiers utilisable : donne la réponse sur l\'entrée standard (manuel --stdin)'); return 1; }
      try { brut = p.lire(); } catch (e) { log(`lecture du presse-papiers : ${e.message}`); return 1; }
    }
    const rep = net(brut);
    if (!rep) { log(opts.stdin ? 'entrée standard vide : aucune réponse' : 'presse-papiers vide : copie la réponse du site, puis relance manuel --reprendre'); return 1; }
    if (att0?.prompt && net(ctx.lire(att0.prompt)) === rep) { log('le presse-papiers contient encore le prompt : copie la réponse du site, puis relance manuel --reprendre'); return 1; }
    log(`manuel : ${att0 ? 'réponse reprise' : 'réponse prise (aucune attente en cours : jetons d\'entrée inconnus)'} (${rep.length} caractères)`);
    return conclure(ctx, opts, att0, site, rep, att0 ? Date.parse(att0.quand) : Date.now());
  }

  // Envoi : prompt construit comme celui de texte, refusé s'il contient un secret.
  const site = nomSite(opts, null), travailleur = `manuel:${site}`;
  const contenu = ctx.demandeTexte(opts, tache);
  const trouves = secretsDans(contenu, valeursSecretes({ cfg, ICI }));
  if (trouves.length) {
    log(`refusé : le prompt contient un secret (${trouves.slice(0, 5).map(s => `${s.quoi}, ligne ${s.ligne}`).join(' ; ')}${trouves.length > 5 ? ` ; … ${trouves.length - 5} de plus` : ''}). Rien n'est copié ; retire-le (un chat web garde ce qu'on y colle).`);
    return 1;
  }
  const gp = ctx.pauseDe([travailleur]);
  if (gp) { log(ctx.MSG_PAUSE(gp)); return 5; }
  const base = ctx.fichierJournal('manuel'), fPrompt = base + '.demande.txt', t0 = Date.now();
  fs.writeFileSync(fPrompt, contenu);
  const entree = car4(contenu.length), info = cfg.manuel?.[site.toLowerCase()];
  const att = { quand: new Date(t0).toISOString(), site, prompt: fPrompt, caracteres: contenu.length, entree,
    ...(opts.verifier ? { verifier: opts.verifier } : {}), ...(opts.dans ? { dans: path.resolve(opts.dans) } : {}), ...(opts.sortie ? { sortie: path.resolve(opts.sortie) } : {}) };
  ecrireJson(fAtt, att);
  const quoi = `${contenu.length} caractères, ~${entree} jetons`, ou = info ? ` (${info.nom || site} ${info.adresse || ''}${info.gratuit ? ` : ${info.gratuit}` : ''})` : '';

  if (opts.stdin) {
    log(`manuel : prompt écrit dans ${fPrompt} (${quoi})${ou}`);
    log('1. Colle-le dans un nouveau chat (aucun secret : le site garde ce qu\'on lui envoie).');
    log('2. Colle ici la réponse entière, puis Ctrl-D (Ctrl-Z puis Entrée sous Windows).');
    const rep = net(lireStdin());
    if (!rep) { log('entrée standard vide : aucune réponse ; reprise possible par manuel --stdin'); return 1; }
    return conclure(ctx, opts, att, site, rep, t0);
  }
  let p = null;
  try { p = presse(); } catch (e) { log(`presse-papiers : ${e.message}`); }
  const sansPresse = why => { log(`${why} : prompt écrit dans ${fPrompt} (${quoi}). Colle-le dans le chat, puis rends la réponse par manuel --stdin (< fichier).`); return 1; };
  if (!p) return sansPresse('aucun presse-papiers utilisable (PowerShell, pbcopy, wl-copy, xclip ou xsel)');
  try { p.ecrire(contenu, fPrompt); } catch (e) { return sansPresse(`écriture dans le presse-papiers impossible (${e.message})`); }
  if (!aPris(p, contenu)) return sansPresse("le presse-papiers n'a pas pris le prompt");
  log(`manuel : prompt copié (${quoi})${ou}`);
  log('1. Colle-le dans un nouveau chat du site de ton choix (aucun secret : le site garde ce qu\'on lui envoie).');
  log(delaiS === 0 ? '2. Copie la réponse entière, puis lance : node nissya.mjs manuel --reprendre' : `2. Copie la réponse entière : nissya la prend dès que le presse-papiers change (${delaiS >= 120 ? Math.round(delaiS / 60) + ' min' : delaiS + ' s'} au plus ; ensuite : manuel --reprendre).`);
  if (delaiS === 0) return 0;
  const rep = await attendre(() => p.lire(), { ref: contenu, delaiS, sondeMs: Number(process.env[VAR_SONDE]) || SONDE_MS });
  if (rep === null) {
    log(`délai de ${delaiS} s dépassé : copie la réponse, puis lance : node nissya.mjs manuel --reprendre`);
    ctx.noter({ cmd: 'manuel', travailleur, resultat: 'echec', erreur: `délai de ${delaiS} s dépassé`, duree: Math.round((Date.now() - t0) / 1000), entraine: null });
    return 1;
  }
  return conclure(ctx, opts, att, site, rep, t0);
}

// Réponse en main : journal, affichage, critère --verifier (commande qui reçoit le chemin de la réponse dans NISSYA_REPONSE).
async function conclure(ctx, opts, att, site, rep, t0) {
  const { JOURNAL, log } = ctx, travailleur = `manuel:${site}`, base = ctx.fichierJournal('manuel'), fRep = base + '.txt';
  fs.writeFileSync(fRep, rep + '\n');
  const o = { ...opts, sortie: opts.sortie ?? att?.sortie };
  const affiches = ctx.montrer(o, travailleur, rep, base, false);
  const verifier = opts.verifier ?? att?.verifier;
  let ok = true;
  if (verifier) {
    const dans = path.resolve(opts.dans || att?.dans || '.');
    const c = await ctx.executer(verifier, dans, Number(opts['delai-critere'] || 600), base + '.verifier.txt', { NISSYA_REPONSE: path.resolve(fRep) });
    ok = c === 0;
    log(`critère : ${ok ? 'OK' : `échec (code ${c})`}`);
    if (!ok) console.log(ctx.queue(ctx.lire(base + '.verifier.txt'), 15));
  }
  const jetons = { entree: att?.entree ?? 0, sortie: car4(rep.length) };
  ctx.noter({ cmd: 'manuel', travailleur, resultat: ok ? 'ok' : 'echec', ...(ok ? {} : { erreur: 'critère échoué' }), duree: Math.round((Date.now() - t0) / 1000), journal: fRep, jetons, entraine: null,
    economise: Math.max(0, jetons.entree + jetons.sortie - car4(affiches)) });
  fs.rmSync(attente(JOURNAL), { force: true });
  return ok ? 0 : 2;
}
