// filtres : filtres déterministes de la sortie de `lancer`, choisis d'après la commande (sans modèle, sans dépendance).
// Idée de RTK (rtk-ai/rtk, Apache-2.0) : un filtre par famille de commande, recodé ici.
// Règles : aucune ligne ne disparaît sans être comptée (l'appelant écrit « n lignes omises, voir <fichier> », la sortie complète reste
// au journal) ; une erreur n'est jamais retirée sans que son groupe soit compté ; un format inconnu rend null (l'appelant garde son
// comportement par défaut) ; le code de sortie n'est pas du ressort d'ici.
import { compacter, LEGENDE } from './json.mjs';
export const FAMILLES = ['testeur', 'build', 'installation', 'git-status', 'git-diff', 'git-log', 'listing', 'json'];
export const PETIT = 1500; // caractères : une sortie qui tient en `max` lignes et en PETIT caractères est affichée telle quelle

// ---------- famille d'une commande ----------
// Programme et sous-commande, sans chemin, sans npx / python -m / uv run, sans affectation de variable ; seul le dernier maillon d'un « && ».
export function mots(ligne) {
  const m = String(ligne ?? '').trim().split(/\s*(?:&&|;)\s*/).filter(Boolean).at(-1) || '';
  const w = (m.split(/\s*\|\s*/)[0].replace(/\s+2>&1$/, '').match(/"[^"]*"|'[^']*'|\S+/g) || []).map(x => x.replace(/^["']|["']$/g, ''));
  while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w.shift();
  const prog = x => String(x ?? '').split(/[\\/]/).pop().toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, '');
  if (w.length) w[0] = prog(w[0]);
  for (;;) {
    if (['npx', 'pnpx', 'bunx'].includes(w[0])) { w.shift(); w[0] = prog(w[0]); }
    else if (/^(python3?|py)$/.test(w[0]) && w[1] === '-m') w.splice(0, 2);
    else if (['uv', 'poetry'].includes(w[0]) && w[1] === 'run') { w.splice(0, 2); w[0] = prog(w[0]); }
    else break;
  }
  return w;
}
const TESTEURS = /^(?:(?:npm|pnpm|yarn|bun|deno)(?: run)? (?:test|t)(?::\S*)?(?: |$)|jest|vitest|mocha|ava|playwright test|pytest|py\.test|unittest|tox|nox|ctest|phpunit|rspec|go test|cargo (?:test|nextest|bench)|dotnet test|mvn (?:\S+ )*(?:test|verify)|gradlew? (?:\S+ )*(?:test|check)|node --test|node (?:\S*[\\/])?(?:tests?[\\/]\S*|[^\s\\/]*(?:test|essai|spec)[^\s\\/]*\.[cm]?[jt]s)|lake test|dune test|make (?:test|check))\b/;
const INSTALLATIONS = /^(?:(?:npm|pnpm|yarn|bun)(?: run)? (?:install|i|ci|add|update|upgrade|audit|remove|uninstall|dedupe)|pip3? (?:install|uninstall)|uv (?:sync|add|lock|pip install)|poetry (?:install|add|update)|cargo (?:install|fetch|update|add)|go (?:install|get|mod)|dotnet (?:restore|add|tool install)|mvn (?:\S+ )*install|bundle install|composer install|brew install|apt(?:-get)? install|winget install|choco install)\b/;
const BUILDS = /^(?:(?:npm|pnpm|yarn|bun)(?: run)? (?:build|lint|check|typecheck|compile|format)|tsc|eslint|prettier|ruff|mypy|flake8|pylint|black|golangci-lint|rustc|gcc|g\+\+|clang|javac|cargo (?:build|check|clippy|fmt|doc|fix|run)|go (?:build|vet)|dotnet (?:build|pack|format|publish)|mvn (?:\S+ )*(?:compile|package|clean)|gradlew? (?:\S+ )*(?:build|assemble|clean)|make|cmake|ninja|docker (?:compose )?build|lake build|dune build)\b/;
export function famille(ligne) {
  const w = mots(ligne), c = w.join(' ');
  if (!w.length) return null;
  const g = /^git(?: -C \S+)? (\S+)/.exec(c)?.[1];
  if (w[0] === 'git') return g === 'status' ? 'git-status' : g === 'diff' ? 'git-diff' : g === 'log' ? 'git-log' : g === 'ls-files' ? 'listing' : null;
  if (TESTEURS.test(c)) return 'testeur';
  if (INSTALLATIONS.test(c)) return 'installation';
  if (BUILDS.test(c)) return 'build';
  if (/^(?:ls|dir|tree|find|fd|gci|get-childitem)(?: |$)/.test(c)) return 'listing';
  return null;
}

// ---------- outils communs ----------
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const RE_IMPORTANT = /error|erreur|fail|échec|panic|exception|traceback|assert|✗|✖|not ok/i;
// Message d'erreur ou d'avertissement d'un outil (git, ls, find, tree, dir) au milieu d'une sortie qu'un filtre réduit : toujours gardé.
const DIAG = /^(?:(?:error|fatal|warning|erreur|avertissement|hint):|[\w.-]+: (?:.*: )?(?:Permission denied|No such file|cannot |can't |not found|Accès refusé|Aucun fichier)|(?:Access is denied|File Not Found|The system cannot|Le chemin d'accès spécifié|Fichier introuvable)|.*\[error opening dir\])/i;
// Ces messages, regroupés quand seul un nom entre guillemets change (« in the working copy of '…' » de git), avec leur compte ; 20 groupes au plus.
function messages(l) {
  const g = new Map();
  for (const x of l) { const k = x.replace(/'[^']*'|"[^"]*"/g, "'…'"), e = g.get(k); if (e) e.n++; else g.set(k, { t: x, n: 1 }); }
  const r = [...g.values()].map(e => e.n > 1 ? `${e.t} (x${e.n}, même message pour d'autres noms)` : e.t);
  return r.length > 20 ? [...r.slice(0, 20), `… ${r.length - 20} autre(s) message(s)`] : r;
}
const coupe = (l, n = 240) => l.length > n ? `${l.slice(0, n)}… (+${l.length - n} car.)` : l;
// Lignes sans codes ANSI ni retours chariot (barres de progression : dernier état), sans blancs de fin ni lignes vides finales.
export function lignesDe(texte) {
  const l = String(texte).replace(ANSI, '').split(/\r?\n/).map(x => (x.includes('\r') ? x.split('\r').filter(Boolean).pop() ?? '' : x).replace(/\s+$/, ''));
  while (l.length && l.at(-1) === '') l.pop();
  return l;
}
// Lignes identiques consécutives fusionnées « (x n) », lignes vides consécutives réduites à une.
function fusionner(l) {
  const r = [];
  for (const x of l) {
    const p = r.at(-1);
    if (x === '' && p?.t === '') continue;
    if (x !== '' && p && p.t === x) p.n++; else r.push({ t: x, n: 1 });
  }
  return r.map(e => e.n > 1 ? `${e.t} (x${e.n})` : e.t);
}
// Plafond : trop de lignes → début, fin, et toutes les lignes importantes du milieu (jusqu'à 30), le reste compté.
function plafonner(l, max = 90, tete = 30, fin = 30) {
  if (l.length <= max) return l;
  const milieu = l.slice(tete, l.length - fin), imp = milieu.map(x => RE_IMPORTANT.test(x)), nImp = imp.filter(Boolean).length;
  const r = l.slice(0, tete);
  let omis = 0, pris = 0;
  const vider = () => { if (omis) { r.push(`… ${omis} ligne(s) omise(s)`); omis = 0; } };
  milieu.forEach((x, i) => { if (imp[i] && pris < 30) { vider(); r.push(x); pris++; } else omis++; });
  vider();
  if (nImp > 30) r.push(`… ${nImp - 30} autre(s) ligne(s) d'erreur`);
  return [...r, ...l.slice(-fin)];
}

// ---------- bruit : progression et réussites, comptés puis retirés ----------
const BRUIT_BUILD = [/^\s*(?:Compiling|Checking|Fresh|Downloading|Downloaded|Updating|Locking|Documenting|Linking|Blocking|Packaging|Verifying|Fetching)\b/, /^\s*\[\s*\d+%\]/, /^\s*\[\d+\/\d+\]/, /^\s*(?:Determining projects to restore|Restored |Restore complete)/, /^\s*(?:make\[\d+\]|make): (?:Entering|Leaving) directory/, /^\[INFO\](?:$| (?!BUILD|Total time|Finished|Reactor Summary|.*(?:SUCCESS|FAILURE)))/, /^\[ERROR\](?:$| (?:-> \[Help \d+\]|\[Help \d+\] http|To see the full stack trace|Re-run Maven using|For more information about the errors|After correcting the problems))/, /^\s+\S+ -> \S.*\.(?:dll|exe|nupkg)$/, /^(?:MSBuild version |Microsoft \(R\) |Copyright \(c\) Microsoft|\s*All projects are up-to-date for restore)/, /^\s*> Task \S+(?: UP-TO-DATE| NO-SOURCE| FROM-CACHE)?$/];
const BRUIT_TEST = [/^\s*(?:✔|✓|√|✅|PASS(?:ED)?\b|OK\s)/, /^ok\s+\S+\s+(?:[\d.]+s|\(cached\))/, /^test \S+ \.\.\. ok$/, /^\s*(?:Running|Doc-tests)\b/, /^running \d+ tests?$/, /^=== (?:RUN|PAUSE|CONT)/, /^\s*--- PASS/, /^\s+Passed \S/, /^\?\s+\S+\s+\[no test files\]$/, /^(?:Test run for |Starting test execution|A total of \d+ test files matched)/, /^\[\s*(?:RUN|OK|-+)\s*\]/, /^> \S/, /^\s*\.+\s*$/, /\.\.\. (?:ok|PASSED)$/i, /^\S+\s+PASSED\b/];
const BRUIT_INSTALL = [/^\s*(?:Requirement already satisfied|Collecting|Downloading|Downloaded|Using cached|Installing collected|Obtaining|Preparing metadata|Building wheel|Getting requirements|Resolved \d+ packages|Prepared \d+|Created temporary|Cleaned up|Extracting|Extraction completed|Download completed|Fetching|Resolving|Unpacking|Installing build dependencies|Updating crates|Locking|Adding)\b/, /^\[notice\]/, /^npm (?:http|timing|sill|info)\b/, /^\s*[\u2501\u2588\u2593\u2591#=\-]{8,}/, /^\s*\[?\s*[#=>\-.]{6,}\s*\]?\s*\d*%?\s*$/];
const BRUITS = { testeur: [...BRUIT_TEST, ...BRUIT_BUILD], build: BRUIT_BUILD, installation: [...BRUIT_INSTALL, ...BRUIT_BUILD] };
// Une ligne de progression qui annonce une erreur (« Building wheel for x ... error » de pip) n'est pas du bruit. Exceptions : les
// réussites des testeurs (un nom d'essai peut contenir « error ») et les conseils de fin de Maven, qui ne portent aucune erreur.
const ERREUR_FORTE = /(?<!(?:^|[^\w.])0 )\b(?:error|errors|erreur|failed|failure|fatal|panicked)(?![\w-]|:? *0\b)|ERR!|échec/i;
const BRUIT_SUR = new Set([...BRUIT_TEST, BRUIT_BUILD.find(re => re.source.startsWith('^\\[ERROR\\]'))]);
const estBruit = (bruits, x) => bruits.some(re => re.test(x) && (BRUIT_SUR.has(re) || !ERREUR_FORTE.test(x)));

// ---------- diagnostics : erreurs et avertissements regroupés, dédoublonnés ----------
const RE_LOC = /^(?<loc>(?:[A-Za-z]:)?[^\s:()\[\]"']+(?:\(\d+(?:,\d+)?\)|:\d+(?::\d+)?))\s*:?\s*(?<sev>error|warning|erreur|avertissement|fatal error)\b(?<rest>.*)$/i;
const RE_NU = /^(?<pre>(?:npm|cargo|pip|uv|yarn|pnpm|bun) )?(?<sev>error|warning|warn|erreur|avertissement|ERR!|WARN)\b(?<rest>[\[:! ].*|)$/i;
const RE_MVN = /^\[(?<sev>ERROR|WARNING)\]\s?(?<rest>.*)$/;
const RE_ESLINT = /^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)\s{2,}([\w@\/.-]+)$/;
const gravite = s => /^(warn|avert)/i.test(s) ? 'w' : 'e';
function enTete(l) {
  let m = RE_LOC.exec(l);
  if (m) return { grav: gravite(m.groups.sev), cle: `${m.groups.sev.toLowerCase()}${m.groups.rest}`, lieu: m.groups.loc };
  m = RE_NU.exec(l);
  if (m) return { grav: gravite(m.groups.sev), cle: l, lieu: null, seule: !!m.groups.pre || /^(ERR!|WARN)$/i.test(m.groups.sev) };
  m = RE_MVN.exec(l);
  if (m) return { grav: gravite(m.groups.sev), cle: l, lieu: null, seule: true };
  return null;
}
const suite = l => /^(?:\s+\S|\d+\s*\||\s*\||=|help:|note:|hint:|-->|\^|~)/.test(l);
function regrouper(lignes) {
  const items = [], groupes = new Map();
  let i = 0, fichier = null;
  const ajouter = (grav, cle, bloc, lieu) => {
    const k = `${grav}|${grav === 'w' ? cle.replace(/`[^`]*`/g, '`_`') : cle}`; // avertissements : même sorte, identifiants différents = un seul groupe
    let g = groupes.get(k);
    if (!g) { g = { grav, bloc, lieux: [], n: 0 }; groupes.set(k, g); items.push(g); }
    if (lieu && g.lieux.includes(lieu)) return; // même erreur au même endroit, redite par l'outil (résumé de dotnet build) : comptée une fois
    g.n++; if (lieu) g.lieux.push(lieu);
  };
  while (i < lignes.length) {
    const l = lignes[i];
    if (/^Traceback \(most recent call last\):/.test(l)) { // trace Python : jusqu'à la ligne de l'exception, dédoublonnée sur elle
      let j = i + 1; while (j < lignes.length && /^\s/.test(lignes[j])) j++;
      const bloc = lignes.slice(i, Math.min(j + 1, lignes.length)), fin = bloc.at(-1);
      ajouter('e', `trace|${fin}`, bloc.length > 12 ? [...bloc.slice(0, 2), `  … ${bloc.length - 10} ligne(s) de la trace`, ...bloc.slice(-8)] : bloc, null);
      i = j + 1; continue;
    }
    const e = RE_ESLINT.exec(l);
    if (e) { ajouter(gravite(e[3]), `${e[3]} ${e[4]} ${e[5]}`, [`${e[3]} ${e[4]}  ${e[5]}`], `${fichier ?? '?'}:${e[1]}:${e[2]}`); i++; continue; }
    const h = enTete(l);
    if (!h) { if (/^(?:[A-Za-z]:)?[^\s]+\.[A-Za-z0-9]{1,6}$/.test(l)) fichier = l; items.push(l); i++; continue; }
    const bloc = [l]; let j = i + 1;
    if (!h.seule) while (j < lignes.length && bloc.length < 40 && suite(lignes[j])) bloc.push(lignes[j++]);
    ajouter(h.grav, h.cle, bloc, h.lieu || bloc.map(x => /^\s*--> (.+)$/.exec(x)?.[1]).find(Boolean) || null);
    i = j;
  }
  return items;
}
const LIGNES_BLOC = 14, E_COMPLETS = 8, E_TETES = 30, W_COMPLETS = 3, W_TETES = 10;
function ecrireGroupes(items) {
  const r = [], vus = { e: 0, w: 0 }, perdus = { e: 0, w: 0 };
  for (const g of items) {
    if (typeof g === 'string') { r.push(g); continue; }
    const k = vus[g.grav]++, complets = g.grav === 'e' ? E_COMPLETS : W_COMPLETS, tetes = complets + (g.grav === 'e' ? E_TETES : W_TETES);
    if (k >= tetes) { perdus[g.grav]++; continue; }
    const nb = g.n > 1 ? ` (x${g.n})` : '', lieu = g.lieux[0];
    if (k < complets) {
      const b = g.bloc.length > LIGNES_BLOC ? [...g.bloc.slice(0, LIGNES_BLOC - 1), `  … ${g.bloc.length - LIGNES_BLOC + 1} ligne(s) du bloc`] : g.bloc;
      r.push(b[0] + nb, ...b.slice(1));
    } else r.push(`${g.bloc[0]}${lieu && !g.bloc[0].includes(lieu) ? ` — ${lieu}` : ''}${nb}`);
    if (g.lieux.length > 1) r.push(`  aussi : ${g.lieux.slice(1, 7).join(', ')}${g.lieux.length > 7 ? ` (+${g.lieux.length - 7})` : ''}`);
  }
  if (perdus.e) r.push(`… ${perdus.e} autre(s) groupe(s) d'erreurs`);
  if (perdus.w) r.push(`… ${perdus.w} autre(s) avertissement(s)`);
  return r;
}

// ---------- testeurs ----------
// TAP (node --test hors terminal) : seuls les échecs restent, avec leur chemin de suites ; réussites et suites parentes sont comptées.
function tap(l) {
  if (!l.some(x => /^TAP version/.test(x)) && !l.some(x => /^\s*(?:not )?ok \d+ - /.test(x))) return null;
  const r = [], pile = [];
  const gardes = new Set(['error', 'location', 'expected', 'actual', 'operator', 'stack']);
  for (let i = 0; i < l.length; i++) {
    let m = /^(\s*)# Subtest: (.*)$/.exec(l[i]);
    if (m) { pile[m[1].length >> 2] = m[2]; pile.length = (m[1].length >> 2) + 1; continue; }
    m = /^(\s*)(not ok|ok) \d+(?: - (.*?))?(?: # (?:SKIP|TODO).*)?$/.exec(l[i]);
    if (!m) {
      if (/^\s*(?:TAP version|1\.\.\d+)/.test(l[i])) continue;
      if (/^# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)\b/.test(l[i])) { r.push(l[i]); continue; }
      r.push(l[i]); continue;
    }
    const ind = m[1], yaml = [];
    if (l[i + 1]?.startsWith(`${ind}  ---`)) { i += 2; while (i < l.length && !l[i].startsWith(`${ind}  ...`)) yaml.push(l[i++]); }
    if (m[2] === 'ok' || yaml.some(x => /failureType: 'subtestsFailed'/.test(x))) continue; // réussite, ou suite dont les sous-tests sont déjà listés
    const chemin = [...pile.slice(0, (ind.length >> 2)), m[3]].filter(Boolean).join(' › ');
    r.push(`✖ ${chemin}`);
    let cle = '', n = 0, pris = 0;
    for (const y of yaml) {
      const k = y.length > ind.length + 2 && y[ind.length + 2] !== ' ' ? /^([A-Za-z_]+):/.exec(y.slice(ind.length + 2)) : null;
      if (k) { cle = k[1]; n = 0; }
      if (!gardes.has(cle) || y.trim() === '' || (cle === 'stack' && n++ >= 3)) continue;
      if (pris++ < 16) r.push(`    ${y.slice(ind.length + 2)}`); else if (pris === 17) r.push('    …');
    }
  }
  return r;
}
// pytest : sections FAILURES et ERRORS (un bloc par test, plafonné), avertissements dédoublonnés, résumé court, dernière ligne.
function pytest(l) {
  const sec = x => /^=+ (.+?) =+$/.exec(x)?.[1];
  if (!l.some(x => /^=+ (?:test session starts|FAILURES|ERRORS|short test summary info|warnings summary) =+$/.test(x) || /^\d+ (?:failed|passed|error)/.test(x))) return null;
  const r = [], vus = new Map(); let s = null, bloc = [], avert = [];
  const finAvert = () => {
    if (!avert.length) return;
    const ids = avert.filter(x => /^\S+\.py::\S+$/.test(x)).length, corps = avert.filter(x => !/^\S+\.py::\S+$/.test(x) && !/^-- Docs:/.test(x)).slice(0, 3), cle = corps.join('\n');
    avert = [];
    if (!cle) return;
    const e = vus.get(cle);
    if (e) { e.n++; e.ids += ids; r[e.i] = `${e.tete} (x${e.n})`; return; }
    vus.set(cle, { n: 1, ids, i: r.length + 1, tete: corps[0] });
    r.push('avertissement :', ...corps);
    if (ids) r.push(`  (${ids} test(s) concerné(s))`);
  };
  const finBloc = () => {
    if (!bloc.length) return;
    r.push(...(bloc.length > 30 ? [...bloc.slice(0, 22), `  … ${bloc.length - 30} ligne(s) du bloc`, ...bloc.slice(-8)] : bloc)); bloc = [];
  };
  for (const x of l) {
    const t = sec(x);
    if (t) { finBloc(); finAvert(); s = t; if (/failed|passed|error|skipped|warning|no tests/.test(t) && !/^(?:warnings summary|short test summary info|FAILURES|ERRORS)$/.test(t)) r.push(x); else if (/^(?:FAILURES|ERRORS|short test summary info)$/.test(t)) r.push(x); continue; }
    if (s === null) { if (/^\d+ (?:failed|passed|error)/.test(x) || /^E\s|^FAILED |^ERROR\b|^INTERNALERROR>/.test(x)) r.push(x); continue; }
    if (s === 'FAILURES' || s === 'ERRORS') { if (/^_{3,} .+ _{3,}$/.test(x)) finBloc(); if (!/^self = <.+ object at 0x[0-9A-Fa-f]+>$/.test(x) && !(x === '' && bloc.at(-1) === '')) bloc.push(x); continue; }
    if (s === 'warnings summary') { if (x === '') { finAvert(); } else avert.push(x); continue; }
    if (s === 'short test summary info') { r.push(x); continue; }
    if (/^\d+ (?:failed|passed|error)/.test(x) || /^ERROR\b|^INTERNALERROR>/.test(x)) r.push(x); // ERROR: file or directory not found, erreur interne
  }
  finBloc();
  return r;
}
function testeur(l) {
  const special = tap(l) ?? pytest(l);
  return special ? fusionner(special) : null;
}

// ---------- git status ----------
function gitStatus(l) {
  const court = l.every(x => DIAG.test(x) || /^(?:## .*|[ MADRCUT?!]{2} .+|)$/.test(x));
  const entrees = [], notes = [];
  let entete = '';
  if (court) {
    for (const x of l) { if (x.startsWith('## ')) entete = x; else if (DIAG.test(x)) notes.push(x); else if (x) entrees.push(x); }
  } else {
    let branche = '', suivi = '', section = null;
    const CODES = { idx: { modified: 'M ', 'new file': 'A ', deleted: 'D ', renamed: 'R ', copied: 'C ', typechange: 'T ' }, mod: { modified: ' M', deleted: ' D', typechange: ' T', renamed: ' R' } };
    for (const x of l) {
      let m;
      if ((m = /^On branch (.+)$/.exec(x))) branche = m[1];
      else if ((m = /^HEAD detached (?:at|from) (.+)$/.exec(x))) branche = `(HEAD détachée ${m[1]})`;
      else if ((m = /^Your branch is (up to date with|ahead of|behind|based on) '(.+?)'(?: by (\d+) commits?)?/.exec(x))) suivi = m[1] === 'up to date with' ? `...${m[2]}` : `...${m[2]} [${m[1] === 'ahead of' ? 'ahead' : 'behind'} ${m[3] ?? '?'}]`;
      else if ((m = /^Your branch and '(.+?)' have diverged,/.exec(x))) suivi = `...${m[1]} [diverged]`;
      else if (/^Changes to be committed:/.test(x)) section = 'idx';
      else if (/^Changes not staged for commit:/.test(x)) section = 'mod';
      else if (/^Untracked files:/.test(x)) section = 'non';
      else if (/^Unmerged paths:/.test(x)) section = 'conf';
      else if (/^Ignored files:/.test(x)) section = 'ign';
      else if ((m = /^\t(.+)$/.exec(x)) && section) {
        const e = /^([a-z][a-z ]*?):\s+(.*)$/.exec(m[1]);
        if (section === 'non') entrees.push(`?? ${m[1]}`);
        else if (section === 'ign') entrees.push(`!! ${m[1]}`);
        else if (section === 'conf') entrees.push(`UU ${e ? e[2] : m[1]}${e ? ` (${e[1]})` : ''}`);
        else if (e) entrees.push(`${CODES[section][e[1]] ?? (section === 'idx' ? 'M ' : ' M')} ${e[2]}`);
        else entrees.push(`${section === 'idx' ? 'M ' : ' M'} ${m[1]}`);
      } else if (/^(?:You are |All conflicts|Last commands? |Next commands? |nothing to commit|no changes added|nothing added|rebase in progress|interactive rebase)/.test(x) || (DIAG.test(x) && !/^hint:/.test(x))) notes.push(x);
    }
    if (!branche && !entrees.length && !notes.length) return null;
    if (entrees.length) notes.splice(0, notes.length, ...notes.filter(x => !/^(?:nothing to commit|no changes added|nothing added)/.test(x))); // redondant avec les entrées
    entete = `## ${branche}${suivi}`;
  }
  const groupes = [['idx', x => /^[MADRCT][ MT]/.test(x)], ['mod', x => /^[ MADRCT]?[MDT ]/.test(x) && !/^(?:\?\?|!!|UU)/.test(x) && /^ [MDRT]/.test(x)], ['conf', x => /^(?:UU|AA|DD|AU|UA|DU|UD)/.test(x)], ['non', x => /^\?\?/.test(x)], ['ign', x => /^!!/.test(x)]];
  const r = [entete, ...messages(notes)].filter(Boolean), pris = new Set();
  for (const [, f] of groupes) {
    const g = entrees.filter(x => !pris.has(x) && f(x));
    g.forEach(x => pris.add(x));
    r.push(...g.slice(0, 25), ...(g.length > 25 ? [`… +${g.length - 25} (${g[0].slice(0, 2)})`] : []));
  }
  r.push(...entrees.filter(x => !pris.has(x)).slice(0, 25));
  return r;
}

// ---------- git diff ----------
function gitDiff(l) {
  if (!l.some(x => x.startsWith('diff --git ') || x.startsWith('@@'))) return null;
  const fichiers = [], notes = []; let f = null, h = null;
  for (const x of l) {
    let m;
    if ((m = /^diff --git a\/(.+?) b\/(.+)$/.exec(x))) { f = { nom: m[2], etat: '', plus: 0, moins: 0, hunks: [] }; h = null; fichiers.push(f); continue; }
    if (DIAG.test(x) && !(h && /^[ +\-]/.test(x))) { notes.push(x); continue; } // avertissement de git (fins de ligne…), jamais perdu
    if (!f) continue;
    if (!h) {
      if (/^new file mode/.test(x)) f.etat = 'nouveau';
      else if (/^deleted file mode/.test(x)) f.etat = 'supprimé';
      else if ((m = /^rename from (.+)$/.exec(x))) f.etat = `renommé depuis ${m[1]}`;
      else if (/^Binary files .* differ$/.test(x) || /^GIT binary patch/.test(x)) f.etat = 'binaire';
      else if (/^(?:index |--- |\+\+\+ |similarity index|rename to|old mode|new mode)/.test(x)) continue;
    }
    if (x.startsWith('@@')) { h = { tete: x.replace(/^(@@ [^@]+ @@)\s?(.*)$/, (_, a, b) => `${a}${b ? ' ' + coupe(b, 60) : ''}`), lignes: [] }; f.hunks.push(h); continue; }
    if (h && /^[ +\-\\]/.test(x)) {
      if (x[0] === '+') f.plus++; else if (x[0] === '-') f.moins++;
      h.lignes.push(x);
    }
  }
  if (!fichiers.length) return null;
  const P = fichiers.reduce((s, x) => s + x.plus, 0), M = fichiers.reduce((s, x) => s + x.moins, 0);
  const r = [`${fichiers.length} fichier(s), +${P} -${M}`, ...messages(notes)];
  fichiers.forEach((x, k) => {
    const entete = `${x.nom} (+${x.plus} -${x.moins})${x.etat ? ` ${x.etat}` : ''}`;
    if (k >= 20 || r.length > 250) { r.push(`~ ${entete}`); return; }
    r.push(`### ${entete}`);
    let restant = 24;
    for (const hk of x.hunks) {
      const garde = hk.lignes.map((s, i) => s[0] !== ' ' || (hk.lignes[i - 1] && hk.lignes[i - 1][0] !== ' ') || (hk.lignes[i + 1] && hk.lignes[i + 1][0] !== ' '));
      if (restant <= 0) break;
      r.push(hk.tete);
      let trou = false;
      for (let i = 0; i < hk.lignes.length && restant > 0; i++) {
        if (!garde[i]) { trou = true; continue; }
        if (trou && r.at(-1) !== hk.tete) r.push('⋯');
        trou = false;
        if (hk.lignes[i][0] !== ' ') restant--;
        r.push(coupe(hk.lignes[i], 160));
      }
    }
    if (restant <= 0) { const n = x.plus + x.moins - 24; if (n > 0) r.push(`… ${n} ligne(s) modifiée(s) de plus dans ce fichier`); }
  });
  return r;
}

// ---------- git log ----------
const MOIS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
function gitLog(l) {
  const MAX = 40;
  if (!l.length) return null;
  if (!/^commit [0-9a-f]{7,40}/.test(l[0])) { // --oneline, --graph, --format : déjà une ligne par commit, on plafonne
    return l.length > MAX ? [...l.slice(0, MAX), `… +${l.length - MAX} ligne(s)`] : null;
  }
  const commits = [], diags = []; let c = null, corps = false;
  for (const x of l) {
    let m;
    if ((m = /^commit ([0-9a-f]{7,40})(?: \((.*)\))?$/.exec(x))) { c = { sha: m[1].slice(0, 7), deco: m[2], sujet: '', date: '', auteur: '', stat: '' }; commits.push(c); corps = false; continue; }
    if (DIAG.test(x) && !/^    /.test(x)) { diags.push(x); continue; }
    if (!c) continue;
    if ((m = /^Author:\s+(.*?)(?: <.*)?$/.exec(x))) c.auteur = m[1];
    else if ((m = /^Date:\s+\w{3} (\w{3}) +(\d+) [\d:]+ (\d{4})/.exec(x))) c.date = `${m[3]}-${MOIS[m[1]] ?? m[1]}-${m[2].padStart(2, '0')}`;
    else if (/^    \S/.test(x) && !c.sujet) c.sujet = x.trim();
    else if ((m = /^\s*(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?/.exec(x))) c.stat = ` [${m[1]} fichier(s) +${m[2] ?? 0} -${m[3] ?? 0}]`;
  }
  const auteurs = new Set(commits.map(x => x.auteur));
  const r = [...messages(diags), ...commits.slice(0, MAX).map(x => `${x.sha} ${x.date} ${x.sujet}${x.deco ? ` (${x.deco})` : ''}${x.stat}${auteurs.size > 1 ? ` <${x.auteur}>` : ''}`)];
  if (commits.length > MAX) r.push(`… +${commits.length - MAX} commit(s)`);
  return r;
}

// ---------- listings ----------
function listing(tout) {
  // Messages d'erreur (droits, chemin absent) mis à part : affichés en tête, jamais comptés comme des fichiers.
  const diags = tout.filter(x => DIAG.test(x)), r0 = listingSans(tout.filter(x => !DIAG.test(x)));
  if (!diags.length || !r0) return r0;
  return [...messages(diags), ...r0];
}
function listingSans(l) {
  const MAX = 50; let nonvide = l.filter(x => x !== '');
  if (nonvide.length < 15) return null;
  // ls -l (Unix) ou dir (cmd) : noms et tailles seulement
  const LS = /^[-dlcbps][rwxsStT-]{9}[.+@]?\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(?:\w{3}\s+\d+\s+(?:[\d:]+|\d{4})|\d{4}-\d\d-\d\d(?: [\d:]+)?)\s+(.+)$/, DIR = /^\d\d[/.-]\d\d[/.-]\d{2,4}\s+\d\d:\d\d(?:\s*[AP]M)?\s+(<DIR>|[\d,. ]+)\s+(.+)$/;
  const lignes = nonvide.map(x => { let m = LS.exec(x); if (m) return { dir: x[0] === 'd', nom: m[2], taille: Number(m[1]) }; m = DIR.exec(x); return m ? { dir: m[1] === '<DIR>', nom: m[2], taille: m[1] === '<DIR>' ? 0 : Number(m[1].replace(/\D/g, '')) } : null; });
  const ok = lignes.filter(x => x && x.nom !== '.' && x.nom !== '..');
  if (ok.length >= nonvide.length * 0.7) {
    const dirs = ok.filter(x => x.dir), fics = ok.filter(x => !x.dir), total = fics.reduce((s, x) => s + x.taille, 0);
    const r = [`${dirs.length} dossier(s), ${fics.length} fichier(s), ${total} octets`];
    if (dirs.length) r.push(`dossiers : ${dirs.slice(0, MAX).map(x => x.nom + '/').join(' ')}${dirs.length > MAX ? ` … +${dirs.length - MAX}` : ''}`);
    if (fics.length) r.push(`fichiers : ${fics.slice(0, MAX).map(x => `${x.nom} (${x.taille})`).join(', ')}${fics.length > MAX ? ` … +${fics.length - MAX}` : ''}`);
    return r;
  }
  // arbre (tree) : deux premiers niveaux, le reste compté
  const PREF = /^[\s│├└─|+\\\uFFFD-]*/;
  if (nonvide.filter(x => /[│├└|+\\\uFFFD]/.test(x.slice(0, 8))).length >= nonvide.length * 0.6) {
    const r = []; let cache = 0;
    for (const x of l) {
      const p = PREF.exec(x)[0].length, prof = p >> 2;
      if (x === '' || x.slice(p).trim() === '') continue;
      if (prof <= 1) { if (cache) { r[r.length - 1] += ` [+${cache}]`; cache = 0; } r.push(x); } else cache++;
    }
    if (cache) r[r.length - 1] += ` [+${cache}]`;
    return r.length > MAX ? [...r.slice(0, MAX), `… +${r.length - MAX} ligne(s)`] : r;
  }
  // ls -R : sections « dossier: »
  if (nonvide.filter(x => /^\S.*:$/.test(x)).length >= 2 && l[0].endsWith(':')) {
    const r = []; let sec = [], nom = '';
    const fin = () => { if (nom) r.push(`${nom} (${sec.length}) ${sec.slice(0, 12).join(' ')}${sec.length > 12 ? ` … +${sec.length - 12}` : ''}`); sec = []; };
    for (const x of l) { if (/^\S.*:$/.test(x)) { fin(); nom = x.slice(0, -1); } else if (x) sec.push(x); }
    fin();
    return r.length > MAX ? [...r.slice(0, MAX), `… +${r.length - MAX} dossier(s)`] : r;
  }
  // liste de chemins (find, dir /b, git ls-files) : comptes par dossier
  if (nonvide.filter(x => /[\\/]/.test(x)).length >= nonvide.length * 0.8) {
    const seg = x => x.replace(/^\.[\\/]/, '').split(/[\\/]/);
    const prefixes = new Set(); for (const x of nonvide) { const s = seg(x); for (let k = 1; k < s.length; k++) prefixes.add(s.slice(0, k).join('/')); }
    nonvide = nonvide.filter(x => x !== '.' && !prefixes.has(seg(x).join('/')));
    let commun = seg(nonvide[0]).slice(0, -1);
    for (const x of nonvide) { const s = seg(x); let k = 0; while (k < commun.length && k < s.length - 1 && commun[k] === s[k]) k++; commun = commun.slice(0, k); }
    const g = new Map();
    for (const x of nonvide) { const s = seg(x).slice(commun.length), t = s.length > 1 ? `${s[0]}/` : s[0]; (g.get(t) || g.set(t, []).get(t)).push(s.slice(1).join('/')); }
    const r = commun.length ? [`${commun.join('/')}/ :`] : [];
    for (const [k, v] of g) {
      if (!k.endsWith('/')) { r.push(k); continue; }
      const sous = new Map(); for (const y of v) { const t = y.includes('/') ? y.split('/')[0] + '/' : y; sous.set(t, (sous.get(t) || 0) + 1); }
      const pts = [...sous].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a, n]) => n > 1 ? `${a}(${n})` : a).join(' ');
      r.push(`${k} (${v.length}) ${v.length <= 8 ? v.join(' ') : pts + (sous.size > 6 ? ` … +${sous.size - 6}` : '')}`);
    }
    return r.length > MAX ? [...r.slice(0, MAX), `… +${r.length - MAX} entrée(s)`] : r;
  }
  return l.length > MAX ? [...l.slice(0, MAX), `… +${l.length - MAX} ligne(s)`] : null;
}

// ---------- point d'entrée ----------
// fam : famille de la commande ; brut : sortie complète. Renvoie { lignes, omises } ou null (famille sans filtre ou format inconnu :
// l'appelant garde son affichage par défaut). omises : lignes de la sortie qui ne sont pas reprises telles quelles (≥ 0).
export function filtrer(fam, brut) {
  const l = lignesDe(brut);
  if (!l.length) return null;
  let r = null;
  if (fam === 'git-status') r = gitStatus(l);
  else if (fam === 'git-diff') r = gitDiff(l);
  else if (fam === 'git-log') r = gitLog(l);
  else if (fam === 'listing') r = listing(l);
  else if (BRUITS[fam]) {
    r = fam === 'testeur' ? testeur(l) : null;
    if (!r) {
      const bruits = BRUITS[fam], restant = l.filter(x => !estBruit(bruits, x));
      r = plafonner(fusionner(ecrireGroupes(regrouper(restant))));
      const deja = fam === 'installation' ? l.filter(x => /^\s*Requirement already satisfied/.test(x)).length : 0;
      if (deja) r.unshift(`${deja} paquet(s) déjà installé(s) (Requirement already satisfied)`);
    } else r = plafonner(r);
  }
  if (!r) return null;
  while (r.length && r[0] === '') r.shift();
  while (r.length && r.at(-1) === '') r.pop();
  if (!r.length) r = l.filter(Boolean).slice(-3); // tout était du bruit : la ligne finale reste visible
  r = r.map(x => coupe(x));
  return { lignes: r, omises: Math.max(0, l.length - r.length) };
}

// Ce que `lancer` affiche à la place de la sortie entière, ou null (sortie courte ; famille inconnue ou format imprévu, et pas du JSON ;
// aucun gain) : l'appelant garde alors son affichage par défaut. Famille de la commande d'abord, puis JSON compacté (n'importe quelle commande).
export function appliquer(fam, sortie, max = 40) {
  const n = sortie.split(/\r?\n/).length - (sortie.endsWith('\n') ? 1 : 0);
  if (n <= max && sortie.length <= PETIT) return null;
  const r = fam ? filtrer(fam, sortie) : null;
  if (r && r.lignes.join('\n').length < sortie.length) return { ...r, famille: fam };
  const j = compacter(sortie);
  return j ? { lignes: [LEGENDE + (j.jsonl ? ' ; lignes JSON lues comme un tableau' : ''), j.texte], omises: 0, famille: 'json' } : null;
}

// Texte affiché par `lancer` : le résultat de appliquer() et, en dernière ligne, ce qui a été omis et où est la sortie complète.
// car : nombre de caractères de la sortie complète ; fichier : où elle est gardée.
export function rendu(r, fichier, car) {
  const t = r.lignes.join('\n');
  return `${t}\n${r.omises ? `… ${r.omises} lignes omises (filtre ${r.famille}), voir ${fichier}` : `(filtre ${r.famille} : ~${Math.ceil(car / 4)} → ~${Math.ceil(t.length / 4)} jetons estimés, sortie complète : ${fichier})`}`;
}
