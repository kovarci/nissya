// Essai du relais manuel : node test/essai-manuel.mjs (code 0 si tout est vert).
// Aucun presse-papiers réel, aucun site : le presse-papiers est un fichier (NISSYA_PRESSE_PAPIERS) que l'essai remplit à la place de l'humain.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import manuel, { attendre, net, outils, presse, secretsDans, valeursSecretes } from '../lib/manuel.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.join(ICI, '..'), NISSYA = path.join(RACINE, 'nissya.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-manuel-'));
let echecs = 0;
const verifie = (nom, cond, info) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; if (info !== undefined) console.log(info); } };

// ---------- texte comparé ----------
verifie('net : CRLF en LF, lignes vides de tête et fin rognées, indentation de la première ligne gardée', net('\r\n\r\n  a\r\nb\r\n\r\n') === '  a\nb' && net(null) === '' && net('x\r') === 'x');

// ---------- outils du système (aucun lancé) ----------
const aucun = () => false;
const w = outils('win32', {}, aucun), mac = outils('darwin', {}, aucun);
const decode = a => Buffer.from(a.at(-1), 'base64').toString('utf16le');
verifie('Windows : PowerShell, scripts en -EncodedCommand (lecture en base64, écriture depuis un fichier UTF-8)', w.nom === 'PowerShell' && w.lire.args.includes('-EncodedCommand') && /Get-Clipboard -Raw/.test(decode(w.lire.args)) && w.lire.base64 && /Set-Clipboard/.test(decode(w.ecrire.args)) && /ReadAllText\(\$env:NISSYA_PP/.test(decode(w.ecrire.args)) && w.ecrire.fichier, w);
verifie('macOS : pbcopy et pbpaste', mac.ecrire.cmd === 'pbcopy' && mac.lire.cmd === 'pbpaste');
verifie('hors Windows : lecture et écriture sous une locale UTF-8 (pbpaste rendrait les accents dans un autre codage)', [mac, outils('linux', { DISPLAY: ':0' }, () => true), outils('linux', { WAYLAND_DISPLAY: 'w' }, () => true)].every(o => o.lire.utf8 && o.ecrire.utf8) && !w.lire.utf8);
const tous = () => true, seuls = (...l) => c => l.includes(c);
verifie('Linux Wayland : wl-copy et wl-paste', outils('linux', { WAYLAND_DISPLAY: 'w' }, tous).ecrire.cmd === 'wl-copy' && outils('linux', { WAYLAND_DISPLAY: 'w' }, tous).lire.cmd === 'wl-paste');
verifie('Linux X11 : xclip, sinon xsel', outils('linux', { DISPLAY: ':0' }, tous).ecrire.cmd === 'xclip' && outils('linux', { DISPLAY: ':0' }, seuls('xsel')).ecrire.cmd === 'xsel' && outils('linux', { DISPLAY: ':0' }, seuls('xsel')).lire.args.includes('--output'));
verifie('Linux : wl-copy seul ne suffit pas sans wl-paste ; sans affichage ni outil, aucun presse-papiers', outils('linux', { WAYLAND_DISPLAY: 'w', DISPLAY: ':0' }, seuls('wl-copy')) === null && outils('linux', {}, tous) === null && outils('linux', { DISPLAY: ':0' }, aucun) === null);
verifie('presse : fichier d\'essai lu et écrit, « - » = aucun presse-papiers', (() => {
  const f = path.join(tmp, 'pp-unite.txt'), p = presse({ env: { NISSYA_PRESSE_PAPIERS: f } });
  const vide = p.lire() === '';
  p.ecrire('é à\nx'); return vide && p.lire() === 'é à\nx' && presse({ env: { NISSYA_PRESSE_PAPIERS: '-' } }) === null;
})());

// ---------- attente du changement (horloge simulée) ----------
function simule(valeurs) { // une lecture par pas de 500 ms
  let t = 0, i = 0;
  const lire = () => { const v = valeurs[Math.min(i++, valeurs.length - 1)]; if (v instanceof Error) throw v; return v; };
  return { lire, dormir: async ms => { t += ms; }, maintenant: () => t };
}
let s = simule(['P', 'P', 'réponse', 'réponse']);
verifie('attendre : prend la nouvelle valeur quand elle est stable sur deux lectures', await attendre(s.lire, { ref: 'P', delaiS: 60, ...s }) === 'réponse');
s = simule(['P', 'moitié', 'moitié de la réponse', 'moitié de la réponse']);
verifie('attendre : une copie qui change encore n\'est pas prise à moitié', await attendre(s.lire, { ref: 'P', delaiS: 60, ...s }) === 'moitié de la réponse');
s = simule(['P\r\n', '', '  ', 'P', 'R\r\nsuite\r\n', 'R\nsuite']);
verifie('attendre : ni vide, ni le prompt (fins de ligne différentes), ni un blanc ; réponse en LF', await attendre(s.lire, { ref: 'P\n', delaiS: 60, ...s }) === 'R\nsuite');
s = simule(['P']);
verifie('attendre : délai écoulé sans changement = null', await attendre(s.lire, { ref: 'P', delaiS: 3, ...s }) === null && s.maintenant() >= 3000);
s = simule([new Error('occupé'), 'P', new Error('occupé'), 'R', 'R']);
verifie('attendre : une erreur de lecture isolée est ignorée', await attendre(s.lire, { ref: 'P', delaiS: 60, ...s }) === 'R');
s = simule([new Error('mort')]);
verifie('attendre : 20 erreurs de suite sont une erreur', await attendre(s.lire, { ref: 'P', delaiS: 600, ...s }).then(() => false, e => e.message === 'mort'));
s = simule(['P', 'R', 'R']);
verifie('attendre : une valeur vue juste avant l\'échéance est confirmée avant de rendre', await attendre(s.lire, { ref: 'P', delaiS: 0.5, ...s }) === 'R');

// ---------- garde-fou : secrets (valeurs tirées au hasard à chaque essai : aucun secret écrit dans le code) ----------
const alea = () => 'v' + crypto.randomBytes(14).toString('hex');
const S = { comm: alea(), gc: alea(), env: alea(), autre: alea(), a: alea(), b: alea(), hote: alea(), nomme: alea() };
const dossierEnv = path.join(tmp, 'projet'); fs.mkdirSync(dossierEnv);
fs.writeFileSync(path.join(dossierEnv, '.env'), `MA_CLE=${S.env}\nCOURT=abc\nURL=https://exemple.org/x\nCHEMIN=/usr/local/bin/x\nAVEC_ESPACE=une valeur avec espaces\nexport AUTRE="${S.autre}"\nCOMMENTEE=${S.comm} # clé principale\nGUILLEMETS_COMM='${S.gc}' # autre\n`);
const cfgSecret = { workers: { a: { cle: 'ESSAI_CLE_A' }, b: { env: { GOOGLE_API_KEY: '{ESSAI_CLE_B}' } }, h: { jeton: S.hote, hote: 'gpu' } } };
const vals = valeursSecretes({ cfg: cfgSecret, ICI: path.join(tmp, 'vide'), cwd: dossierEnv, env: { ESSAI_CLE_A: S.a, ESSAI_CLE_B: S.b, MON_JETON_X: S.nomme, PATH: '/usr/bin:/bin:/usr/local/bin' } });
const noms = new Set(vals.values());
verifie('valeurs secrètes : .env du dossier (avec export et guillemets), clés des travailleurs, {VAR} de env, jeton d\'hôte, variables nommées jeton', ['MA_CLE', 'AUTRE', 'ESSAI_CLE_A', 'ESSAI_CLE_B', 'MON_JETON_X', "jeton de l'hôte gpu"].every(n => noms.has(n)), [...noms]);
verifie('valeurs secrètes : valeur de .env suivie d\'un commentaire « # … » (nue ou entre guillemets)', vals.get(S.comm) === 'COMMENTEE' && vals.get(S.gc) === 'GUILLEMETS_COMM', [...noms]);
verifie('valeurs secrètes : ni valeur courte, ni adresse, ni chemin, ni valeur avec espaces, ni PATH', !['COURT', 'URL', 'CHEMIN', 'AVEC_ESPACE', 'PATH'].some(n => noms.has(n)), [...noms]);
let r = secretsDans(`ligne 1\nma clé : ${S.env} ici\nfin`, vals);
verifie('secretsDans : valeur de .env trouvée avec sa ligne, jamais la valeur', r.length === 1 && r[0].quoi === 'valeur de MA_CLE' && r[0].ligne === 2 && !JSON.stringify(r).includes(S.env), r);
r = secretsDans(`${S.a}\nrien\n${S.b} et ${S.hote}\n${S.nomme}\n${S.autre}`, vals);
verifie('secretsDans : chaque source est reconnue, chacune avec sa ligne', r.length === 5 && r.find(x => x.quoi === 'valeur de ESSAI_CLE_A').ligne === 1 && r.find(x => x.quoi === 'valeur de ESSAI_CLE_B').ligne === 3 && r.find(x => x.quoi === "valeur de jeton de l'hôte gpu").ligne === 3 && r.find(x => x.quoi === 'valeur de MON_JETON_X').ligne === 4 && r.find(x => x.quoi === 'valeur de AUTRE').ligne === 5, r);
const ordinaires = ['Le secret de la réussite est la méthode.', 'abc et une valeur avec espaces', 'localhost:8080/api/v1/résumé', 'git log --oneline -20', 'https://exemple.org/a/b?c=d', 'usr/local/bin/x', 'MA_CLE sans sa valeur'];
verifie('secretsDans : texte ordinaire (même mots que les noms de variables) et valeurs ignorées : rien', ordinaires.every(t => !secretsDans(t, vals).length) && !secretsDans('', vals).length, ordinaires.filter(t => secretsDans(t, vals).length));

// ---------- la commande, de bout en bout (nissya lancé, presse-papiers = fichier) ----------
const CLE_Q = alea(), S2 = alea();
const PP = path.join(tmp, 'pp.txt'), JOURNAL = path.join(tmp, 'journal'), TRAVAIL = path.join(tmp, 'travail');
fs.mkdirSync(TRAVAIL);
const cfg = { max_caracteres: 20000, routage: 'ordre', profils: { texte: ['f-cle'], resumer: ['f-cle'], carte: ['f-cle'], relire: ['f-cle'] },
  workers: { 'f-cle': { type: 'openai', base: 'http://127.0.0.1:9/v1', modele: 'x', cle: 'ESSAI_CLE_Q' } },
  manuel: { gemini: { nom: 'Gemini', adresse: 'https://gemini.example/chat', gratuit: 'offre gratuite d\'essai' } } };
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify(cfg));
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: JOURNAL, NISSYA_PRESSE_PAPIERS: PP, NISSYA_MANUEL_SONDE_MS: '40', ESSAI_CLE_Q: CLE_Q };
const ecritPP = t => fs.writeFileSync(PP, t);
// L'humain : quand le prompt arrive dans le presse-papiers, il le colle dans un chat et, delai ms plus tard, copie la réponse.
const nissya = (args, { reponse, delai = 300, entree, env: plus = {} } = {}) => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env: { ...env, ...plus }, cwd: TRAVAIL });
  let out = '', repondu = false;
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.stdin.on('error', () => {}); p.stdin.end(entree ?? '');
  const avant = fs.existsSync(PP) ? fs.readFileSync(PP, 'utf8') : '';
  const it = reponse === undefined ? null : setInterval(() => {
    if (repondu || !fs.existsSync(PP) || fs.readFileSync(PP, 'utf8') === avant) return;
    repondu = true; setTimeout(() => ecritPP(reponse), delai);
  }, 20);
  p.on('close', code => { if (it) clearInterval(it); res({ code, out }); });
});
const entrees = () => fs.existsSync(path.join(JOURNAL, 'journal.jsonl')) ? fs.readFileSync(path.join(JOURNAL, 'journal.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const derniere = () => entrees().at(-1);
const ATT = path.join(JOURNAL, 'manuel-attente.json');
const dansJournal = re => { const d = fs.existsSync(JOURNAL) ? fs.readdirSync(JOURNAL).filter(x => /^\d{4}-/.test(x)).flatMap(j => fs.readdirSync(path.join(JOURNAL, j)).map(f => path.join(JOURNAL, j, f))) : []; return d.filter(f => re.test(f)); };
fs.writeFileSync(path.join(TRAVAIL, 'a.md'), 'Bonjour le monde.\n');

// nominal
r = await nissya(['manuel', 'Traduis en anglais', '--fichier', 'a.md', '--site', 'gemini', '--attendre', '20'], { reponse: 'Hello world.\r\nSecond line.\r\n' });
const attendu = 'Traduis en anglais\n\n===== a.md =====\nBonjour le monde.\n';
let e = derniere();
verifie('nominal : code 0, réponse sur la sortie standard (CRLF rendu en LF), site suggéré nommé', r.code === 0 && /Hello world\.\nSecond line\./.test(r.out) && /Gemini https:\/\/gemini\.example\/chat/.test(r.out), r.out);
verifie('nominal : trois consignes (prompt copié, coller, copier la réponse)', /prompt copié \(\d+ caractères, ~\d+ jetons\)/.test(r.out) && /1\. Colle-le/.test(r.out) && /2\. Copie la réponse/.test(r.out), r.out);
verifie('nominal : le prompt copié est celui de texte (question, puis fichiers sous leur en-tête)', dansJournal(/manuel\.demande\.txt$/).some(f => fs.readFileSync(f, 'utf8') === attendu), dansJournal(/demande/));
verifie('nominal : journal manuel:gemini, ok, entraine null, jetons estimés, durée, sortie complète gardée', e?.cmd === 'manuel' && e.travailleur === 'manuel:gemini' && e.resultat === 'ok' && e.entraine === null && e.jetons.entree === Math.ceil(attendu.length / 4) && e.jetons.sortie === Math.ceil('Hello world.\nSecond line.'.length / 4)
  && typeof e.duree === 'number' && fs.readFileSync(e.journal, 'utf8') === 'Hello world.\nSecond line.\n' && typeof e.economise === 'number', e);
verifie('nominal : plus d\'attente en cours une fois la réponse prise', !fs.existsSync(ATT));

// --sortie, site inconnu, JSON compacté
r = await nissya(['manuel', 'Résume', '--fichier', 'a.md', '--site', 'autre.site', '--sortie', 'rep.md'], { reponse: 'Résumé.' });
verifie('--sortie : réponse écrite dans le fichier ; site inconnu : nom gardé, aucune info', r.code === 0 && fs.readFileSync(path.join(TRAVAIL, 'rep.md'), 'utf8').trim() === 'Résumé.' && derniere().travailleur === 'manuel:autre.site' && !/gemini\.example/.test(r.out), r.out);
r = await nissya(['manuel', 'Résume'], { reponse: 'x' });
verifie('sans --site : travailleur manuel:web', r.code === 0 && derniere().travailleur === 'manuel:web', r.out);
const gros = JSON.stringify(Array.from({ length: 120 }, (_, i) => ({ id: i, nom: 'élément', actif: true, tags: ['a', 'b'], note: 'texte identique pour tous les éléments' })));
fs.writeFileSync(path.join(TRAVAIL, 'gros.json'), gros);
r = await nissya(['manuel', 'Analyse', '--fichier', 'gros.json'], { reponse: 'Analysé.' });
const prompt = fs.readFileSync(dansJournal(/manuel\.demande\.txt$/).sort().at(-1), 'utf8');
verifie('JSON volumineux : compacté comme pour texte, gain noté (allege)', r.code === 0 && prompt.length < gros.length / 2 && derniere().allege > 0 && /JSON compacté/.test(r.out), r.out);
r = await nissya(['manuel', 'Analyse', '--fichier', 'gros.json', '--brut'], { reponse: 'Analysé encore.' });
verifie('--brut : fichier JSON envoyé tel quel', r.code === 0 && fs.readFileSync(dansJournal(/manuel\.demande\.txt$/).sort().at(-1), 'utf8').includes(gros) && !derniere().allege, r.out);
r = await nissya(['manuel', 'Trop long', '--fichier', 'a.md'], { env: { NISSYA_CONFIG: (() => { const f = path.join(tmp, 'cfg-court.json'); fs.writeFileSync(f, JSON.stringify({ ...cfg, max_caracteres: 20 })); return f; })() } });
verifie('prompt au-delà de max_caracteres : refusé comme texte, rien copié', r.code === 1 && /trop long/.test(r.out), r.out);

// délai écoulé, puis --reprendre
fs.rmSync(PP, { force: true });
const avantN = entrees().length;
r = await nissya(['manuel', 'Question lente', '--attendre', '1', '--site', 'gemini']);
e = derniere();
verifie('délai : code 1, consigne de reprise, attente gardée, échec noté', r.code === 1 && /délai de 1 s dépassé/.test(r.out) && /manuel --reprendre/.test(r.out) && fs.existsSync(ATT) && entrees().length === avantN + 1 && e.resultat === 'echec' && e.travailleur === 'manuel:gemini', r.out);
r = await nissya(['manuel', '--reprendre']);
verifie('--reprendre : le presse-papiers contient encore le prompt = refusé, attente gardée', r.code === 1 && /contient encore le prompt/.test(r.out) && fs.existsSync(ATT), r.out);
ecritPP('');
r = await nissya(['manuel', '--reprendre']);
verifie('--reprendre : presse-papiers vide = refusé', r.code === 1 && /presse-papiers vide/.test(r.out), r.out);
ecritPP('Réponse arrivée trop tard.');
r = await nissya(['manuel', '--reprendre']);
e = derniere();
verifie('--reprendre : réponse prise, site et jetons d\'entrée repris de l\'attente, attente effacée', r.code === 0 && /Réponse arrivée trop tard\./.test(r.out) && e.resultat === 'ok' && e.travailleur === 'manuel:gemini' && e.jetons.entree === Math.ceil('Question lente'.length / 4) && !fs.existsSync(ATT), r.out + JSON.stringify(e));
r = await nissya(['manuel', '--reprendre', '--site', 'kimi']);
verifie('--reprendre sans attente en cours : prend le presse-papiers, entrée inconnue (0)', r.code === 0 && derniere().travailleur === 'manuel:kimi' && derniere().jetons.entree === 0 && /aucune attente en cours/.test(r.out), r.out);

// --stdin
r = await nissya(['manuel', '--stdin', '--site', 'qwen'], { entree: 'Réponse par l\'entrée standard.\n' });
verifie('--stdin : réponse lue sur l\'entrée standard', r.code === 0 && /Réponse par l'entrée standard\./.test(r.out) && derniere().travailleur === 'manuel:qwen', r.out);
r = await nissya(['manuel', '--stdin'], { entree: '' });
verifie('--stdin : entrée vide = refusé', r.code === 1 && /entrée standard vide/.test(r.out), r.out);
fs.rmSync(PP, { force: true });
r = await nissya(['manuel', 'Question sans presse-papiers', '--stdin', '--site', 'deepseek'], { entree: 'Réponse collée.\n' });
verifie('--stdin avec une tâche : prompt écrit au journal (presse-papiers intact), réponse lue ensuite sur l\'entrée standard', r.code === 0 && !fs.existsSync(PP) && /prompt écrit dans/.test(r.out) && /Réponse collée\./.test(r.out) && derniere().travailleur === 'manuel:deepseek' && derniere().jetons.entree === Math.ceil('Question sans presse-papiers'.length / 4), r.out);
r = await nissya(['manuel', 'x', '--stdin', '--fichier', '-'], { entree: 'y' });
verifie('--stdin et --fichier - : refusés (même entrée)', r.code === 1 && /--stdin et --fichier -/.test(r.out), r.out);

// sans presse-papiers
r = await nissya(['manuel', 'Question sans outil', '--site', 'gemini'], { env: { NISSYA_PRESSE_PAPIERS: '-' } });
verifie('sans presse-papiers : code 1, prompt écrit au journal, consigne --stdin, attente gardée', r.code === 1 && /aucun presse-papiers utilisable/.test(r.out) && /manuel --stdin/.test(r.out) && fs.existsSync(ATT), r.out);
r = await nissya(['manuel', '--reprendre'], { env: { NISSYA_PRESSE_PAPIERS: '-' } });
verifie('--reprendre sans presse-papiers : code 1, renvoie à --stdin', r.code === 1 && /--stdin/.test(r.out), r.out);
r = await nissya(['manuel', '--stdin'], { entree: 'Réponse tout de même.' });
verifie('--stdin termine l\'attente laissée par l\'envoi sans presse-papiers', r.code === 0 && !fs.existsSync(ATT) && derniere().jetons.entree === Math.ceil('Question sans outil'.length / 4), r.out);

// --attendre 0
fs.rmSync(PP, { force: true });
const n0 = entrees().length;
r = await nissya(['manuel', 'Copier seulement', '--attendre', '0']);
verifie('--attendre 0 : prompt copié, code 0, rien attendu ni noté, reprise annoncée', r.code === 0 && fs.readFileSync(PP, 'utf8') === 'Copier seulement' && /manuel --reprendre/.test(r.out) && entrees().length === n0 && fs.existsSync(ATT), r.out);
fs.rmSync(ATT, { force: true });

// --verifier
fs.writeFileSync(path.join(TRAVAIL, 'verif.mjs'), "import fs from 'node:fs'; process.exit(fs.readFileSync(process.env.NISSYA_REPONSE, 'utf8').includes('VALIDE') ? 0 : 7);\n");
r = await nissya(['manuel', 'Réponds VALIDE', '--verifier', 'node verif.mjs'], { reponse: 'VALIDE, voilà.' });
verifie('--verifier : commande qui reçoit NISSYA_REPONSE, code 0 si elle passe', r.code === 0 && /critère : OK/.test(r.out) && derniere().resultat === 'ok', r.out);
r = await nissya(['manuel', 'Réponds VALIDE', '--verifier', 'node verif.mjs'], { reponse: 'Autre chose.' });
verifie('--verifier : critère en échec = code 2, réponse quand même rendue, échec noté', r.code === 2 && /critère : échec \(code 7\)/.test(r.out) && /Autre chose\./.test(r.out) && derniere().resultat === 'echec' && /critère/.test(derniere().erreur), r.out);
fs.rmSync(PP, { force: true });
await nissya(['manuel', 'Réponds VALIDE', '--attendre', '0', '--verifier', 'node verif.mjs']);
ecritPP('Rien de bon.');
r = await nissya(['manuel', '--reprendre']);
verifie('--verifier donné à l\'envoi : gardé pour --reprendre', r.code === 2 && /critère : échec/.test(r.out), r.out);

// secrets
fs.writeFileSync(path.join(TRAVAIL, '.env'), `MA_CLE=${S2}\n`);
fs.writeFileSync(path.join(TRAVAIL, 'note.txt'), `Configuration :\nMA_CLE est ${S2} dans le projet.\n`);
fs.rmSync(PP, { force: true });
const nS = entrees().length;
r = await nissya(['manuel', 'Relis', '--fichier', 'note.txt']);
verifie('secret du .env du dossier : refusé (code 1) avec le nom et la ligne, sans la valeur, rien copié, rien noté', r.code === 1 && /valeur de MA_CLE, ligne 5/.test(r.out) && !r.out.includes(S2) && !fs.existsSync(PP) && entrees().length === nS && !fs.existsSync(ATT), r.out);
r = await nissya(['manuel', `Relis cette valeur : ${S2}`]);
verifie('la question est contrôlée comme les fichiers', r.code === 1 && /valeur de MA_CLE, ligne 1/.test(r.out) && !r.out.includes(S2) && !fs.existsSync(PP), r.out);
fs.rmSync(path.join(TRAVAIL, '.env'));
r = await nissya(['manuel', 'Relis', '--fichier', 'note.txt', '--attendre', '0']);
verifie('la même valeur sans .env : plus connue, le prompt part (le garde-fou ne devine pas)', r.code === 0 && /prompt copié/.test(r.out) && !/refusé/.test(r.out), r.out);
fs.rmSync(ATT, { force: true });
fs.writeFileSync(path.join(TRAVAIL, 'cle.txt'), `voici la clé : ${CLE_Q}\n`);
r = await nissya(['manuel', 'Relis', '--fichier', 'cle.txt']);
verifie('clé d\'un travailleur lue dans l\'environnement : refusée', r.code === 1 && /valeur de ESSAI_CLE_Q, ligne 4/.test(r.out) && !r.out.includes(CLE_Q), r.out);

// pause globale
fs.rmSync(PP, { force: true });
await nissya(['pause']);
r = await nissya(['manuel', 'Pendant la pause']);
verifie('pause globale : code 5, rien copié', r.code === 5 && /pause globale/.test(r.out) && !fs.existsSync(PP), r.out);
r = await nissya(['manuel', '--stdin'], { entree: 'La réponse arrive pendant la pause.' });
verifie('pause globale : --stdin et --reprendre ne font aucun envoi, donc passent', r.code === 0, r.out);
await nissya(['reprendre']);
r = await nissya(['manuel', 'Après la pause'], { reponse: 'Reprise.' });
verifie('après reprendre : le relais repart', r.code === 0 && /Reprise\./.test(r.out), r.out);

// arguments
r = await nissya(['manuel']);
verifie('sans argument : mode d\'emploi et sites suggérés, code 1, rien copié', r.code === 1 && /usage : manuel/.test(r.out) && /gemini\s+Gemini\s+https:\/\/gemini\.example\/chat\s+: offre gratuite d'essai/.test(r.out), r.out);
r = await nissya(['manuel', 'x', '--site', 'a b']);
verifie('--site invalide : refusé', r.code === 1 && /--site/.test(r.out), r.out);
r = await nissya(['manuel', 'x', '--attendre', 'beaucoup']);
verifie('--attendre non numérique : refusé', r.code === 1 && /--attendre attend un nombre/.test(r.out), r.out);
r = await nissya(['manuel', 'x', '--reprendre']);
verifie('--reprendre avec une tâche : refusé', r.code === 1 && /--reprendre ne prend ni tâche ni fichier/.test(r.out), r.out);
r = await nissya(['repondre', 'inconnu', '--attendre']);
verifie('--attendre reste un drapeau pour les autres commandes', r.code !== undefined && !/attend une valeur/.test(r.out), r.out);
r = await nissya(['journal', '40']);
verifie('journal : les lignes manuelles s\'affichent', /manuel manuel:gemini\s+ok/.test(r.out) && /manuel:web/.test(r.out), r.out);

// le module appelé directement (contexte minimal) : usage sans effet de bord
const lignes = [];
verifie('module : sans tâche ni option, mode d\'emploi et code 1', await manuel('manuel', [], { fichier: [] }, { cfg: {}, JOURNAL: tmp, ICI: tmp, log: (...a) => lignes.push(a.join(' ')) }) === 1);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'tout est vert');
process.exit(echecs ? 1 : 0);
