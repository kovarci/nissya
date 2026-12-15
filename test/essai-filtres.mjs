// Essais des filtres de `lancer` et du compacteur JSON : node test/essai-filtres.mjs
// Aucun modèle : sorties réelles anonymisées dans test/fixtures/filtres (voir test/mesure-filtres.mjs), formats documentés des autres outils,
// puis `lancer` pour de bon (code de sortie, sortie complète au journal, --brut) et `texte --fichier` contre un faux serveur local.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliquer, famille, filtrer, lignesDe } from '../lib/filtres.mjs';
import { compacter } from '../lib/json.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), NISSYA = path.join(ICI, '..', 'nissya.mjs'), FIX = path.join(ICI, 'fixtures', 'filtres');
const index = JSON.parse(fs.readFileSync(path.join(FIX, 'index.json'), 'utf8'));
const brut = nom => fs.readFileSync(path.join(FIX, nom + (index[nom].json ? (nom.endsWith('journal') ? '.jsonl' : '.json') : '.txt')), 'utf8');
let echecs = 0;
const verifie = (nom, cond, out) => { console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${nom}`); if (!cond) { echecs++; console.log(out); } };
const t4 = s => Math.ceil(s.length / 4);
// Filtre appliqué comme le fait lancer : famille de la commande enregistrée avec la fixture.
const filtre = nom => { const b = brut(nom), r = appliquer(famille(index[nom].commande), b); return { b, r, t: r ? r.lignes.join('\n') : '' }; };
const gain = nom => { const { b, t } = filtre(nom); return 1 - t4(t) / t4(b); };
const contient = (t, liste) => liste.filter(x => !t.includes(x));

// ---------- famille d'une commande ----------
const FAM = [['npm test', 'testeur'], ['npm run test:unit', 'testeur'], ['yarn test', 'testeur'], ['pytest -q', 'testeur'], ['python -m pytest -v', 'testeur'], ['cargo test', 'testeur'], ['cd app && cargo test --lib', 'testeur'],
  ['go test ./...', 'testeur'], ['node --test', 'testeur'], ['node test/essai.mjs', 'testeur'], ['npx jest --ci', 'testeur'], ['dotnet test', 'testeur'],
  ['npm run build', 'build'], ['tsc --noEmit', 'build'], ['npx eslint .', 'build'], ['cargo build --release', 'build'], ['cargo clippy', 'build'], ['make', 'build'], ['mvn -q package', 'build'], ['dotnet build', 'build'],
  ['npm install', 'installation'], ['npm ci', 'installation'], ['pip install -r requirements.txt', 'installation'], ['python -m pip install x', 'installation'], ['cargo install ripgrep', 'installation'], ['uv sync', 'installation'],
  ['git status', 'git-status'], ['git -C src status -sb', 'git-status'], ['git diff --cached', 'git-diff'], ['git log --oneline -20', 'git-log'], ['git ls-files', 'listing'],
  ['ls -la', 'listing'], ['dir /s /b', 'listing'], ['tree /F', 'listing'], ['find . -name "*.js"', 'listing'],
  ['git commit -m x', null], ['git push', null], ['echo bonjour', null], ['npm start', null], ['node serveur.mjs', null], ['node C:\\projet\\nissya-essai-x\\sortie.mjs', null], ['rm -rf x', null], ['', null]];
const faux = FAM.filter(([c, f]) => famille(c) !== f);
verifie(`famille : ${FAM.length} commandes classées comme prévu`, faux.length === 0, faux.map(([c, f]) => `${c} : ${famille(c)} au lieu de ${f}`).join('\n'));

// ---------- sorties réelles : aucune erreur perdue, gain mesuré ----------
let f = filtre('essai-nissya-echec'), ech = f.b.split(/\r?\n/).filter(l => /^ÉCHEC|^\d+ échec\(s\)/.test(l));
verifie('suite d\'essais en échec : chaque ligne ÉCHEC et chaque total d\'échecs conservés, 80 % de moins', ech.length >= 10 && contient(f.t, ech).length === 0 && gain('essai-nissya-echec') > 0.8, contient(f.t, ech).join('\n') + '\n' + f.t.slice(0, 600));
f = filtre('essai-nissya-ok');
verifie('suite d\'essais réussie : la conclusion reste, 95 % de moins', f.t.includes('tout est vert') && gain('essai-nissya-ok') > 0.95 && f.r.omises > 300, f.t);
f = filtre('npm-test-echec');
const feuilles = [], L = f.b.split(/\r?\n/);
L.forEach((l, i) => { const m = /^\s*not ok \d+ - (.+)$/.exec(l); if (m && L.slice(i + 1, i + 14).some(x => /failureType: 'testCodeFailure'/.test(x))) feuilles.push(m[1]); });
verifie('node --test (TAP) : chaque test en échec nommé avec sa suite, le total gardé, aucune réussite', feuilles.length === 6 && contient(f.t, feuilles).length === 0 && /^# fail 6$/m.test(f.t) && !/^\s*ok \d+/m.test(f.t) && feuilles.every(n => new RegExp(`✖ .* › ${n}\\n`).test(f.t + '\n')) && gain('npm-test-echec') > 0.85, `${feuilles}\n${f.t.slice(0, 800)}`);
for (const nom of ['pytest-echec', 'pytest-q', 'pytest-v']) {
  f = filtre(nom);
  const att = f.b.split(/\r?\n/).filter(l => /^FAILED |^=+ \d+ failed|^\d+ failed/.test(l));
  verifie(`pytest (${nom}) : chaque FAILED, le total, les blocs d'échec ; plus rien de la progression`, att.length >= 6 && contient(f.t, att).length === 0 && /test_dict/.test(f.t) && /ValueError/.test(f.t) && !/PASSED|\[\s*\d+%\]/.test(f.t), contient(f.t, att).join('\n') + '\n' + f.t.slice(0, 500));
}
verifie('pytest -v : 85 % de moins', gain('pytest-v') > 0.85, gain('pytest-v'));
f = filtre('cargo-test-echec');
verifie('cargo test : tests en échec, panique, total conservés ; avertissements regroupés', ['tests::t13', 'tests::t44', 'tests::t_parse', 'test result: FAILED. '].every(x => f.t.includes(x)) && !/\.\.\. ok/.test(f.t) && /\(x44\)/.test(f.t) && gain('cargo-test-echec') > 0.8, f.t.slice(0, 900));
f = filtre('cargo-build-erreurs');
verifie('cargo build en erreur : chaque code d\'erreur, chaque lieu d\'une erreur répétée, la conclusion', ['E0308', 'E0425', 'E0382', 'lib.rs:1:34', 'lib.rs:2:34', 'lib.rs:3:35', 'could not compile', 'inconnue'].every(x => f.t.includes(x)) && /mismatched types \(x3\)/.test(f.t), f.t);
f = filtre('cargo-build-avert');
verifie('cargo build : 44 avertissements du même genre en un groupe avec le compte et les lieux', /unused variable.* \(x44\)/.test(f.t) && /aussi : .*\(\+37\)/.test(f.t) && /generated 44 warnings/.test(f.t) && gain('cargo-build-avert') > 0.9, f.t);
f = filtre('pip-install');
verifie('pip install : « Requirement already satisfied » compté, jamais affiché', f.t === `${f.b.split(/\r?\n/).filter(x => /^Requirement already satisfied/.test(x)).length} paquet(s) déjà installé(s) (Requirement already satisfied)` && gain('pip-install') > 0.9, f.t);
f = filtre('git-status-long');
const entrees = f.b.split(/\r?\n/).filter(l => /^\t/.test(l)).length, montrees = f.r.lignes.filter(l => /^(?:[ MADRCUT?!]{2}) \S/.test(l)).length, plus = f.r.lignes.filter(l => /^… \+\d+ \(/.test(l)).reduce((s, l) => s + Number(/\+(\d+)/.exec(l)[1]), 0);
verifie('git status : branche et avance, chaque entrée affichée ou comptée, conseils de git retirés', /^## main\.\.\.origin\/main \[ahead 2\]/.test(f.t) && montrees + plus === entrees && !/use "git/.test(f.t) && /^D  LICENSE$/m.test(f.t) && /^\?\? brouillon\/$/m.test(f.t), `${entrees} ${montrees} ${plus}\n${f.t}`);
f = filtre('git-diff-recent');
const fich = [...f.b.matchAll(/^diff --git a\/(\S+) b\//gm)].map(m => m[1]), P = f.b.split(/\r?\n/).filter(l => /^\+(?!\+\+ )/.test(l)).length, M = f.b.split(/\r?\n/).filter(l => /^-(?!-- )/.test(l)).length;
verifie('git diff : chaque fichier nommé, totaux +/- exacts, 80 % de moins', fich.length >= 2 && contient(f.t, fich).length === 0 && f.t.startsWith(`${fich.length} fichier(s), +${P} -${M}\n`) && gain('git-diff-recent') > 0.8, `${fich}\n${f.t.slice(0, 200)}`);
f = filtre('git-diff-index');
verifie('git diff --cached : fichier supprimé et nouveaux fichiers signalés', /LICENSE .*supprimé/.test(f.t) && /autre\.mjs .*nouveau/.test(f.t) && /nouveau\.mjs .*nouveau/.test(f.t), f.t);
f = filtre('git-log-long');
const shas = [...f.b.matchAll(/^commit ([0-9a-f]{7})/gm)].map(m => m[1]);
verifie('git log : un commit par ligne, chaque hash et sujet conservés, 80 % de moins', shas.length === 40 && contient(f.t, shas).length === 0 && f.r.lignes.length === 40 && gain('git-log-long') > 0.8 && /^[0-9a-f]{7} \d{4}-\d\d-\d\d \S/.test(f.t), f.t.slice(0, 300));
f = filtre('git-log-stat');
verifie('git log --stat : le décompte de chaque commit tient sur sa ligne', /\[\d+ fichier\(s\) \+\d+ -\d+\]/.test(f.t) && f.r.lignes.length === 15, f.t);
f = filtre('find-tout');
verifie('find : arbre réduit à des comptes par dossier (lib/, test/), 90 % de moins', /^lib\/ \(10\)/m.test(f.t) && /^test\/ \(\d+\)/m.test(f.t) && /^\.git\/ \(\d+\)/m.test(f.t) && gain('find-tout') > 0.9, f.t.slice(0, 500));
f = filtre('tree');
verifie('tree : deux niveaux, le reste compté [+n]', /\[\+\d+\]/.test(f.t) && f.t.includes('lib') && f.t.includes('nissya.mjs'), f.t);
f = filtre('json-modeles');
let j = null; try { j = JSON.parse(f.t.split('\n').slice(1).join('\n')); } catch {}
verifie('JSON volumineux : reste du JSON valide, légende, éléments omis comptés, 80 % de moins', j !== null && f.r.famille === 'json' && f.t.startsWith('JSON compacté') && /… \d+ (éléments omis|lignes omises)/.test(f.t) && gain('json-modeles') > 0.8, f.t.slice(0, 400));
f = filtre('json-journal');
verifie('JSON lignes : lu comme un tableau, 60 % de moins', f.r?.famille === 'json' && /lignes JSON lues comme un tableau/.test(f.t) && gain('json-journal') > 0.6, f.t.slice(0, 300));
verifie('petite sortie : affichée telle quelle (aucun filtre)', appliquer('git-status', 'On branch main\nnothing to commit, working tree clean\n') === null && appliquer(null, 'bonjour\n') === null);
verifie('omises = lignes de la sortie moins lignes affichées', Object.keys(index).every(n => { const { b, r } = filtre(n); return !r || r.omises === Math.max(0, lignesDe(b).length - r.lignes.length) || r.famille === 'json'; }));

// ---------- formats documentés d'autres outils (sorties écrites à la main, d'après leur documentation) ----------
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));
let t = filtrer('build', [...rep(60, i => `   Compiling dep${i} v1.0.${i}`), "src/main.c:12:5: error: expected ';' before '}' token", '   12 |   return 1', '      |          ^', 'src/util.c:7:1: error: expected \';\' before \'}\' token', 'src/util.c:9:3: warning: unused variable \'x\' [-Wunused-variable]', 'LIGNE INCONNUE à garder', 'make: *** [all] Error 1'].join('\n')).lignes.join('\n');
verifie('gcc : erreur répétée en un groupe avec ses lieux, bruit retiré, ligne inconnue gardée', /expected ';' before '}' token \(x2\)/.test(t) && /aussi : src\/util\.c:7:1/.test(t) && !/Compiling/.test(t) && t.includes('LIGNE INCONNUE à garder') && t.includes('unused variable') && t.includes('Error 1'), t);
t = filtrer('build', rep(30, i => `src/a${i % 3}.ts(${i + 1},5): error TS2322: Type 'string' is not assignable to type 'number'.`).concat(['Found 30 errors in 3 files.']).join('\n')).lignes.join('\n');
verifie('tsc : 30 erreurs identiques en un groupe, le total gardé', /TS2322.*\(x30\)/.test(t) && t.includes('Found 30 errors in 3 files.') && t.split('\n').length < 6, t);
t = filtrer('build', ['/p/src/a.js', '  3:5  error  \'x\' is not defined  no-undef', '  9:1  error  \'y\' is not defined  no-undef', '  9:9  warning  Unexpected console statement  no-console', '', '/p/src/b.js', '  1:1  error  \'x\' is not defined  no-undef', '', '✖ 4 problems (3 errors, 1 warning)'].join('\n')).lignes.join('\n');
verifie('eslint : même règle regroupée avec son compte et ses lieux, résumé gardé', /error 'x' is not defined {2}no-undef \(x2\)/.test(t) && /aussi : \/p\/src\/b\.js:1:1/.test(t) && t.includes('✖ 4 problems'), t);
const trace = ['Traceback (most recent call last):', '  File "a.py", line 3, in <module>', '    f()', '  File "a.py", line 2, in f', '    raise ValueError("x")', 'ValueError: x'];
t = filtrer('testeur', [...trace, 'autre', ...trace, ...rep(40, i => `ok ${i}`)].join('\n')).lignes.join('\n');
verifie('trace Python répétée : une seule fois, avec son compte', /ValueError: x/.test(t) && (t.match(/Traceback/g) || []).length === 1 && /\(x2\)/.test(t), t);
t = filtrer('installation', ['npm warn deprecated a@1: x', 'npm warn deprecated a@1: x', 'npm error code ERESOLVE', 'npm error Could not resolve dependency', '', 'added 5 packages in 2s'].join('\n')).lignes.join('\n');
verifie('npm install : avertissement répété compté, erreurs et ligne finale gardées', /npm warn deprecated a@1: x \(x2\)/.test(t) && t.includes('npm error code ERESOLVE') && t.includes('added 5 packages in 2s'), t);
t = filtrer('build', [...rep(100, i => `src/f${i}.rs:${i}:1: error[E${1000 + i}]: erreur distincte ${i}`)].join('\n')).lignes.join('\n');
verifie('beaucoup d\'erreurs distinctes : les 38 premières affichées, le reste compté (voir le fichier)', /… 62 autre\(s\) groupe\(s\) d'erreurs/.test(t) && t.includes('erreur distincte 0') && t.includes('erreur distincte 37'), t.split('\n').length);
t = filtrer('testeur', ['\x1b[32m✔ ok un\x1b[0m', '\x1b[31m✖ échec deux\x1b[0m', '  Error: boum', 'Tests: 1 failed, 1 passed'].join('\n')).lignes.join('\n');
verifie('codes ANSI retirés, échec conservé, réussite retirée', !t.includes('\x1b') && t.includes('✖ échec deux') && t.includes('Error: boum') && !t.includes('ok un'), t);
t = filtrer('testeur', [...rep(40, i => `ok  \texample.com/app/internal/p${i}\t0.${100 + i}s`), '=== RUN   TestParseConfig', '--- FAIL: TestParseConfig (0.00s)', '    config_test.go:42: got port 0, want 8080', '    --- FAIL: TestLoad/missing_file (0.00s)', '        config_test.go:71: unexpected error: open missing.toml', 'FAIL', 'FAIL\texample.com/app/internal/config\t0.015s', '?   \texample.com/app/cmd/app\t[no test files]', ...rep(20, i => `ok  \texample.com/app/pkg/q${i}\t(cached)`), 'FAIL'].join('\n')).lignes.join('\n');
verifie('go test : échecs, leurs messages et le paquet en échec gardés ; paquets réussis et sans essais retirés', ['--- FAIL: TestParseConfig', 'config_test.go:42: got port 0, want 8080', 'TestLoad/missing_file', 'config_test.go:71', 'FAIL\texample.com/app/internal/config'].every(x => t.includes(x)) && !/^ok\s|no test files|=== RUN/m.test(t) && t.split('\n').length < 9, t);
t = filtrer('testeur', ['# example.com/app/internal/config', 'internal/config/config.go:12:2: undefined: yaml', 'FAIL\texample.com/app/internal/config [build failed]', ...rep(40, i => `ok  \texample.com/app/internal/p${i}\t0.${100 + i}s`), 'FAIL'].join('\n')).lignes.join('\n');
verifie('go test : erreur de compilation et paquet « build failed » gardés', t.includes('config.go:12:2: undefined: yaml') && t.includes('[build failed]') && t.split('\n').length < 6, t);
t = filtrer('testeur', ['  Determining projects to restore...', '  All projects are up-to-date for restore.', '  App.Tests -> /src/App.Tests/bin/Debug/net8.0/App.Tests.dll', 'Test run for /src/App.Tests/bin/Debug/net8.0/App.Tests.dll (.NETCoreApp,Version=v8.0)', 'Microsoft (R) Test Execution Command Line Tool Version 17.8.0 (x64)', 'Copyright (c) Microsoft Corporation.  All rights reserved.', '', 'Starting test execution, please wait...', 'A total of 1 test files matched the specified pattern.', ...rep(120, i => `  Passed App.Tests.CacheTests.Cas${i} [${i % 9} ms]`), '  Failed App.Tests.ParserTests.Parse_Empty_Throws [12 ms]', '  Error Message:', '   Assert.Throws() Failure: No exception was thrown', '  Stack Trace:', '     at App.Tests.ParserTests.Parse_Empty_Throws() in /src/App.Tests/ParserTests.cs:line 27', '', 'Failed!  - Failed:     1, Passed:   120, Skipped:     0, Total:   121, Duration: 1 s - App.Tests.dll (net8.0)'].join('\n')).lignes.join('\n');
verifie('dotnet test : essai en échec, message, trace et total gardés ; bannières et réussites retirées', ['Failed App.Tests.ParserTests.Parse_Empty_Throws', 'No exception was thrown', 'ParserTests.cs:line 27', 'Failed:     1, Passed:   120'].every(x => t.includes(x)) && !/Passed App|Microsoft \(R\)|Test run for|\.dll$/m.test(t) && t.split('\n').length < 9, t);
const cs = ["/src/App/Program.cs(12,17): error CS0103: The name 'foo' does not exist in the current context [/src/App/App.csproj]", "/src/App/Util.cs(4,9): warning CS0168: The variable 'e' is declared but never used [/src/App/App.csproj]", "/src/App/Other.cs(8,3): error CS0103: The name 'foo' does not exist in the current context [/src/App/App.csproj]"];
t = filtrer('build', ['MSBuild version 17.8.3+195e7f5a3 for .NET', '  Determining projects to restore...', ...rep(12, i => `  Lib${i} -> /src/Lib${i}/bin/Debug/net8.0/Lib${i}.dll`), ...cs, '', 'Build FAILED.', '', ...cs, '    1 Warning(s)', '    2 Error(s)', '', 'Time Elapsed 00:00:04.21'].join('\n')).lignes.join('\n');
verifie('dotnet build : erreurs redites dans le résumé comptées une fois, sorties de projet retirées', /CS0103.*\(x2\)/.test(t) && /aussi : \/src\/App\/Other\.cs\(8,3\)$/m.test(t) && t.includes('CS0168') && !/CS0168.*\(x/.test(t) && t.includes('Build FAILED.') && !/Lib\d+ ->|MSBuild version/.test(t), t);
t = filtrer('testeur', ['[INFO] Scanning for projects...', '[INFO]', ...rep(30, i => `[INFO] Downloading from central: https://repo.maven.apache.org/maven2/x/y${i}.pom`), '[INFO]  T E S T S', '[INFO] Running com.example.ParserTest', '[ERROR] Tests run: 3, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 0.045 s <<< FAILURE! -- in com.example.ParserTest', '[ERROR] com.example.ParserTest.parsesEmpty -- Time elapsed: 0.004 s <<< FAILURE!', 'org.opentest4j.AssertionFailedError: expected: <0> but was: <1>', '\tat com.example.ParserTest.parsesEmpty(ParserTest.java:27)', ...rep(20, i => [`[INFO] Running com.example.Cas${i}Test`, `[INFO] Tests run: 12, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.1 s -- in com.example.Cas${i}Test`]).flat(), '[INFO]', '[INFO] Results:', '[INFO]', '[ERROR] Failures:', '[ERROR]   ParserTest.parsesEmpty:27 expected: <0> but was: <1>', '[INFO]', '[ERROR] Tests run: 243, Failures: 1, Errors: 0, Skipped: 0', '[INFO]', '[INFO] BUILD FAILURE', '[INFO] Total time:  3.456 s', '[ERROR] Failed to execute goal org.apache.maven.plugins:maven-surefire-plugin:3.2.5:test (default-test) on project app: There are test failures.', '[ERROR]', '[ERROR] -> [Help 1]', '[ERROR]', '[ERROR] To see the full stack trace of the errors, re-run Maven with the -e switch.', '[ERROR] Re-run Maven using the -X switch to enable full debug logging.'].join('\n')).lignes.join('\n');
verifie('mvn test : essai en échec, assertion, totaux et BUILD FAILURE gardés ; [INFO], lignes vides et conseils de fin retirés', ['ParserTest.parsesEmpty -- Time elapsed', 'AssertionFailedError: expected: <0> but was: <1>', 'ParserTest.java:27', 'Tests run: 243, Failures: 1', 'BUILD FAILURE', 'There are test failures.'].every(x => t.includes(x)) && !/Downloading|Cas\d+Test|^\[(?:INFO|ERROR)\]$|Help 1|Re-run Maven/m.test(t) && t.split('\n').length < 14, t);
t = filtrer('build', ['[INFO] Scanning for projects...', '[INFO] Compiling 42 source files to /src/app/target/classes', '[ERROR] COMPILATION ERROR :', '[ERROR] /src/app/src/main/java/com/example/Parser.java:[27,17] cannot find symbol', '  symbol:   variable foo', '  location: class com.example.Parser', '[INFO] 1 error', '[INFO] BUILD FAILURE', '[ERROR] Failed to execute goal org.apache.maven.plugins:maven-compiler-plugin:3.11.0:compile (default-compile) on project app: Compilation failure'].join('\n')).lignes.join('\n');
verifie('mvn compile : erreur, symbole et lieu gardés', ['Parser.java:[27,17] cannot find symbol', 'symbol:   variable foo', 'BUILD FAILURE', 'Compilation failure'].every(x => t.includes(x)) && !/Scanning|Compiling 42/.test(t), t);
verifie('sortie vide ou format inconnu : null, l\'affichage par défaut reste', filtrer('git-status', 'rien de git ici\n') === null && filtrer('git-diff', 'texte\n') === null && filtrer('testeur', '') === null);
// Lignes d'erreur que les filtres cachaient : progression qui annonce un échec, messages de git, ls, find, pytest.
t = filtrer('installation', ['Collecting monpaquet', ...rep(20, i => `  Downloading p${i}-1.0.tar.gz (12 kB)`), '  Building wheel for autre (pyproject.toml) ... done', '  Building wheel for monpaquet (pyproject.toml) ... error', '  error: subprocess-exited-with-error', '  Getting requirements to build wheel ... error', '  Preparing metadata (setup.py) ... failed', 'Failed to build monpaquet', ...rep(25, i => `Requirement already satisfied: r${i} in /venv`)].join('\n')).lignes.join('\n');
verifie('installation : une ligne de progression qui annonce une erreur reste (pip « Building wheel … error »)', ['Building wheel for monpaquet (pyproject.toml) ... error', 'Getting requirements to build wheel ... error', 'Preparing metadata (setup.py) ... failed'].every(x => t.includes(x)) && !/Building wheel for autre|Downloading/.test(t), t);
t = filtrer('build', ['[INFO] Tests run: 12, Failures: 0, Errors: 0, Skipped: 0', ...rep(60, i => `   Compiling c${i} v0.1.0`), '   Compiling cassé v0.1.0 failed: could not run build script'].join('\n')).lignes.join('\n');
verifie('build : « Compiling … failed » reste, « Errors: 0 » reste du bruit', t.includes('Compiling cassé v0.1.0 failed') && !/Compiling c\d|Errors: 0/.test(t), t);
const statusLong = ['On branch main', "warning: could not open directory 'priv/': Permission denied", 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)', ...rep(30, i => `\tmodified:   f${i}.txt`), '', 'no changes added to commit (use "git add" and/or "git commit -a")'];
t = filtrer('git-status', statusLong.join('\n')).lignes.join('\n');
verifie('git status : un avertissement de git reste (forme longue)', t.includes("warning: could not open directory 'priv/': Permission denied") && /^ M f0\.txt$/m.test(t), t);
t = filtrer('git-status', ['## main', ...rep(30, i => ` M f${i}.txt`), "error: could not open 'x': Permission denied"].join('\n'))?.lignes.join('\n') ?? '';
verifie('git status -sb : une erreur de git reste, la forme courte aussi', t.includes("error: could not open 'x': Permission denied") && /^## main$/m.test(t) && /^ M f0\.txt$/m.test(t), t);
const unDiff = n => [`diff --git a/f${n}.txt b/f${n}.txt`, 'index 1..2 100644', `--- a/f${n}.txt`, `+++ b/f${n}.txt`, '@@ -1,2 +1,2 @@', '-a', '+b', ' c'];
t = filtrer('git-diff', [...rep(5, i => `warning: in the working copy of 'f${i}.txt', LF will be replaced by CRLF the next time Git touches it`), ...rep(20, unDiff).flat(), "error: unable to read sha1 file of 'g.bin'", '-error: ligne retirée'].join('\n')).lignes.join('\n');
verifie('git diff : avertissements de git regroupés avec leur compte, erreur de git gardée, ligne du diff inchangée', /warning: in the working copy of 'f0\.txt'.*\(x5/.test(t) && t.includes("error: unable to read sha1 file of 'g.bin'") && !/^error: ligne retirée/m.test(t), t);
t = filtrer('git-log', [...rep(45, i => [`commit ${String(i).padStart(7, '0')}abc`, 'Author: A <a@b>', 'Date:   Mon Jan 1 10:00:00 2026 +0100', '', `    sujet ${i}`, '']).flat(), 'fatal: bad object refs/heads/casse'].join('\n')).lignes.join('\n');
verifie('git log : une erreur de git reste', t.includes('fatal: bad object refs/heads/casse') && t.includes('sujet 0'), t);
t = filtrer('listing', [...rep(30, i => `./lib/sous/f${i}.mjs`), "find: './prive': Permission denied", "find: './autre/x': Permission denied"].join('\n')).lignes.join('\n');
verifie('find : les refus d\'accès restent, hors des comptes de fichiers', t.includes("find: './prive': Permission denied") && /\(x2/.test(t) && /lib\/sous\/ :|sous/.test(t), t);
t = filtrer('listing', ['total 64', ...rep(20, i => `-rw-r--r-- 1 u g ${i} Jan  1 10:00 f${i}.txt`), "ls: cannot access 'absent': No such file or directory"].join('\n')).lignes.join('\n');
verifie('ls -l : « cannot access » reste', t.includes("ls: cannot access 'absent': No such file or directory") && /20 fichier\(s\)/.test(t), t);
t = filtrer('testeur', ['============================= test session starts ==============================', 'platform linux -- Python 3.12', 'collected 0 items', 'INTERNALERROR> Traceback (most recent call last):', 'INTERNALERROR>   File "x.py", line 1', ...rep(30, i => `t${i}.py ........`), '============================ no tests ran in 0.01s =============================', 'ERROR: file or directory not found: tests/absent.py'].join('\n')).lignes.join('\n');
verifie('pytest : « ERROR: » après le résumé et INTERNALERROR> restent', t.includes('ERROR: file or directory not found: tests/absent.py') && t.includes('INTERNALERROR> Traceback') && !/t\d+\.py/.test(t), t);

// ---------- compacteur JSON ----------
const gros = JSON.stringify(rep(300, i => ({ id: i, nom: `élément ${i}`, tags: ['a', 'b'], etat: i % 2 ? 'ok' : 'ko' })));
let c = compacter(gros), cj = c && JSON.parse(c.texte);
verifie('JSON : tableau d\'objets en colonnes + lignes, tête et fin, nombre d\'éléments omis exact', cj && cj.colonnes.join() === 'id,nom,tags,etat' && cj.lignes.length === 7 && cj.lignes[4] === '… 294 lignes omises' && cj.lignes[0][1] === 'élément 0' && cj.lignes.at(-1)[0] === 299, c && c.texte.slice(0, 300));
c = compacter(JSON.stringify(rep(50, i => i % 5 ? 'a' : { x: 1 })));
verifie('JSON : éléments identiques dédoublonnés avec leur compte', c && /"×": ?40/.test(c.texte) && /"×": ?10/.test(c.texte), c?.texte);
c = compacter(JSON.stringify({ a: 'x'.repeat(5000), b: { c: [1, 2, 3] } })); cj = JSON.parse(c.texte);
verifie('JSON : chaîne très longue coupée avec son nombre de caractères, petit tableau gardé', cj.a.length < 200 && /\(\+4840 car\.\)$/.test(cj.a) && cj.b.c.join() === '1,2,3', c.texte.slice(0, 300));
verifie('JSON : non JSON, entier trop grand pour être réécrit sans perte, gain trop faible → null', compacter('pas du json') === null && compacter('{"id": 12345678901234567890}'.padEnd(5000, ' ')) === null && compacter('{"a": 1}') === null && compacter('[1, 2') === null);
verifie('JSON : la sortie compactée est du JSON valide pour chaque fixture JSON', ['json-modeles', 'json-journal'].every(n => { const r = compacter(brut(n)); try { JSON.parse(r.texte); return true; } catch { return false; } }));
c = compacter(JSON.stringify({ liste: rep(120, i => ({ k: i, profond: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } } })) }));
verifie('JSON : profondeur limitée, résultat plus court que l\'original', c && /\{… 1 clés\}/.test(c.texte) && c.texte.length < 1500, c?.texte.slice(0, 400));

// ---------- lancer pour de bon ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nissya-filtres-')), journalDir = path.join(tmp, 'journal');
const env = { ...process.env, NISSYA_CONFIG: path.join(tmp, 'cfg.json'), NISSYA_JOURNAL: journalDir };
let appelsBody = [];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { appelsBody.push(b); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: 'réponse factice' } }], usage: { prompt_tokens: 100, completion_tokens: 5 } })); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
fs.writeFileSync(path.join(tmp, 'cfg.json'), JSON.stringify({ routage: 'ordre', profils: { texte: ['f-t'], resumer: ['f-t'] }, workers: { 'f-t': { type: 'openai', base: `http://127.0.0.1:${srv.address().port}/v1`, modele: 'x', entraine: null } } }));
const lancer = (args, cwd = tmp) => new Promise(res => {
  const p = spawn(process.execPath, [NISSYA, ...args], { env, cwd }); p.stdin.end();
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => res({ code, out }));
});
const dernierJ = () => { const l = fs.readFileSync(path.join(journalDir, 'journal.jsonl'), 'utf8').trim().split('\n'); return JSON.parse(l.at(-1)); };
fs.writeFileSync(path.join(tmp, 'essai-sortie.mjs'), `for (let i = 0; i < 150; i++) console.log('OK   cas ' + i);\nconsole.log('ÉCHEC cas 77 : 3 attendu, 4 reçu');\nconsole.log('1 échec(s)');\nprocess.exit(3);\n`);
let r = await lancer(['lancer', '--', 'node', 'essai-sortie.mjs']);
const complet = /sortie complète : (.+)/.exec(r.out)?.[1].trim() || '';
verifie('lancer + testeur : code 3 gardé, échec affiché, réussites omises et comptées, sortie complète au journal', r.code === 3 && /^code 3, .*, 152 lignes, sortie complète : /.test(r.out) && r.out.includes('ÉCHEC cas 77 : 3 attendu, 4 reçu') && !r.out.includes('OK   cas 12') && /… 150 lignes omises \(filtre testeur\), voir /.test(r.out) && fs.readFileSync(complet, 'utf8').includes('OK   cas 12'), r.out);
const j1 = dernierJ();
verifie('lancer + testeur : journal avec la famille, le code et l\'économie', j1.cmd === 'lancer' && j1.famille === 'testeur' && j1.code === 3 && j1.economise > 400, JSON.stringify(j1));
r = await lancer(['lancer', '--brut', '--', 'node', 'essai-sortie.mjs']);
verifie('lancer --brut : sortie entière, code gardé, famille « brut », aucune économie', r.code === 3 && r.out.includes('OK   cas 12') && r.out.includes('OK   cas 149') && !/lignes omises/.test(r.out) && dernierJ().famille === 'brut' && dernierJ().economise === 0, r.out.slice(0, 300));
fs.writeFileSync(path.join(tmp, 'inconnue.mjs'), `for (let i = 0; i < 120; i++) console.log('ligne ' + i);\nconsole.log('ERREUR: boum');\nprocess.exit(2);\n`);
r = await lancer(['lancer', '--', 'node', 'inconnue.mjs']);
verifie('lancer sans famille : comportement d\'avant (erreurs, 15 dernières lignes), famille « autre »', r.code === 2 && /erreurs :\n121: ERREUR: boum/.test(r.out) && /15 dernières lignes :/.test(r.out) && !/\(filtre |lignes omises/.test(r.out) && dernierJ().famille === 'autre', r.out);
fs.writeFileSync(path.join(tmp, 'sortie-json.mjs'), `console.log(JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ id: i, nom: 'x' + i, tags: ['a', 'b'] }))));\n`);
r = await lancer(['lancer', '--', 'node', 'sortie-json.mjs']);
verifie('lancer + JSON : sortie compactée en colonnes, famille json, code 0', r.code === 0 && /^JSON compacté/m.test(r.out) && /"colonnes"/.test(r.out) && !r.out.includes('"x150"') && /\(filtre json : ~\d+ → ~\d+ jetons estimés, sortie complète : /.test(r.out) && dernierJ().famille === 'json' && dernierJ().economise > 1000, r.out.slice(0, 600));
r = await lancer(['lancer', '--brut', '--', 'node', 'sortie-json.mjs']);
verifie('lancer --brut + JSON : sortie entière', r.out.includes('"x150"') && !/colonnes/.test(r.out), r.out.slice(0, 200));
const depot = path.join(tmp, 'depot');
fs.mkdirSync(depot);
const git = (...a) => new Promise(res => { const p = spawn('git', ['-c', 'init.defaultBranch=main', ...a], { cwd: depot, env }); p.on('close', res); p.on('error', () => res(1)); });
if (await git('init', '-q') === 0) {
  for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(depot, `f${String(i).padStart(2, '0')}.txt`), `${i}\n`);
  r = await lancer(['lancer', '--', 'git', 'status'], depot);
  verifie('lancer + git status (anglais forcé) : entrées en forme courte, conseils retirés, famille git-status', r.code === 0 && /^## main/m.test(r.out) && /^\?\? f00\.txt$/m.test(r.out) && !/use "git add/.test(r.out) && /^… \+35 \(\?\?\)$/m.test(r.out) && dernierJ().famille === 'git-status', r.out.slice(0, 500));
  r = await lancer(['lancer', '--', 'git', 'status', '--porcelain'], depot);
  verifie('lancer + git status --porcelain : 60 entrées, forme courte plafonnée', r.code === 0 && /^… \+35 \(\?\?\)$/m.test(r.out), r.out.slice(0, 300));
} else console.log('SAUTÉ lancer + git : git absent');
// texte --fichier : le JSON volumineux est compacté avant l'envoi au travailleur (sauf --brut) ; le gain est noté au journal.
const fj = path.join(tmp, 'gros.json');
fs.writeFileSync(fj, gros);
r = await lancer(['texte', 'Que contient ce fichier ?', '--fichier', fj, '--sans-cache']);
const corps = JSON.parse(appelsBody.at(-1)).messages.at(-1).content, jt = dernierJ();
verifie('texte --fichier x.json : JSON compacté avant l\'envoi (colonnes, tête et fin), gain au journal', r.code === 0 && /JSON compacté/.test(corps) && /"colonnes"/.test(corps) && !corps.includes('élément 150') && corps.length < gros.length / 4 && jt.cmd === 'texte' && jt.allege > 1000 && jt.economise >= 0 && /JSON compacté, ~\d+ → ~\d+ jetons estimés/.test(r.out), `${r.out}\n${corps.slice(0, 300)}\n${JSON.stringify(jt)}`);
r = await lancer(['texte', 'Que contient ce fichier ?', '--fichier', fj, '--sans-cache', '--brut']);
const corps2 = JSON.parse(appelsBody.at(-1)).messages.at(-1).content;
verifie('texte --fichier x.json --brut : envoyé tel quel, aucun gain noté', r.code === 0 && corps2.includes('élément 150') && !/colonnes/.test(corps2) && dernierJ().allege === undefined, r.out);
fs.writeFileSync(path.join(tmp, 'petit.json'), JSON.stringify({ a: 1 }));
r = await lancer(['texte', 'Que contient ce fichier ?', '--fichier', path.join(tmp, 'petit.json'), '--sans-cache']);
verifie('texte --fichier : un petit JSON n\'est pas touché', r.code === 0 && !/JSON compacté/.test(r.out) && JSON.parse(appelsBody.at(-1)).messages.at(-1).content.includes('{"a":1}'), r.out);
srv.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(echecs ? `${echecs} échec(s)` : 'filtres : tout est vert');
process.exit(echecs ? 1 : 0);
