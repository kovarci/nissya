// Fichiers JSON partagés entre processus (pause, décisions, tâches) : écriture atomique et verrou.
import fs from 'node:fs';
import path from 'node:path';

const dormir = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function lireJson(f, defaut) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return defaut; }
}

// Écrit dans un fichier voisin puis renomme : un lecteur voit l'ancien contenu ou le nouveau, jamais un fichier tronqué.
export function ecrireJson(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, f); return; } catch (e) {
      if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { fs.rmSync(tmp, { force: true }); throw e; }
      dormir(25); // Windows : le fichier est lu au même instant par un autre processus
    }
  }
}

// Lecture, modification et écriture exclusives : `fn(donnees)` modifie en place (ou renvoie le nouveau contenu).
// Le verrou est un fichier créé en exclusivité ; au-delà de 10 s il est tenu pour périmé (son processus est mort).
export function modifierJson(f, defaut, fn) {
  const verrou = `${f}.verrou`;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  for (;;) {
    try { fs.writeFileSync(verrou, String(process.pid), { flag: 'wx' }); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let age = 0; try { age = Date.now() - fs.statSync(verrou).mtimeMs; } catch { continue; }
      if (age > 10000) fs.rmSync(verrou, { force: true }); else dormir(20);
    }
  }
  try {
    const d = lireJson(f, defaut), r = fn(d) ?? d;
    ecrireJson(f, r);
    return r;
  } finally { fs.rmSync(verrou, { force: true }); }
}
