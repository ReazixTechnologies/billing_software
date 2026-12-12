// The updaters, end to end, on the release just built: a copy is installed
// from the full ZIP, a pretend newer version (9.9.9) is served from a local
// web server, and the REAL updater script of the installed copy updates it.
//
//   A  the small update (patch): only the patch is downloaded; the packages,
//      the OCR files and the books stay; the new version runs from them
//   B  an update the app already downloaded (.update-cache) is not
//      downloaded again
//   C  a copy the patch does not fit (other packages) gets the full package
//   C2 latest.json says the patch fits, the manifest inside the signed patch
//      says it does not: the full package is used
//   D  a patch that is not signed by Reazix is refused; nothing changes
//   E  the app's server downloads and checks the update in the background,
//      then the updater installs it without downloading
//   U  the macOS / Linux updater (update-unix.sh) does A too, where sh and
//      unzip exist (Git Bash on Windows has both)
//
// Needs release-build/ from `npm run release:zip` and license-tool/private-key.pem
// (it signs the pretend release). Run: node scripts/update-test.mjs

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash, createPrivateKey, sign } from 'crypto';
import { createServer } from 'http';
import { spawn, spawnSync } from 'child_process';
import { tmpdir, homedir } from 'os';
import { setTimeout as sleep } from 'timers/promises';
import { unzipSync, zipSync } from 'fflate';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const FULL = join(ROOT, 'release-build', `Reazix-Billing-v${version}.zip`);
const PATCH = join(ROOT, 'release-build', `Reazix-Billing-v${version}-patch.zip`);
const KEY_FILE = join(ROOT, 'license-tool', 'private-key.pem');
for (const f of [FULL, PATCH, KEY_FILE]) {
  if (!existsSync(f)) { console.error(`  x ${f} is missing (run npm run release:zip first).`); process.exit(1); }
}
const KEY = createPrivateKey(readFileSync(KEY_FILE));
const NEW = '9.9.9';
const TAG = `v${NEW}`;
const MARK = '<!-- reazix-update-test -->';
const isWin = process.platform === 'win32';

let passed = 0;
let failed = 0;
const check = (label, ok, detail = '') => {
  if (ok) { passed += 1; console.log(`  ✓ ${label}`); } else { failed += 1; console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`); }
};

const sha = (b) => createHash('sha256').update(b).digest('hex');
const signFor = (b) => sign(null, Buffer.from(`RZXUPD1|${TAG}|${sha(b)}`), KEY).toString('base64');
const SYS = 'Reazix-Billing/_system/';

// A built package with its version changed to 9.9.9 (and a marker in the app
// page, to see that the new app files arrived). `manifest` overrides fields
// of the release-manifest.json inside it.
function newVersionOf(zipFile, manifest = {}) {
  const entries = unzipSync(readFileSync(zipFile));
  const files = {};
  for (const [name, data] of Object.entries(entries)) if (!name.endsWith('/')) files[name] = data;
  const pkg = JSON.parse(Buffer.from(files[`${SYS}package.json`]).toString('utf8'));
  files[`${SYS}package.json`] = Buffer.from(JSON.stringify({ ...pkg, version: NEW }, null, 2));
  files[`${SYS}dist/index.html`] = Buffer.concat([Buffer.from(files[`${SYS}dist/index.html`]), Buffer.from(`\n${MARK}\n`)]);
  const m = JSON.parse(Buffer.from(files[`${SYS}release-manifest.json`]).toString('utf8'));
  files[`${SYS}release-manifest.json`] = Buffer.from(JSON.stringify({ ...m, version: NEW, ...manifest }, null, 2));
  return Buffer.from(zipSync(files, { level: 1 }));
}
const fullManifest = JSON.parse(Buffer.from(unzipSync(readFileSync(FULL), { filter: (f) => f.name === `${SYS}release-manifest.json` })[`${SYS}release-manifest.json`]).toString('utf8'));
const ocrCount = Object.keys(unzipSync(readFileSync(FULL), { filter: (f) => f.name.startsWith(`${SYS}dist/tesseract/`) && !f.name.endsWith('/') })).length;

console.log(`\nUpdating a copy of v${version} to a pretend ${TAG}\n`);
const newFull = newVersionOf(FULL);
const newPatch = newVersionOf(PATCH);
console.log(`  (full ${(newFull.length / 1048576).toFixed(1)} MB, patch ${(newPatch.length / 1048576).toFixed(1)} MB, ${ocrCount} OCR files)\n`);

// --- the pretend billing.reazix.com --------------------------------------
const site = {};
const hits = [];
const server = createServer((req, res) => {
  hits.push(req.url);
  const body = site[req.url];
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Length': body.length, 'Content-Type': req.url.endsWith('.json') ? 'application/json' : 'application/zip' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const LATEST = `${BASE}/updates/latest.json`;
function publish({ patch = newPatch, patchSignature, requires } = {}) {
  site['/download/full.zip'] = newFull;
  site['/download/patch.zip'] = patch;
  site['/updates/latest.json'] = Buffer.from(JSON.stringify({
    tag_name: TAG,
    body: 'test',
    assets: [{ name: `Reazix-Billing-${TAG}.zip`, browser_download_url: `${BASE}/download/full.zip`, size: newFull.length, sha256: sha(newFull), signature: signFor(newFull) }],
    patch: {
      name: `Reazix-Billing-${TAG}-patch.zip`, browser_download_url: `${BASE}/download/patch.zip`, size: patch.length, sha256: sha(patch),
      signature: patchSignature || signFor(patch),
      requires: requires || { nodeModules: fullManifest.nodeModules, tesseract: fullManifest.tesseract },
    },
  }));
  hits.length = 0;
}

// --- an installed copy -----------------------------------------------------
const WORK = join(tmpdir(), `reazix-update-test-${process.pid}`);
const FULL_FILES = unzipSync(readFileSync(FULL));
function install(name) {
  const dir = join(WORK, name);
  rmSync(dir, { recursive: true, force: true });
  for (const [entry, data] of Object.entries(FULL_FILES)) {
    const p = join(dir, entry);
    if (entry.endsWith('/')) { mkdirSync(p, { recursive: true }); continue; }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
  }
  const sys = join(dir, 'Reazix-Billing', '_system');
  mkdirSync(join(sys, 'data'), { recursive: true });
  writeFileSync(join(sys, 'data', 'books.json'), '{"books":"must survive"}');
  return sys;
}
const read = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const countFiles = (dir) => { let n = 0; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(join(d, e.name)); else n += 1; } }; if (existsSync(dir)) walk(dir); return n; };
function updatedOk(sys) {
  const v = JSON.parse(read(join(sys, 'package.json')) || '{}').version;
  const m = JSON.parse(read(join(sys, 'release-manifest.json')) || '{}');
  const facts = {
    version: v,
    newApp: read(join(sys, 'dist', 'index.html')).includes(MARK),
    ocrFiles: countFiles(join(sys, 'dist', 'tesseract')),
    packages: existsSync(join(sys, 'node_modules', 'express', 'package.json')),
    books: read(join(sys, 'data', 'books.json')) === '{"books":"must survive"}',
    manifest: m.version === NEW && m.nodeModules === fullManifest.nodeModules && m.tesseract === fullManifest.tesseract,
    cacheGone: !existsSync(join(sys, '.update-cache')),
  };
  const ok = facts.version === NEW && facts.newApp && facts.ocrFiles === ocrCount && facts.packages && facts.books && facts.manifest && facts.cacheGone;
  return { ok, facts };
}

// The Windows updater backs up data/ to Documents\Reazix Billing Backups:
// the copies this test makes there are removed at the end.
const BACKUPS = join(homedir(), 'Documents', 'Reazix Billing Backups');
const backupsBefore = new Set(existsSync(BACKUPS) ? readdirSync(BACKUPS) : []);

// Async on purpose: spawnSync would block this process, and with it the
// local download server the updater is talking to.
function runUpdater(sys, shell = isWin ? 'powershell' : 'sh') {
  const env = { ...process.env, REAZIX_UPDATES_URL: LATEST };
  const [cmd, args, e] = shell === 'powershell'
    ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(sys, 'update-windows.ps1')], env]
    : ['sh', [join(sys, 'update-unix.sh').replace(/\\/g, '/')], { ...env, HOME: join(WORK, 'home') }];
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { env: e, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    const t = setTimeout(() => p.kill(), 600000);
    p.on('close', (code) => { clearTimeout(t); resolve({ code, out: out.trim() }); });
  });
}
const tail = (s) => s.split(/\r?\n/).filter((l) => l.trim()).slice(-6).join(' | ');

try {
  const shell = isWin ? 'powershell' : 'sh';

  console.log('A  the small update');
  publish();
  let sys = install('a');
  let r = await runUpdater(sys, shell);
  let u = updatedOk(sys);
  check('A  the update finishes', r.code === 0, tail(r.out));
  check('A  only the patch was downloaded, not the full package', hits.includes('/download/patch.zip') && !hits.includes('/download/full.zip'), JSON.stringify(hits));
  check('A  new app; packages, OCR files and books kept', u.ok, JSON.stringify(u.facts));

  console.log('B  already downloaded in the background');
  publish();
  sys = install('b');
  mkdirSync(join(sys, '.update-cache'), { recursive: true });
  writeFileSync(join(sys, '.update-cache', `${TAG}-patch.zip`), newPatch);
  r = await runUpdater(sys, shell);
  u = updatedOk(sys);
  check('B  nothing downloaded, the update installed from the cache', r.code === 0 && !hits.some((h) => h.startsWith('/download/')) && u.ok, `${JSON.stringify(hits)} ${JSON.stringify(u.facts)} ${tail(r.out)}`);

  console.log('C  a copy with other packages');
  publish();
  sys = install('c');
  const m = JSON.parse(read(join(sys, 'release-manifest.json')));
  writeFileSync(join(sys, 'release-manifest.json'), JSON.stringify({ ...m, nodeModules: 'other' }));
  r = await runUpdater(sys, shell);
  u = updatedOk(sys);
  check('C  the full package is used, and the update works', r.code === 0 && hits.includes('/download/full.zip') && !hits.includes('/download/patch.zip') && u.ok, `${JSON.stringify(hits)} ${JSON.stringify(u.facts)} ${tail(r.out)}`);

  console.log('C2 latest.json and the signed patch disagree');
  const oddPatch = newVersionOf(PATCH, { nodeModules: 'other' });
  publish({ patch: oddPatch });
  sys = install('c2');
  r = await runUpdater(sys, shell);
  u = updatedOk(sys);
  check('C2 the manifest inside the signed ZIP wins: full package used', r.code === 0 && hits.includes('/download/patch.zip') && hits.includes('/download/full.zip') && u.ok, `${JSON.stringify(hits)} ${JSON.stringify(u.facts)} ${tail(r.out)}`);

  console.log('D  a patch not signed by Reazix');
  publish({ patchSignature: signFor(Buffer.from('something else')) });
  sys = install('d');
  r = await runUpdater(sys, shell);
  const vAfter = JSON.parse(read(join(sys, 'package.json'))).version;
  check('D  refused, and the installed version is unchanged', r.code !== 0 && vAfter === version && /not signed by Reazix/i.test(r.out), `${r.code} ${vAfter} ${tail(r.out)}`);

  console.log('E  the app downloads the update in the background');
  publish();
  sys = install('e');
  const port = await new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  writeFileSync(join(sys, 'data', 'port.txt'), String(port));
  const app = spawn(process.execPath, [join(sys, 'server.js')], { cwd: sys, env: { ...process.env, REAZIX_UPDATES_URL: LATEST }, stdio: ['ignore', 'pipe', 'pipe'] });
  const appUrl = await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('the app did not start')), 60000);
    app.stdout.on('data', (d) => { const mm = String(d).match(/http:\/\/localhost:(\d+)/); if (mm) { clearTimeout(t); res(mm[0]); } });
  });
  let info = await (await fetch(`${appUrl}/api/check-update`)).json();
  const cached = join(sys, '.update-cache', `${TAG}-patch.zip`);
  for (let i = 0; i < 60 && !existsSync(cached); i += 1) await sleep(500);
  info = await (await fetch(`${appUrl}/api/check-update`)).json();
  check('E  the app downloads the patch and says it is ready', existsSync(cached) && info.updateReady === true && info.updateSize === newPatch.length, JSON.stringify({ ready: info.updateReady, size: info.updateSize, cached: existsSync(cached) }));
  app.kill();
  await sleep(1000);
  hits.length = 0;
  r = await runUpdater(sys, shell);
  u = updatedOk(sys);
  check('E  Update then installs it without downloading', r.code === 0 && !hits.some((h) => h.startsWith('/download/')) && u.ok, `${JSON.stringify(hits)} ${JSON.stringify(u.facts)} ${tail(r.out)}`);

  // The Unix updater as well, on Windows, where Git Bash gives sh and unzip.
  const hasSh = isWin && spawnSync('sh', ['-c', 'command -v unzip'], { encoding: 'utf8' }).status === 0;
  if (hasSh) {
    console.log('U  the macOS / Linux updater');
    publish();
    sys = install('u');
    mkdirSync(join(WORK, 'home'), { recursive: true });
    r = await runUpdater(sys, 'sh');
    u = updatedOk(sys);
    check('U  update-unix.sh: patch only, new app, packages, OCR and books kept', r.code === 0 && hits.includes('/download/patch.zip') && !hits.includes('/download/full.zip') && u.ok, `${JSON.stringify(hits)} ${JSON.stringify(u.facts)} ${tail(r.out)}`);
  }
} finally {
  server.close();
  rmSync(WORK, { recursive: true, force: true });
  if (existsSync(BACKUPS)) for (const f of readdirSync(BACKUPS)) if (!backupsBefore.has(f) && /^pre-update-/.test(f)) rmSync(join(BACKUPS, f), { force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
