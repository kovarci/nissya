// Calls in progress: one small file per running worker call in journal/en-cours/, removed when the call ends.
// The dashboard lists them; a file whose process is gone (crash, kill) or older than 6 h is ignored and deleted.
import fs from 'node:fs';
import path from 'node:path';

const MAX_MS = 6 * 3600e3;
const dossier = JOURNAL => path.join(JOURNAL, 'en-cours');

// Records the start of a call; returns the function that clears it (safe to call twice).
export function debut(JOURNAL, info) {
  const f = path.join(dossier(JOURNAL), `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
  try {
    fs.mkdirSync(dossier(JOURNAL), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ pid: process.pid, depuis: new Date().toISOString(), ...info }));
  } catch { return () => {}; }
  return () => { try { fs.rmSync(f, { force: true }); } catch {} };
}

const vivant = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

export function lister(JOURNAL) {
  let noms = [];
  try { noms = fs.readdirSync(dossier(JOURNAL)).filter(n => n.endsWith('.json')); } catch { return []; }
  const r = [];
  for (const n of noms) {
    const f = path.join(dossier(JOURNAL), n);
    let o = null; try { o = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
    const t = o && Date.parse(o.depuis);
    if (!o || !Number.isInteger(o.pid) || isNaN(t) || Date.now() - t > MAX_MS || !vivant(o.pid)) { try { fs.rmSync(f, { force: true }); } catch {} continue; }
    r.push({ travailleur: String(o.travailleur || ''), modele: o.modele ? String(o.modele) : null, cmd: String(o.cmd || ''), depuis: o.depuis });
  }
  return r.sort((a, b) => a.depuis < b.depuis ? -1 : 1);
}
