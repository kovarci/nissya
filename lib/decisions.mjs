// Boîte de décisions : journal/decisions.json.
// Un agent qui écrit « Décision requise » s'arrête, aucun processus n'attend : la décision est notée ici, l'utilisateur est prévenu,
// et la réponse relance le travail (reprise de la session de l'agent si sa CLI le permet, sinon nouveau brief contenant la réponse).
import fs from 'node:fs';
import path from 'node:path';
import { escalader } from './escalade.mjs';
import { ecrireJson, lireJson, modifierJson } from './stockage.mjs';

export const fichier = journal => path.join(journal, 'decisions.json');
const dossierBriefs = journal => path.join(journal, 'decisions');
const vide = () => ({ version: 1, decisions: [] });
const vivant = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// Chemin réel (liens résolus : sur macOS, /var est un lien vers /private/var et l'agent liste son dossier sous ce dernier).
const reel = p => { const r = path.resolve(String(p)); try { return fs.realpathSync(r); } catch { return r; } };
const norm = p => { const r = reel(p).replace(/\\/g, '/'); return process.platform === 'win32' ? r.toLowerCase() : r; };
const GARDES = ['critere', 'essais', 'delai', 'delai-critere', 'via', 'discret', 'n'];
// Texte venu d'un agent ou d'une réponse : sans caractère de contrôle (séquences d'échappement d'un terminal) ni marque de sens d'écriture ;
// tabulations et sauts de ligne gardés.
export const nettoyer = s => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
// Identifiant de session repris sur la ligne de commande de l'agent : jamais une option (pas de tiret en tête).
export const sessionValide = id => typeof id === 'string' && /^[\w.:][\w.:-]{3,119}$/.test(id);

// ---------- lecture de la question dans le rapport de l'agent ----------
// « ## Décision requise », la question, puis « Options : » et une option par ligne (- libellé, 1) libellé, A) libellé).
const RE_TITRE = /^[ \t]*#{1,6}[ \t]*d[ée]cision (?:requise|required)[ \t]*:?[ \t]*(.*)$/im;
const RE_ETIQUETTE = /^\s*\**\s*(options?|choix|choices?|possibilit[ée]s|possibilities|propositions?|proposals?)\s*\**\s*:?\s*\**\s*$/i;
const RE_OPTION = /^\s*(?:[-*•]|\d+[.)]|\(?[A-Za-z][.)])\s+(\S.*?)\s*$/;
// Le rapport annonce-t-il une décision ? Le titre ou une ligne « Décision requise » seule ; pas une phrase qui cite l'expression.
export const demandeDecision = rapport => RE_TITRE.test(String(rapport || '')) || /^[ \t]*\**d[ée]cision (?:requise|required)\**[ \t]*:?[ \t]*$/im.test(String(rapport || ''));

// Un autre bloc du rapport de l'agent (« Rapport : », « Fichiers modifiés : ») : la question s'arrête là, ses puces ne sont pas des options.
const RE_FIN = /^\s*\**\s*(rapport|report|r[ée]sum[ée]|summary|fichiers? modifi[ée]s?|files? (?:modified|changed)|commandes? lanc[ée]es?|commands? run|r[ée]sultats?|results?|v[ée]rifications?|checks?|verification)[^:\n]*:\s*\**\s*$/i;
export function lireQuestion(rapport) {
  const t = nettoyer(rapport), m = RE_TITRE.exec(t) || /d[ée]cision (?:requise|required)[ \t]*:?[ \t]*(.*)$/im.exec(t);
  const bloc = (m ? `${m[1]}\n${t.slice(m.index + m[0].length)}` : t).split(/^[ \t]*#{1,6}[ \t]/m)[0];
  const lignes = bloc.split(/\r?\n/), options = [], texte = [];
  let fin = lignes.length;
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    if (texte.some(x => x.trim()) && RE_FIN.test(l)) { fin = i; break; }
    if (RE_ETIQUETTE.test(l)) continue;
    const o = RE_OPTION.exec(l);
    if (o && texte.some(x => x.trim())) { options.push(o[1].replace(/\*\*/g, '').slice(0, 300)); continue; }
    if (options.length) { // la liste est commencée : une ligne vide suivie d'une autre option la prolonge, toute autre ligne vide la ferme
      if (!l.trim() && !RE_OPTION.test(lignes.slice(i + 1).find(x => x.trim()) || '')) { fin = i; break; }
      continue;
    }
    texte.push(l);
  }
  const garde = options.length >= 2 ? options.slice(0, 12) : [];
  const question = (options.length >= 2 ? texte : lignes.slice(0, fin).filter(l => !RE_ETIQUETTE.test(l))).join('\n').trim().slice(0, 2000);
  return { question: question || '(question not specified: see the agent output)', options: garde };
}

// « 2 », « B », ou le libellé exact d'une option : l'option ; sinon le texte tel quel.
export function resoudre(d, saisie) {
  const s = nettoyer(saisie).trim().slice(0, 4000), o = d.options || [];
  let i = -1;
  if (/^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= o.length) i = Number(s) - 1;
  else if (/^[A-Za-z]$/.test(s) && s.toUpperCase().charCodeAt(0) - 65 < o.length) i = s.toUpperCase().charCodeAt(0) - 65;
  else i = o.findIndex(x => x.toLowerCase() === s.toLowerCase());
  return i >= 0 ? { texte: `Option ${i + 1}: ${o[i]}`, option: i + 1, saisie: s } : { texte: s, option: null, saisie: s };
}

// ---------- la boîte ----------
export const lister = journal => lireJson(fichier(journal), vide()).decisions || [];
// Par identifiant, ou par préfixe s'il n'en désigne qu'une.
export function trouver(journal, id) {
  const l = lister(journal), s = String(id || ''), exacte = l.find(x => x.id === s);
  if (exacte || s.length < 2) return exacte || null;
  const p = l.filter(x => x.id.startsWith(s));
  return p.length === 1 ? p[0] : null;
}
// Une relance dont le processus est mort n'est plus une relance : la réponse attend d'être relancée.
export const effectif = d => d.statut === 'relance' && !(d.relance?.pid && vivant(d.relance.pid)) ? 'reponse' : d.statut;
export const enAttente = journal => lister(journal).filter(d => effectif(d) === 'attente');

// Modifie une décision ; fn reçoit l'entrée et renvoie false pour refuser (rien n'est écrit pour elle).
function modifier(journal, id, fn) {
  let r = null;
  modifierJson(fichier(journal), vide(), inbox => { const d = (inbox.decisions || []).find(x => x.id === id); if (d && fn(d) !== false) r = { ...d }; });
  return r;
}
export const marquer = (journal, id, patch) => modifier(journal, id, d => { Object.assign(d, patch); });
// Prend la relance d'une décision répondue ; null si elle n'est plus à relancer (close, relance vivante, introuvable) : deux relances ne partent jamais.
export const reserver = (journal, id, relance) => modifier(journal, id, d => {
  if (effectif(d) !== 'reponse') return false;
  d.statut = 'relance'; d.relance = relance;
});
// Enregistre la réponse d'une décision en attente ; null si elle ne l'est plus (déjà répondue, close, introuvable).
export const repondre = (journal, id, reponse) => modifier(journal, id, d => {
  if (d.statut !== 'attente') return false;
  d.statut = 'reponse'; d.reponse = reponse;
});
export function clore(journal, id, raison = 'manuel') {
  const d = modifier(journal, id, x => { if (x.statut === 'close') return false; x.statut = 'close'; x.clos = { quand: new Date().toISOString(), raison }; });
  if (d?.tache) majTache(journal, d.tache, { statut: 'fini', code: 3, decision: d.id });
  return d;
}

// Tâche de la file liée à une décision (journal/file/<id>.json).
export function majTache(journal, id, patch) {
  if (!id) return;
  const f = path.join(journal, 'file', `${id}.json`), t = lireJson(f, null);
  if (t) ecrireJson(f, { ...t, ...patch });
}

// Le brief de la relance : la réponse d'abord (l'agent la lit en premier, le brief d'origine lui dit encore de poser sa question),
// puis le brief d'origine.
export function texteBrief(journal, d) {
  const origine = (() => { try { return fs.readFileSync(path.join(dossierBriefs(journal), `${d.id}.brief.md`), 'utf8'); } catch { return ''; } })();
  return `## Decision made: answer to your question\nYou stopped to ask this question.\nQuestion: ${d.question}\nAnswer: ${d.reponse?.texte ?? ''}\nResume the work with this answer: do not ask the question again and do not redo what is already done.\n\n## Original brief (the question above is now settled there)\n${origine}\n`;
}
export const fichierBrief = (journal, id, suffixe) => path.join(dossierBriefs(journal), `${id}.${suffixe}.md`);

// Sessions de l'agent : commande de listage du travailleur (reprise.session), JSON [{ id, directory, updated }] ;
// la plus récente du dossier de travail. null si la CLI ne sait pas lister ses sessions.
async function trouverSession(ctx, w, dossier) {
  const f = `${ctx.fichierJournal('session')}.txt`;
  try {
    if (await ctx.executer([w.cmd, ...w.reprise.session].map(ctx.q).join(' '), dossier, 30, f) !== 0) return null;
    const j = JSON.parse(ctx.lire(f)), mien = norm(dossier);
    const date = x => Number(x.updated ?? x.time?.updated ?? 0);
    const l = (Array.isArray(j) ? j : j.sessions || []).filter(x => x && x.id && x.directory && norm(x.directory) === mien).sort((a, b) => date(b) - date(a));
    const id = l[0] && String(l[0].id);
    return sessionValide(id) ? id : null;
  } catch { return null; } finally { fs.rmSync(f, { force: true }); }
}

// Entrée prête, depuis agir ou meilleur. Dans un enfant de `meilleur` (NISSYA_DECISION_VERS), elle est seulement transmise au parent :
// ses agents travaillent dans des worktrees qui disparaissent, la décision porte sur le dépôt.
export async function creer(ctx, { cmd, travailleur, dans, opts = {}, rapport, sortie }) {
  const { cfg } = ctx, w = cfg.workers[travailleur] || {}, dossier = path.resolve(dans || opts.dans || '.');
  const { question, options } = lireQuestion(rapport);
  const e = { id: '', cree: new Date().toISOString(), statut: 'attente', cmd, tache: process.env.NISSYA_TACHE || null, suite_de: process.env.NISSYA_SUITE_DE || null,
    travailleur, question, options, dossier, opts: { ...Object.fromEntries(GARDES.filter(k => opts[k] !== undefined).map(k => [k, opts[k]])), dans: dossier },
    session: null, sortie: sortie || null, reponse: null, relance: null };
  if (process.env.NISSYA_DECISION_VERS) { ecrireJson(process.env.NISSYA_DECISION_VERS, { ...e, brief: opts.brief ? path.resolve(opts.brief) : null }); return e; }
  if (cmd === 'agir' && w.reprise?.session) e.session = await trouverSession(ctx, w, dossier);
  return enregistrer(ctx, e, opts.brief);
}

// Écrit l'entrée dans la boîte (avec une copie du brief), lie la tâche de la file, prévient l'utilisateur.
export async function enregistrer(ctx, e, brief) {
  const { JOURNAL, log, cfg } = ctx, jours = cfg.journal_jours ?? 30;
  let attente = 0;
  modifierJson(fichier(JOURNAL), vide(), inbox => {
    inbox.decisions ||= [];
    do e.id = `d${(Math.random().toString(36) + '00000').slice(2, 7)}`; while (inbox.decisions.some(x => x.id === e.id));
    inbox.decisions.push(e);
    if (jours > 0) { // les décisions closes de plus de journal_jours jours disparaissent avec leur brief
      const limite = Date.now() - jours * 864e5;
      inbox.decisions = inbox.decisions.filter(x => {
        const vieille = x.statut === 'close' && Date.parse(x.relance?.fin || x.clos?.quand || x.cree) < limite;
        if (vieille) for (const s of ['brief', 'relance']) fs.rmSync(fichierBrief(JOURNAL, x.id, s), { force: true });
        return !vieille;
      });
    }
    attente = inbox.decisions.filter(x => x.statut === 'attente').length;
  });
  try { if (brief && fs.existsSync(brief)) { fs.mkdirSync(dossierBriefs(JOURNAL), { recursive: true }); fs.copyFileSync(brief, fichierBrief(JOURNAL, e.id, 'brief')); } } catch {}
  majTache(JOURNAL, e.tache, { statut: 'decision', decision: e.id });
  log(`decision required ${e.id}: ${e.question.split('\n')[0].slice(0, 120)}${e.options.length ? ` (${e.options.length} options)` : ''}`);
  log(`to answer: node nissya.mjs answer ${e.id} <choice|text>   (list: node nissya.mjs decisions)`);
  await escalader(ctx, attente);
  return e;
}
