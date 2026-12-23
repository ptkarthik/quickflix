/*
 * CineAI Studio: everything start.bat and install.bat do.
 *   node scripts/app.js start     get what's missing, start the app, open it in the browser
 *   node scripts/app.js install   first time on a computer: the same, plus your TMDB key and a desktop shortcut
 * Needs nothing but Node.js itself.
 */
const { spawn, spawnSync, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '..');
const BACK = path.join(ROOT, 'backend');
const FRONT = path.join(ROOT, 'frontend');
const LOGS = path.join(ROOT, 'logs');
const ENV = path.join(BACK, '.env');
const DB = path.join(BACK, 'prisma', 'dev.db');
const APP = 'http://localhost:3001';
const API = 'http://localhost:3000';
const WIN = process.platform === 'win32';
const CACHE_LIMIT_GB = 4;

const say = (s = '') => console.log(s ? `  ${s}` : '');
/** a problem the user can solve: shown as it is, without a stack */
class Stop extends Error {}
const wait = ms => new Promise(r => setTimeout(r, ms));
const gb = n => `${(n / 1e9).toFixed(1)} GB`;
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const hashOf = (...files) => crypto.createHash('sha1').update(files.map(read).join('\n')).digest('hex');

/* ── what the app needs ─────────────────────────────────────────────────── */

function checkNode() {
  const [a, b] = process.versions.node.split('.').map(Number);
  if (a < 20 || (a === 20 && b < 11)) throw new Stop(`Node.js ${process.versions.node} is too old. Install the LTS version from https://nodejs.org, then try again.`);
}

function freeSpace() { try { const s = fs.statfsSync(ROOT); return s.bavail * s.bsize; } catch { return Infinity; } }

/** the packages of one half: exactly the listed versions on a new computer, only the changes after an update */
function packages(dir, name, proof) {
  const stamp = path.join(dir, 'node_modules', '.cineai-installed');
  const want = hashOf(path.join(dir, 'package-lock.json'), path.join(dir, 'package.json'));
  const there = fs.existsSync(path.join(dir, 'node_modules', proof));
  if (there && read(stamp) === want) return;
  if (!there && freeSpace() < 3e9) throw new Stop(`Only ${gb(freeSpace())} is free on this drive. Free at least 3 GB, then try again.`);
  say(there ? `Updating the ${name}...` : `Installing the ${name} (a few minutes the first time)...`);
  const npm = (cmd, quiet) => spawnSync(`npm ${cmd} --no-audit --no-fund --loglevel=error`, { cwd: dir, shell: true, stdio: quiet ? ['ignore', 'inherit', 'ignore'] : 'inherit' }).status === 0;
  // when the exact list can't be used, the normal way follows, and shows what is wrong
  if (!((!there && npm('ci', true)) || npm('install'))) throw new Stop(`The ${name} couldn't be installed. Check your internet connection and try again.`);
  fs.writeFileSync(stamp, want);
}

/** ffmpeg makes the videos; its download is a separate step that a slow connection can miss */
function ffmpeg() {
  const dir = path.join(BACK, 'node_modules', 'ffmpeg-static');
  const file = path.join(dir, WIN ? 'ffmpeg.exe' : 'ffmpeg');
  if (fs.existsSync(file)) return;
  say('Getting ffmpeg (it makes the videos)...');
  spawnSync(process.execPath, ['install.js'], { cwd: dir, stdio: 'inherit' });
  if (!fs.existsSync(file)) say('! ffmpeg could not be downloaded. The app works, but Reels cannot be made until you start it again with internet.');
}

function settings() {
  if (fs.existsSync(ENV)) return;
  fs.copyFileSync(path.join(BACK, '.env.example'), ENV);
  say('Created your settings file: backend\\.env');
}

const tmdbKey = () => (/^\s*TMDB_API_KEY\s*=\s*["']?([^"'\r\n#]*)/m.exec(read(ENV))?.[1] || '').trim();

function prisma(args, quiet) {
  return spawnSync(process.execPath, [path.join('node_modules', 'prisma', 'build', 'index.js'), ...args], { cwd: BACK, encoding: 'utf8', stdio: quiet ? 'pipe' : 'inherit', env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' } });
}

/** makes the database, or adds what a newer version of the app needs to it. It never removes anything. */
function database() {
  const schema = path.join('prisma', 'schema.prisma');
  const stamp = path.join(BACK, 'node_modules', '.cineai-database');
  const want = hashOf(path.join(BACK, schema));
  // where it is comes from the settings; only the standard place is checked for being there
  const standard = /^\s*DATABASE_URL\s*=\s*["']?file:\.\/dev\.db/m.test(read(ENV));
  const fresh = standard && !fs.existsSync(DB);
  if (!fresh && read(stamp) === want) return;
  const show = r => `${r.stdout || ''}${r.stderr || ''}`.trim();
  const made = prisma(['generate'], true);
  if (made.status !== 0) throw new Stop(`The database part couldn't be prepared:\n${show(made)}`);
  const diff = fresh ? 2 : prisma(['migrate', 'diff', '--from-schema-datasource', schema, '--to-schema-datamodel', schema, '--exit-code'], true).status;
  if (diff !== 0) {
    say(fresh ? 'Creating your database...' : 'Updating your database (your data stays)...');
    if (!fresh && standard) {
      if (freeSpace() < fs.statSync(DB).size + 3e8) throw new Stop('There is no room on this drive for a safety copy of your database. Free some space, then try again.');
      fs.copyFileSync(DB, `${DB}.backup-before-update`);
    }
    const push = prisma(['db', 'push', '--skip-generate'], true);
    if (push.status !== 0) throw new Stop(`The database couldn't be updated. Nothing in it was removed.\n${show(push)}`);
  }
  fs.writeFileSync(stamp, want);
}

/** the frontend's cache only ever grows; it is rebuilt by itself */
function trimCache() {
  const dir = path.join(FRONT, '.next');
  let size = 0;
  const add = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) add(p); else if (e.isFile()) try { size += fs.statSync(p).size; } catch { /* just removed */ } } };
  try { add(dir); } catch { return; }
  if (size < CACHE_LIMIT_GB * 1e9) return;
  say(`Clearing ${gb(size)} of old cache (pages open a little slower once)...`);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { say('! Some of it is in use; it will be cleared next time.'); }
}

function prepare() {
  checkNode();
  settings();
  packages(BACK, 'backend', path.join('@nestjs', 'core'));
  packages(FRONT, 'frontend', 'next');
  ffmpeg();
  database();
}

/* ── is it running already? ─────────────────────────────────────────────── */

async function answers(url, ms) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'manual' })).status < 500; } catch { return false; }
}

/** programs that matter here: the ones on our two ports, and this app's own (also one that hangs without a port) */
function programs() {
  if (!WIN) return [];
  const ps = `$ports=@{}; Get-NetTCPConnection -State Listen -LocalPort 3000,3001 -ErrorAction SilentlyContinue | ForEach-Object { $ports[[int]$_.OwningProcess]=[int]$_.LocalPort };
    @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -or $ports.ContainsKey([int]$_.ProcessId) } | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; port=$ports[[int]$_.ProcessId]; name=$_.Name; cmd=[string]$_.CommandLine } }) | ConvertTo-Json -Compress`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, maxBuffer: 1e8 }).trim();
    const list = out ? JSON.parse(out) : [];
    const home = ROOT.toLowerCase() + path.sep;
    return (Array.isArray(list) ? list : [list]).filter(p => p.pid !== process.pid).map(p => {
      const cmd = (p.cmd || '').replace(/\//g, '\\').toLowerCase();
      return { ...p, ours: p.name === 'node.exe' && cmd.includes(home) && /\\next\\dist\\|\\nest\.js|\\dist\\main|\\concurrently\\/.test(cmd) };
    });
  } catch { return []; }
}

const kill = pid => { if (WIN) spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }); else try { process.kill(pid); } catch { /* gone */ } };

function openBrowser() {
  if (process.env.CINEAI_NO_BROWSER) return;
  if (WIN) spawn('cmd', ['/c', 'start', '""', APP], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [APP], { detached: true, stdio: 'ignore' }).on('error', () => undefined).unref();
}

/* ── start ──────────────────────────────────────────────────────────────── */

const lastLines = (file, n = 25) => read(file).replace(/\u001b\[[0-9;]*[A-Za-z]|\u001bc/g, '').trimEnd().split(/\r?\n/).slice(-n).map(l => `    ${l}`).join('\n');

async function start() {
  const now = programs();
  const holds = now.filter(p => p.port);
  const other = holds.find(p => !p.ours);
  if (other) throw new Stop(`Port ${other.port}, which this app needs, is taken by ${other.name === 'node.exe' ? 'another copy of the app or a similar program' : other.name} (number ${other.pid} in Task Manager). Close it, then start again.`);
  if (holds.some(p => p.port === 3000) && holds.some(p => p.port === 3001) && (await answers(API, 5000)) && (await answers(APP, 20000))) {
    say('The app is already running. Opening it...');
    openBrowser();
    return;
  }
  const stale = now.filter(p => p.ours);
  if (stale.length) { say('Closing an old copy that stopped working...'); stale.forEach(p => kill(p.pid)); await wait(1500); }

  prepare();
  trimCache();
  fs.rmSync(path.join(FRONT, '.next', 'dev', 'lock'), { force: true });
  if (!tmdbKey()) { say(); say('! No TMDB key yet: the app opens, but finds no films. Run install.bat to add it (free).'); }

  fs.mkdirSync(LOGS, { recursive: true });
  const parts = [
    { name: 'backend', dir: BACK, args: [path.join('node_modules', '@nestjs', 'cli', 'bin', 'nest.js'), 'start', '--watch'], url: API, port: 3000 },
    { name: 'frontend', dir: FRONT, args: [path.join('node_modules', 'next', 'dist', 'bin', 'next'), 'dev', '-p', '3001'], url: APP, port: 3001 },
  ];
  let closing = false;
  const closeAll = () => { closing = true; parts.forEach(p => p.child && p.child.exitCode === null && kill(p.child.pid)); };
  let failed;
  const crash = new Promise((_, no) => { failed = no; });
  crash.catch(() => undefined);
  let running = false;
  const launch = (p, again) => {
    const out = fs.openSync(p.log, again ? 'a' : 'w');
    // the full path, so that a copy left behind can be told apart from other programs
    p.child = spawn(process.execPath, [path.join(p.dir, p.args[0]), ...p.args.slice(1)], { cwd: p.dir, stdio: ['ignore', out, out] });
    fs.closeSync(out);
    p.child.on('error', e => failed(new Stop(`The ${p.name} couldn't start: ${e.message}`)));
    p.child.on('exit', () => void stopped(p));
  };
  /** one half stopped by itself: it is started again and the other half stays on. Not endlessly: 3 times in 10 minutes */
  const stopped = async p => {
    if (closing) return;
    p.stops = [...(p.stops || []).filter(t => Date.now() - t < 10 * 60000), Date.now()];
    if (!running || p.stops.length > 3) { failed(new Stop(`The ${p.name} stopped. Its last lines (all of them: logs\\${p.name}.log):\n${lastLines(p.log)}`)); return; }
    say(`The ${p.name} stopped. Starting it again...`);
    // a part of it can be left behind and still hold the port
    programs().filter(x => x.ours && x.port === p.port).forEach(x => kill(x.pid));
    await wait(1500);
    if (!closing) launch(p, true);
  };
  for (const p of parts) { p.log = path.join(LOGS, `${p.name}.log`); launch(p); }
  process.on('SIGINT', () => { closeAll(); process.exit(0); });
  process.on('SIGTERM', () => { closeAll(); process.exit(0); });
  process.on('exit', closeAll);

  say('Starting the app (up to a minute, longer the first time)...');
  const ready = async p => {
    const until = Date.now() + 5 * 60000;
    while (!(await answers(p.url, 120000))) {
      if (Date.now() > until) throw new Stop(`The ${p.name} didn't start in 5 minutes. Its last lines (all of them: logs\\${p.name}.log):\n${lastLines(p.log)}`);
      await wait(1000);
    }
    say(`${p.name === 'backend' ? 'Backend ' : 'Frontend'} ready`);
  };
  try {
    await Promise.race([crash, Promise.all(parts.map(ready))]);
    running = true;
    process.title = 'CineAI Studio (keep open)'; // Next.js puts its own name there
    openBrowser();
    say();
    say(`CineAI Studio is running:  ${APP}`);
    say('Keep this window open while you use it. Close it to stop the app.');
    await crash;
  } catch (e) { closeAll(); programs().filter(p => p.ours).forEach(p => kill(p.pid)); throw e; }
}

/* ── first time on a computer ───────────────────────────────────────────── */

async function install() {
  // it can't be updated while it runs
  const busy = programs().filter(p => p.ours);
  if (busy.length) { say('Closing the running app first...'); busy.forEach(p => kill(p.pid)); await wait(1500); }
  prepare();

  const lines = readline.createInterface({ input: process.stdin });
  const queue = [], waiting = [];
  let ended = false;
  lines.on('line', l => (waiting.length ? waiting.shift()(l) : queue.push(l)));
  lines.on('close', () => { ended = true; waiting.splice(0).forEach(f => f('')); });
  const ask = q => { process.stdout.write(`  ${q}`); return queue.length ? Promise.resolve(queue.shift()) : ended ? Promise.resolve('') : new Promise(r => waiting.push(r)); };

  if (!tmdbKey()) {
    say();
    say('The app needs a free TMDB key: it brings the films, posters and dates.');
    say('Get it at  https://www.themoviedb.org/settings/api  (sign up, then copy "API Key").');
    for (;;) {
      const key = (await ask('Paste it here and press Enter (or just Enter to do it later): ')).trim();
      if (!key) { say('Skipped. Run install.bat again when you have it.'); break; }
      if (!/^[0-9a-f]{32}$/i.test(key)) { say('That does not look right: it is 32 letters and numbers (not the long "Read Access Token").'); continue; }
      const ok = await fetch(`https://api.themoviedb.org/3/configuration?api_key=${key}`, { signal: AbortSignal.timeout(15000) }).then(r => r.status !== 401, () => null);
      if (ok === false) { say('TMDB does not know this key. Copy it once more.'); continue; }
      const old = read(ENV);
      const line = `TMDB_API_KEY=${key}`;
      fs.writeFileSync(ENV, /^\s*TMDB_API_KEY\s*=.*$/m.test(old) ? old.replace(/^\s*TMDB_API_KEY\s*=.*$/m, line) : `${old.trimEnd()}\n${line}\n`);
      say(ok ? 'The key works. Saved.' : 'Saved (TMDB could not be reached to check it).');
      break;
    }
  }
  if (WIN) {
    say();
    if (/^y/i.test((await ask('Put a "CineAI Studio" shortcut on the desktop? (Y/N) ')).trim())) {
      const ps = '$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "CineAI Studio.lnk")); $s.TargetPath=$env:CINEAI_BAT; $s.WorkingDirectory=$env:CINEAI_ROOT; $s.IconLocation="$env:SystemRoot\\System32\\imageres.dll,18"; $s.Save()';
      const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, CINEAI_BAT: path.join(ROOT, 'start.bat'), CINEAI_ROOT: ROOT }, windowsHide: true });
      say(r.status === 0 ? 'Done.' : 'That did not work. You can always double-click start.bat instead.');
    }
  }
  say();
  say('Everything is installed.');
  const go = /^y/i.test((await ask('Start the app now? (Y/N) ')).trim());
  lines.close();
  if (go) await start();
  else say('Double-click start.bat whenever you want to use it.');
}

/* ───────────────────────────────────────────────────────────────────────── */

const mode = process.argv[2] === 'install' ? install : start;
console.log('\n  === CineAI Studio ===\n');
// (not process.exit at once: Node on Windows crashes when a web request is just closing)
const end = code => { process.exitCode = code; setTimeout(() => process.exit(code), 1500).unref(); };
mode().then(() => end(0), e => {
  console.error(`\n  ${e instanceof Stop ? e.message : e.stack}\n`);
  end(1);
});
