// Escalade d'une décision en attente : notification de bureau, POST ntfy, fenêtre de terminal (reveiller).
// Aucun texte de décision ne sort de la machine : les messages ne contiennent que le nombre de décisions.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ecrireJson, lireJson } from './stockage.mjs';

// Windows : notification « toast » par PowerShell, sans module ; à défaut, bulle de la zone de notification.
// Le texte passe par l'environnement : rien d'autre que ce script n'est interprété.
const PS_NOTIF = `
$ErrorActionPreference = 'Stop'
$titre = $env:NISSYA_TITRE; $texte = $env:NISSYA_TEXTE
try {
  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text/><text/></binding></visual></toast>')
  $t = $xml.GetElementsByTagName('text')
  $t.Item(0).InnerText = $titre
  $t.Item(1).InnerText = $texte
  $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
} catch {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $n = New-Object System.Windows.Forms.NotifyIcon
  $n.Icon = [System.Drawing.SystemIcons]::Information
  $n.Visible = $true
  $n.ShowBalloonTip(10000, $titre, $texte, [System.Windows.Forms.ToolTipIcon]::Info)
  Start-Sleep -Seconds 11
  $n.Dispose()
}
`;

// Commande de notification de la plateforme : { cmd, args } ; titre et texte dans l'environnement, jamais sur la ligne de commande.
export function commandeNotif(plateforme) {
  if (plateforme === 'win32') return { cmd: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(PS_NOTIF, 'utf16le').toString('base64')] };
  if (plateforme === 'darwin') return { cmd: 'osascript', args: ['-e', 'display notification (system attribute "NISSYA_TEXTE") with title (system attribute "NISSYA_TITRE")'] };
  return { cmd: 'notify-send', args: ['--', 'nissya', 'décision en attente'], sansEnv: true };
}

// NISSYA_NOTIF_FICHIER : les notifications y sont écrites au lieu d'être affichées (essais).
export function notifierBureau(titre, texte) {
  if (process.env.NISSYA_NOTIF_FICHIER) { fs.appendFileSync(process.env.NISSYA_NOTIF_FICHIER, JSON.stringify({ titre, texte }) + '\n'); return true; }
  const c = commandeNotif(process.platform);
  const args = c.sansEnv ? ['--', titre, texte] : c.args;
  try {
    const p = spawn(c.cmd, args, { stdio: 'ignore', detached: true, windowsHide: true, env: { ...process.env, NISSYA_TITRE: titre, NISSYA_TEXTE: texte } });
    p.on('error', () => {}); p.unref();
    return true;
  } catch { return false; }
}

// ntfy : un POST de texte brut vers <serveur>/<sujet>. Le sujet fait office de mot de passe : de préférence dans .env (NTFY_SUJET).
export async function pousser(cfg, texte) {
  const sujet = cfg.ntfy_sujet || process.env.NTFY_SUJET;
  if (!sujet) return { envoye: false, raison: 'sujet absent' };
  const base = String(cfg.ntfy_serveur || process.env.NTFY_SERVEUR || 'https://ntfy.sh').replace(/\/$/, '');
  const clic = cfg.ntfy_clic || process.env.NTFY_CLIC;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch(`${base}/${encodeURIComponent(sujet)}`, { method: 'POST', body: texte, signal: ac.signal,
      headers: { Title: 'nissya', Priority: 'high', Tags: 'warning', ...(clic ? { Click: clic } : {}) } });
    return r.ok ? { envoye: true } : { envoye: false, raison: `HTTP ${r.status}` };
  } catch (e) { return { envoye: false, raison: e.name === 'AbortError' ? 'délai dépassé' : String(e.cause?.code || e.message) }; } finally { clearTimeout(t); }
}

// À la création d'une décision : une notification de bureau et un POST ntfy, au plus un par `notif_espacement_s` (60 s) :
// une file de tâches qui pose dix questions d'affilée ne sonne qu'une fois.
export async function escalader(ctx, enAttente) {
  const { cfg, JOURNAL, log } = ctx, f = path.join(JOURNAL, 'notif.json');
  if (Date.now() - (lireJson(f, {}).quand || 0) < (cfg.notif_espacement_s ?? 60) * 1000) return { sautee: true };
  ecrireJson(f, { quand: Date.now() });
  const texte = `${enAttente} décision${enAttente > 1 ? 's' : ''} en attente`;
  const bureau = cfg.notif_bureau === false ? false : notifierBureau('nissya', texte);
  const push = await pousser(cfg, texte);
  if (!push.envoye && push.raison !== 'sujet absent') log(`ntfy : échec (${push.raison})`);
  return { bureau, ntfy: push.envoye };
}

// ---------- reveiller : une fenêtre de terminal avec la commande du chef et un prompt lu dans un fichier ----------
const SECRETS = ['TABLEAU_JETON', 'NTFY_SUJET'];
const sq = s => `'${String(s).replace(/'/g, "'\\''")}'`;
const TERMINAUX = [['x-terminal-emulator', ['-e']], ['gnome-terminal', ['--']], ['konsole', ['-e']], ['xfce4-terminal', ['-e']], ['xterm', ['-e']]];

// Le prompt est lu dans un fichier : aucun texte venu d'un agent n'est jamais dans une ligne de commande.
export function specTerminal(plateforme, { commande, fichier, cwd, script }) {
  if (plateforme === 'win32') {
    // Une commande .cmd (installation npm) passe par cmd.exe : le prompt y serait coupé au premier saut de ligne et ses %VARIABLE% développées.
    // Le prompt tient donc sur une ligne et ses « % » deviennent « ％ » (codes 37 et 0xFF05 : aucun « % » sur cette ligne de commande).
    const prompt = `((Get-Content -Raw -Encoding UTF8 '${fichier.replace(/'/g, "''")}') -replace '\\s*\\r?\\n\\s*', ' / ' -replace [char]37, [char]0xFF05)`;
    return { cmd: 'cmd.exe', args: ['/c', 'start', '', 'powershell.exe', '-NoExit', '-NoProfile', '-Command', `${commande} ${prompt}`] };
  }
  const ligne = `cd ${sq(cwd)} && ${commande} "$(cat ${sq(fichier)})"`;
  if (plateforme === 'darwin') return { cmd: 'open', args: ['-a', 'Terminal', script], script: { chemin: script, contenu: `#!/bin/bash\n${ligne}\n` } };
  const t = TERMINAUX.find(([n]) => spawnSync('which', [n], { stdio: 'ignore' }).status === 0) || TERMINAUX[0];
  return { cmd: t[0], args: [...t[1], 'bash', '-lc', `${ligne}; exec bash`] };
}

// NISSYA_REVEIL_FICHIER : la commande est écrite dans ce fichier au lieu d'ouvrir une fenêtre (essais).
export function ouvrirTerminal(opts) {
  const spec = specTerminal(process.platform, opts);
  if (process.env.NISSYA_REVEIL_FICHIER) { fs.appendFileSync(process.env.NISSYA_REVEIL_FICHIER, JSON.stringify(spec) + '\n'); return { ok: true }; }
  try {
    if (spec.script) { fs.writeFileSync(spec.script.chemin, spec.script.contenu); fs.chmodSync(spec.script.chemin, 0o755); }
    // Le jeton du tableau et le sujet ntfy n'ont rien à faire dans l'environnement de l'agent de pilotage.
    const env = { ...process.env }; for (const k of SECRETS) delete env[k];
    const p = spawn(spec.cmd, spec.args, { cwd: opts.cwd, env, stdio: 'ignore', detached: true, windowsHide: false });
    p.on('error', () => {}); p.unref();
    return { ok: true };
  } catch (e) { return { ok: false, erreur: e.message }; }
}
