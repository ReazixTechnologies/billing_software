#!/usr/bin/env node
// build-release-zip.mjs — assembles the user-friendly release ZIP.
//
// Repo tree (developer-friendly): package.json / server.js / src /
// scripts / … all at root, plus release-templates/ holding the
// launcher files. This script combines them into a distributable
// with the "one visible file" flat layout the user asked for:
//
//   Reazix-Billing/
//   ├── Reazix Billing - WINDOWS.hta
//   ├── Reazix Billing - MAC.command
//   ├── Reazix Billing - LINUX.sh
//   └── _system/
//       ├── package.json
//       ├── server.js
//       ├── src/           (source, for parity with the dev repo)
//       ├── dist/          (pre-built app so the user doesn't need `npm run build`)
//       ├── scripts/
//       ├── public/
//       ├── README.md
//       ├── LICENSE
//       └── (all install/start/update/backup scripts flattened in)
//
// Usage:
//   node scripts/build-release-zip.mjs
//   node scripts/build-release-zip.mjs --outDir=./release-build
//
// Prerequisite: `npm run build` should have populated ./dist first.
// This script will refuse to proceed if dist/ is missing so users
// don't get a broken release.

import { readdirSync, statSync, existsSync, mkdirSync, rmSync, copyFileSync, readFileSync, writeFileSync, renameSync } from 'fs';
import { createHash } from 'crypto';
import { join, resolve, basename } from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(__filename, '..', '..');
const outArg = process.argv.find(a => a.startsWith('--outDir='));
const OUT_DIR = resolve(REPO_ROOT, outArg ? outArg.split('=')[1] : 'release-build');
const STAGING = join(OUT_DIR, 'Reazix-Billing');
const SYSTEM = join(STAGING, '_system');

console.log('\n  Reazix Billing — Release ZIP Builder\n');

// --- Sanity checks ---
const distPath = join(REPO_ROOT, 'dist');
if (!existsSync(distPath)) {
  console.error('  ❌ dist/ not found. Run `npm run build` first.');
  process.exit(1);
}
const templates = join(REPO_ROOT, 'release-templates');
if (!existsSync(templates)) {
  console.error('  ❌ release-templates/ not found. Repo is missing files.');
  process.exit(1);
}
const pkgJson = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
const version = pkgJson.version;

// --- Clean staging area ---
if (existsSync(OUT_DIR)) rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(SYSTEM, { recursive: true });

// --- Copy launcher files to root of staging ---
console.log('  → Copying launcher files…');
for (const f of readdirSync(templates)) {
  const src = join(templates, f);
  if (statSync(src).isFile()) copyFileSync(src, join(STAGING, f));
}

// --- Copy _system-scripts contents INTO _system/ (flattened, no subfolder) ---
console.log('  → Copying platform scripts into _system/…');
const scriptsSrc = join(templates, '_system-scripts');

// Windows PowerShell 5.1 reads a BOM-less .ps1 using the machine's ANSI
// codepage, not UTF-8. A UTF-8 arrow or em dash then decodes into a curly
// quote, and PowerShell treats curly quotes as real string delimiters -- so
// the string terminates mid-line and the whole script dies with "The string
// is missing the terminator". That shipped in v1.10.46 and broke Update,
// Backup, Move and Start for every user. Keep these scripts pure ASCII; it
// is the only encoding every codepage agrees on.
function assertAsciiOnly(dir, files) {
  const offenders = [];
  for (const f of files) {
    if (!/\.(ps1|bat|cmd)$/i.test(f)) continue;
    readFileSync(join(dir, f), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const hit = line.match(/[^\x00-\x7F]/g);
        if (hit) offenders.push(`    ${f}:${i + 1}  ${[...new Set(hit)].join(' ')}`);
      });
  }
  if (offenders.length) {
    console.error('\n  x Non-ASCII characters found in Windows scripts:');
    console.error(offenders.join('\n'));
    console.error('\n    These break PowerShell 5.1 parsing. Use ASCII instead:');
    console.error('    "-" for em dash, "..." for ellipsis, "->" for arrow.\n');
    process.exit(1);
  }
}

if (existsSync(scriptsSrc)) {
  const scriptFiles = readdirSync(scriptsSrc);
  assertAsciiOnly(scriptsSrc, scriptFiles);
  for (const f of scriptFiles) {
    copyFileSync(join(scriptsSrc, f), join(SYSTEM, f));
  }
}
assertAsciiOnly(REPO_ROOT, readdirSync(REPO_ROOT));

// --- Copy application build + runtime deps into _system/ ---
// v1.10.44.1 — Ship only what the RUNTIME needs. Previously we
// also copied `public/` (Vite source assets, ~15 MB of Tesseract
// WASM) and `src/` (React source), doubling the ZIP size because
// `dist/` already contains everything from `public/` (Vite copies
// it during build). Users don't need the source — they have
// dist/ (built app) + server.js + package.json. Postinstall
// regenerates public/tesseract/ from node_modules on first
// install if anything else needs it.
console.log('  → Copying app build + runtime files into _system/…');
const includeAtSystem = [
  'package.json',
  'package-lock.json',
  'server.js',
  'README.md',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'CHANGELOG.md',
];
for (const f of includeAtSystem) {
  const src = join(REPO_ROOT, f);
  if (existsSync(src)) copyFileSync(src, join(SYSTEM, f));
}

// v1.10.63 — reported (#54, @ANIM35H): the shipped server could not start.
//
//   Error [ERR_MODULE_NOT_FOUND]: Cannot find module '_system/src/utils.js'
//     imported from '_system/server.js'
//
// server.js has imported `./src/utils.js` for computeInvoiceTotals since
// v1.10.31. The ZIP-slimming commit then dropped `src/` to halve the
// download, without noticing the SERVER had grown a runtime dependency on
// one file inside it. Every release since shipped a server that exits
// before binding, which the launcher reported only as "Server did not
// respond in 15s" — no mention of the real cause.
//
// src/utils.js is standalone (it imports nothing), so shipping that single
// file is the whole fix. The rest of src/ stays out.
mkdirSync(join(SYSTEM, 'src'), { recursive: true });
copyFileSync(join(REPO_ROOT, 'src', 'utils.js'), join(SYSTEM, 'src', 'utils.js'));
// v1.10.83 - the server redacts errors.log lines with the Problem log's own
// rules (standalone too). assertServerImportsResolve() below checks it.
mkdirSync(join(SYSTEM, 'src', 'utils'), { recursive: true });
copyFileSync(join(REPO_ROOT, 'src', 'utils', 'errorReport.js'), join(SYSTEM, 'src', 'utils', 'errorReport.js'));
// The cash book endpoints check entries with the form's own rules (imports ../utils.js only).
copyFileSync(join(REPO_ROOT, 'src', 'utils', 'cashBook.js'), join(SYSTEM, 'src', 'utils', 'cashBook.js'));
// Supplier payments are checked on save (#123): purchasePayments.js imports
// purchaseOrders.js, which imports ../utils.js only.
// Loyalty points and its WhatsApp messages: loyalty.js, whatsappOtp.js, whatsappPoints.js.
for (const f of ['purchasePayments.js', 'purchaseOrders.js', 'loyalty.js', 'whatsappOtp.js', 'whatsappPoints.js']) {
  copyFileSync(join(REPO_ROOT, 'src', 'utils', f), join(SYSTEM, 'src', 'utils', f));
}

copyDirRecursive(join(REPO_ROOT, 'dist'), join(SYSTEM, 'dist'));
// Only ship the scripts that postinstall / release-time need — not the
// dev-only helpers (tax-test, discount-modes-test, generate-icons,
// build-release-zip). Keeps ZIP lean and reduces attack surface.
const runtimeScripts = ['bundle-tesseract-assets.mjs'];
mkdirSync(join(SYSTEM, 'scripts'), { recursive: true });
for (const s of runtimeScripts) {
  const src = join(REPO_ROOT, 'scripts', s);
  if (existsSync(src)) copyFileSync(src, join(SYSTEM, 'scripts', s));
}

// --- Create empty data folder so first-run doesn't need to mkdir ---
mkdirSync(join(SYSTEM, 'data'), { recursive: true });

// v1.10.83 - ship the production packages INSIDE the ZIP, so no user's PC
// runs npm. Every install failure reported so far happened during
// `npm install` on the user's machine: an old npm (ERR-060), no internet,
// an office proxy blocking registry.npmjs.org, antivirus stopping npm half
// way. All production packages are plain JavaScript, so one copy works on
// every OS with Node.js 18+. `npm ci` follows package-lock.json exactly;
// --no-bin-links leaves out node_modules/.bin (nothing runs those);
// --ignore-scripts because the only install script is our own postinstall,
// which does nothing in an installed copy anyway.
console.log('  → Installing the production packages into _system/node_modules…');
try {
  execFileSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--no-bin-links', '--ignore-scripts', '--loglevel=error'],
    { cwd: SYSTEM, stdio: 'inherit', shell: process.platform === 'win32' });
} catch (e) {
  console.error(`  x npm ci failed in the staging folder: ${e.message}`);
  process.exit(1);
}
// The updaters and launchers treat this file as "the packages are complete".
if (!existsSync(join(SYSTEM, 'node_modules', 'express', 'package.json')) || !existsSync(join(SYSTEM, 'node_modules', '.package-lock.json'))) {
  console.error('  x _system/node_modules is incomplete after npm ci.');
  process.exit(1);
}

// v1.10.83 - keep only what the SERVER loads. The app's own code (React,
// jsPDF, tesseract...) is already built into dist/, so shipping those packages
// again only made the ZIP 58 MB / 12,000 files: a slow first start (antivirus
// reads every file) and a several-minute update for the old Windows updater.
// The packages to keep are found by reading the shipped server files' imports,
// so a new import can never be left out by a stale list; npm then names
// everything they depend on.
{
  const serverFiles = [join(SYSTEM, 'server.js'), ...readdirSync(join(SYSTEM, 'src'), { recursive: true })
    .filter((f) => /\.m?js$/.test(String(f))).map((f) => join(SYSTEM, 'src', String(f)))];
  const BUILTIN = /^(node:|fs$|path$|url$|os$|crypto$|child_process$|http$|https$|zlib$|stream$|util$|events$|net$|readline$|buffer$|assert$|worker_threads$|timers$)/;
  const wanted = new Set();
  for (const f of serverFiles) {
    const code = readFileSync(f, 'utf8');
    for (const m of code.matchAll(/(?:^|\n)\s*import\s[^'"]*?from\s+['"]([^'".][^'"]*)['"]|import\(\s*['"]([^'".][^'"]*)['"]\s*\)/g)) {
      const spec = m[1] || m[2];
      if (BUILTIN.test(spec)) continue;
      wanted.add(spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);
    }
  }
  const nm = join(SYSTEM, 'node_modules');
  // Walk npm's own record of the install (node_modules/.package-lock.json):
  // each package's dependencies resolve the way Node resolves them, from its
  // own nested node_modules up to the top.
  const installed = JSON.parse(readFileSync(join(nm, '.package-lock.json'), 'utf8')).packages || {};
  const resolve = (from, name) => {
    for (let dir = from; ; dir = dir.slice(0, Math.max(0, dir.lastIndexOf('/node_modules/')))) {
      const key = `${dir ? `${dir}/` : ''}node_modules/${name}`;
      if (installed[key]) return key;
      if (!dir) return null;
    }
  };
  const keep = new Set();
  const visit = (key) => {
    if (!key || keep.has(key)) return;
    keep.add(key);
    const p = installed[key];
    for (const d of Object.keys({ ...p.dependencies, ...p.optionalDependencies, ...p.peerDependencies })) visit(resolve(key, d));
  };
  for (const w of wanted) visit(resolve('', w));
  // Top-level folder of every kept package ("express", "@scope/name").
  const keepTop = new Set([...keep].map((k) => k.split('node_modules/')[1].replace(/\/$/, '')));
  let removed = 0;
  for (const entry of readdirSync(nm)) {
    if (entry.startsWith('.')) continue;
    const names = entry.startsWith('@') ? readdirSync(join(nm, entry)).map((s) => `${entry}/${s}`) : [entry];
    for (const name of names) {
      if (!keepTop.has(name)) { rmSync(join(nm, name), { recursive: true, force: true }); removed += 1; }
    }
    if (entry.startsWith('@') && readdirSync(join(nm, entry)).length === 0) rmSync(join(nm, entry), { recursive: true, force: true });
  }
  for (const w of wanted) {
    if (!existsSync(join(nm, w, 'package.json'))) { console.error(`  x The server needs "${w}" but it is not in the package.`); process.exit(1); }
  }
  console.log(`  → Server packages: ${[...wanted].join(', ')} (+ ${keepTop.size - wanted.size} they need); ${removed} app-only packages left out`);
}

// v1.10.63 (#54) — Refuse to ship a server that cannot start.
//
// The bug above was not that someone wrote bad code; it was that NOTHING
// checked the packaged output. The dev tree always has src/, so every test
// passed while the artefact users downloaded was dead on arrival for
// fifteen releases.
//
// This walks every relative import reachable from server.js INSIDE the
// staging folder and fails the build if any file is missing. It is a
// static check, so it needs no node_modules and no running server — bare
// specifiers like 'express' are resolved by npm at install time and are
// deliberately not our concern here.
function assertServerImportsResolve() {
  const missing = [];
  const seen = new Set();
  const visit = (fileAbs, fromLabel) => {
    if (seen.has(fileAbs)) return;
    seen.add(fileAbs);
    if (!existsSync(fileAbs)) {
      missing.push(`    ${fileAbs.replace(SYSTEM, '_system')}  (imported from ${fromLabel})`);
      return;
    }
    const text = readFileSync(fileAbs, 'utf8');
    // Relative import/export specifiers only.
    const specs = [...text.matchAll(/(?:^|\s)(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]/g)]
      .map((m) => m[1]);
    for (const spec of specs) {
      const target = resolve(fileAbs, '..', spec);
      visit(target, fileAbs.replace(SYSTEM, '_system'));
    }
  };
  visit(join(SYSTEM, 'server.js'), '(entry point)');

  if (missing.length) {
    console.error('\n  x The packaged server has imports that do not exist in the ZIP:');
    console.error(missing.join('\n'));
    console.error('\n    Users would see only "Server did not respond in 15s".');
    console.error('    Add the missing file(s) to the copy step above.\n');
    process.exit(1);
  }
  console.log(`  → Verified ${seen.size} server file(s) resolve inside _system/`);
}
assertServerImportsResolve();

// v1.10.69 - the "Update Now" buttons were links to reazix-update://run,
// a URL protocol that only the OLD Install ReazixBilling.bat ever registered.
// The HTA launcher replaced that installer in v1.10.44 and registers nothing,
// so on every install since then the button did nothing whatsoever - no
// error, no window. Nothing in the packaged app may depend on a protocol we
// do not register (see ERR-019).
function assertNoDeadProtocolLinks() {
  const PROTOCOLS = ['reazix-update:', 'reazix:'];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) { walk(p); continue; }
      if (!/[.](js|jsx|html|css)$/i.test(entry.name)) continue;
      const text = readFileSync(p, 'utf8');
      for (const proto of PROTOCOLS) {
        if (text.includes(proto)) offenders.push(`    ${p.replace(SYSTEM, '_system')}  ->  ${proto}`);
      }
    }
  };
  walk(join(SYSTEM, 'dist'));
  if (offenders.length) {
    console.error('\n  x The packaged app links to a URL protocol nothing registers:');
    console.error([...new Set(offenders)].join('\n'));
    console.error('\n    Clicking it does nothing at all, silently. Call the server');
    console.error('    endpoint instead - see runUpdateNow() in src/store.js.\n');
    process.exit(1);
  }
  console.log('  → No dead URL-protocol links in the packaged app');
}
assertNoDeadProtocolLinks();

// --- Release manifest: what this package's slow-changing parts are --------
// 1.0.9 - an update used to download the whole 24 MB package every time,
// although only about 2 MB (the app itself) changes from one version to the
// next: the OCR files (dist/tesseract, ~15 MB zipped) and the server's
// packages (node_modules, ~6 MB) almost never do. So each release also gets a
// small "patch" package without them. release-manifest.json records a
// fingerprint of both folders; the updater uses the patch only when the
// installed copy's fingerprints match, and otherwise the full package. The
// manifest travels inside the signed ZIP, so it cannot be faked.
function folderHash(dir) {
  if (!existsSync(dir)) return 'none';
  const h = createHash('sha256');
  const walk = (d, rel) => {
    const entries = readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const p = join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { walk(p, r); continue; }
      // npm's hidden lockfile holds the app's own version number, so it
      // changed every release and no patch ever fitted (1.0.10). The
      // packages are what count; this file is left out.
      if (r === '.package-lock.json') continue;
      h.update(r); h.update('\0');
      h.update(createHash('sha256').update(readFileSync(p)).digest());
    }
  };
  walk(dir, '');
  return h.digest('hex');
}
const manifest = {
  format: 1,
  version,
  nodeModules: folderHash(join(SYSTEM, 'node_modules')),
  tesseract: folderHash(join(SYSTEM, 'dist', 'tesseract')),
};
const writeManifest = (kind) => writeFileSync(join(SYSTEM, 'release-manifest.json'), `${JSON.stringify({ ...manifest, kind }, null, 2)}\n`);
writeManifest('full');
// Beside the ZIPs too, for publish-site.mjs (the patch's "requires").
writeFileSync(join(OUT_DIR, 'release-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`  → Release manifest: packages ${manifest.nodeModules.slice(0, 10)}…, OCR ${manifest.tesseract.slice(0, 10)}…`);

// --- ZIP it up ---
function makeZip(name) {
  const file = join(OUT_DIR, name);
  console.log(`  → Creating ${name}…`);
  try {
    if (process.platform === 'win32') {
      // v1.10.66 — Windows' built-in tar.exe (bsdtar, present since Windows 10
      // 1803) instead of Compress-Archive. Windows PowerShell 5.1's
      // Compress-Archive stores entry names with BACKSLASHES, which the ZIP
      // specification forbids. Windows tolerates that; unzip on Linux and macOS
      // warns, and BusyBox or Archive Utility create single files literally
      // named "Reazix-Billing\_system\server.js". Every Linux / NAS install,
      // and the new update-unix.sh, had to fight the package itself (#59).
      const tarExe = join(process.env.SystemRoot || 'C:\Windows', 'System32', 'tar.exe');
      if (!existsSync(tarExe)) {
        console.error(`  x ${tarExe} was not found. It ships with Windows 10 (1803) and later.`);
        process.exit(1);
      }
      // Argument arrays, no shell: nothing in a path is ever interpreted.
      execFileSync(tarExe, ['-a', '-c', '-f', file, '-C', OUT_DIR, 'Reazix-Billing'], { stdio: 'inherit' });
    } else {
      // Use system zip if available (macOS + most Linux).
      execFileSync('zip', ['-qr', name, 'Reazix-Billing'], { cwd: OUT_DIR, stdio: 'inherit' });
    }
  } catch (e) {
    console.error('  ❌ Zip step failed:', e.message);
    process.exit(1);
  }
  // Every platform: the scripts are stored without the executable bit, so the
  // ZIP made on a Mac or Linux has none either unless it is set here.
  markScriptsExecutable(file);
  assertPortableZip(file);
  return file;
}
const zipName = `Reazix-Billing-v${version}.zip`;
assertUnixLineEndings([STAGING, SYSTEM]);
const zipPath = makeZip(zipName);

// The patch: the same package without node_modules and dist/tesseract. They
// are parked beside the staging folder while it is zipped, then put back.
const patchName = `Reazix-Billing-v${version}-patch.zip`;
const PARKED = join(OUT_DIR, '.parked');
rmSync(PARKED, { recursive: true, force: true });
mkdirSync(PARKED, { recursive: true });
const parked = [[join(SYSTEM, 'node_modules'), join(PARKED, 'node_modules')], [join(SYSTEM, 'dist', 'tesseract'), join(PARKED, 'tesseract')]];
let patchPath;
try {
  for (const [from, to] of parked) if (existsSync(from)) renameSync(from, to);
  writeManifest('patch');
  patchPath = makeZip(patchName);
} finally {
  for (const [from, to] of parked) if (existsSync(to)) renameSync(to, from);
  writeManifest('full');
  rmSync(PARKED, { recursive: true, force: true });
}
console.log(`  → Patch for updates: ${(statSync(patchPath).size / 1024 / 1024).toFixed(2)} MB (the full package stays for new installs)`);

/**
 * v1.10.82 (#120) - Windows has no "executable" bit, so tar.exe stores every
 * file as 0666. macOS then refused the launcher: "Reazix Billing -
 * MAC.command could not be executed because you do not have appropriate
 * access privileges" (Archive Utility restores the mode stored in the ZIP),
 * and the Linux launcher and scripts came out the same. The Unix mode lives in
 * the top 16 bits of each central-directory entry's external attributes, so
 * it is set there in place: 0100755 (regular file, rwxr-xr-x) for .command
 * and .sh. Nothing is recompressed; local headers do not carry the mode.
 */
function markScriptsExecutable(file) {
  const buf = readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  let marked = 0;
  for (let i = 0; i < count; i += 1) {
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (/\.(command|sh)$/i.test(name)) {
      buf.writeUInt16LE((3 << 8) | (buf.readUInt16LE(p + 4) & 0xff), p + 4); // "made by": Unix
      buf.writeUInt32LE(((0o100755 << 16) | (buf.readUInt32LE(p + 38) & 0xffff)) >>> 0, p + 38);
      marked += 1;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  writeFileSync(file, buf);
  console.log(`  → Marked ${marked} launcher and shell scripts executable for macOS / Linux`);
}

/**
 * v1.10.66 — a Unix script with Windows (CRLF) line endings dies in sh on its
 * first line ("set: illegal option -"). .gitattributes pins *.sh to LF, but
 * this is checked on the files actually being packaged, not the repo's promise.
 */
function assertUnixLineEndings(dirs) {
  const offenders = [];
  for (const dir of dirs) {
    for (const f of readdirSync(dir)) {
      if (!/\.(sh|command)$/i.test(f)) continue;
      if (readFileSync(join(dir, f), 'latin1').includes('\r')) offenders.push(`    ${join(dir, f)}`);
    }
  }
  if (offenders.length) {
    console.error('\n  x Unix scripts with Windows (CRLF) line endings:');
    console.error(offenders.join('\n'));
    console.error('\n    sh on Linux and macOS stops at the first line. Convert them to LF.\n');
    process.exit(1);
  }
}

/**
 * v1.10.66 — read the finished archive back and refuse one that only Windows
 * opens cleanly: every entry name must use "/" (the ZIP specification's only
 * separator) and the server must be where the launchers look for it.
 */
function assertPortableZip(file) {
  const buf = readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) {
    console.error('\n  x The ZIP has no central directory - it is not a valid archive.\n');
    process.exit(1);
  }
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const names = [];
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) {
      console.error('\n  x The ZIP central directory is corrupt.\n');
      process.exit(1);
    }
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    names.push(name);
    // #120 - a launcher macOS / Linux will not run is as broken as a missing one.
    if (/\.(command|sh)$/i.test(name) && (((buf.readUInt32LE(p + 38) >>> 16) & 0o111) === 0)) {
      console.error(`\n  x ${name} is not executable in the ZIP: macOS says "you do not have appropriate access privileges".\n`);
      process.exit(1);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  const backslashed = names.filter((n) => n.includes('\\'));
  if (backslashed.length) {
    console.error(`\n  x ${backslashed.length} ZIP entries use "\\" as a path separator, e.g.:`);
    console.error(backslashed.slice(0, 5).map((n) => `    ${n}`).join('\n'));
    console.error('\n    Linux, macOS and NAS unzip tools cannot unpack that into folders.\n');
    process.exit(1);
  }
  if (!names.includes('Reazix-Billing/_system/server.js')) {
    console.error('\n  x Reazix-Billing/_system/server.js is not in the ZIP - the layout is wrong.\n');
    process.exit(1);
  }
  console.log(`  → Verified ${names.length} ZIP entries use portable "/" paths`);
}

const sizeMB = (statSync(zipPath).size / 1024 / 1024).toFixed(2);
console.log(`\n  ✅ Release built — ${sizeMB} MB`);
console.log(`     ${zipPath}\n`);
console.log('  Next steps:');
console.log('   1. Test locally: extract the ZIP, double-click the launcher for your OS.');
console.log('   2. Upload it to billing.reazix.com/download/ as Reazix-Billing.zip.');
console.log('   3. Update billing.reazix.com/updates/latest.json to v' + version + '.\n');

function copyDirRecursive(src, dst) {
  if (!existsSync(src)) return;
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, entry.name);
    const d = join(dst, entry.name);
    if (entry.name === 'node_modules') continue;   // never bundle
    if (entry.name === '.git') continue;
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else copyFileSync(s, d);
  }
}
