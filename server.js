'use strict';
/*
 * Sky-Transcript : serveur local (Mac, Windows, Linux), sans dépendance.
 * - sert la page (dossier public/) sur http://127.0.0.1:4173
 * - /api/sample : envoie une demande à Claude en passant par Claude Code (`claude -p`),
 *   donc avec la connexion Claude déjà faite sur cet ordinateur, sans clé API.
 */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const HOST = '127.0.0.1';
const PUBLIC = path.join(__dirname, 'public');
const IS_WIN = process.platform === 'win32';
const MODELS = { quick: 'haiku', default: 'sonnet' };
const SYSTEM = 'You are a text engine. Follow the instructions of the user message exactly and reply with the requested text only.';
const MAX_BODY = 2 * 1024 * 1024;
const MAX_PARALLEL = 4;
const TIMEOUT_MS = 180000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

/* ---- Trouver Claude Code sur la machine ---- */
function findClaude() {
  const names = IS_WIN ? ['claude.exe', 'claude.cmd', 'claude.bat'] : ['claude'];
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  dirs.push(path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.claude', 'local'));
  if (!IS_WIN) dirs.push('/opt/homebrew/bin', '/usr/local/bin');
  const list = [];
  if (process.env.CLAUDE_BIN) list.push(process.env.CLAUDE_BIN);
  for (const d of dirs) for (const n of names) list.push(path.join(d, n));
  for (const f of list) { try { if (fs.statSync(f).isFile()) return f; } catch (e) { /* suivant */ } }
  return null;
}

/* ---- Le cerveau : une demande = un appel `claude -p`, texte renvoyé au fil de l'eau ---- */
function fakeBrain(prompt, tier, onDelta) {
  const parts = ['INTENTION: Être rassuré avant de ', "s'engager.\nRÉPONSE: Réponse de test.\n", 'VIGILANCE: —'];
  let i = 0;
  return {
    done: new Promise(resolve => { const t = setInterval(() => { onDelta(parts[i++]); if (i >= parts.length) { clearInterval(t); resolve(); } }, 5); }),
    cancel() {}
  };
}

function claudeBrain(bin) {
  return function (prompt, tier, onDelta) {
    const shell = /\.(cmd|bat)$/i.test(bin);
    const q = s => (shell ? '"' + s + '"' : s);
    const args = ['-p', '--model', MODELS[tier] || MODELS.default, '--system-prompt', q(SYSTEM), '--tools', q(''),
      '--strict-mcp-config', '--setting-sources', q(''), '--output-format', 'stream-json', '--include-partial-messages', '--verbose'];
    const child = spawn(shell ? '"' + bin + '"' : bin, args, { cwd: os.tmpdir(), shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '', errText = '', sent = false, failure = null;
    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { failure = fail('Claude met trop de temps à répondre.', 'timeout', 504); child.kill(); }, TIMEOUT_MS);
      child.on('error', e => { clearTimeout(timer); reject(fail('Impossible de lancer Claude Code : ' + e.message, 'unavailable', 503)); });
      child.stderr.on('data', d => { errText = (errText + d).slice(-2000); });
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => {
        buf += chunk;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1); if (line) handle(line); }
      });
      child.on('close', code => {
        clearTimeout(timer);
        if (buf.trim()) handle(buf.trim());
        if (failure) return reject(failure);
        if (code !== 0 && !sent) return reject(classify(errText || ('Claude Code a quitté avec le code ' + code)));
        resolve();
      });
      function handle(line) {
        let m; try { m = JSON.parse(line); } catch (e) { return; }
        if (m.type === 'stream_event' && m.event && m.event.type === 'content_block_delta' && m.event.delta && m.event.delta.type === 'text_delta') {
          sent = true; onDelta(m.event.delta.text);
        } else if (m.type === 'result') {
          if (m.is_error) failure = classify(String(m.result || m.subtype || 'erreur Claude'));
          else if (!sent && m.result) { sent = true; onDelta(String(m.result)); }
        }
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt, 'utf8');
    return { done, cancel() { try { child.kill(); } catch (e) { /* déjà arrêté */ } } };
  };
}
function fail(message, code, status) { const e = new Error(message); e.code = code; e.status = status; return e; }
function classify(msg) {
  if (/rate.?limit|usage limit|limit reached|overloaded|429|529/i.test(msg)) return fail(msg, 'rate_limited', 429);
  if (/log ?in|logged|auth|credential|401|403/i.test(msg)) return fail('Claude Code n\'est pas connecté : lance « claude » dans un terminal puis /login. (' + msg.slice(0, 200) + ')', 'not_granted', 401);
  return fail(msg.slice(0, 500), 'error', 502);
}

/* ---- Serveur HTTP ---- */
function createServer(opts = {}) {
  const fake = opts.fake != null ? opts.fake : process.env.SKY_TRANSCRIPT_FAKE === '1';
  const bin = fake ? null : findClaude();
  const brain = opts.brain || (fake ? fakeBrain : bin ? claudeBrain(bin) : null);
  let running = 0;

  function json(res, status, obj) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

  // Seule la page servie par ce serveur a le droit de l'appeler (pas un autre site ouvert dans le navigateur).
  function localOnly(req) {
    const host = String(req.headers.host || '');
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return false;
    const origin = req.headers.origin;
    return !origin || origin === 'http://' + host;
  }

  function serveStatic(req, res, urlPath) {
    let rel; try { rel = decodeURIComponent(urlPath); } catch (e) { return json(res, 400, { error: 'Adresse invalide' }); }
    if (rel === '/') rel = '/index.html';
    const file = path.join(PUBLIC, path.normalize(rel));
    if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return json(res, 403, { error: 'Interdit' });
    fs.readFile(file, (err, data) => {
      if (err) return json(res, 404, { error: 'Introuvable' });
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  }

  function sample(req, res) {
    if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) return json(res, 415, { error: 'JSON attendu', code: 'error' });
    const chunks = []; let size = 0, tooBig = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) tooBig = true; else chunks.push(c); });
    req.on('end', () => {
      if (tooBig) return json(res, 413, { error: 'Demande trop longue', code: 'error' });
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return json(res, 400, { error: 'JSON invalide', code: 'error' }); }
      const prompt = body && typeof body.prompt === 'string' ? body.prompt : '';
      if (!prompt.trim()) return json(res, 400, { error: 'Demande vide', code: 'error' });
      if (!brain) return json(res, 503, { error: 'Claude Code est introuvable sur cet ordinateur.', code: 'unavailable' });
      if (running >= MAX_PARALLEL) return json(res, 429, { error: 'Trop de demandes en même temps.', code: 'rate_limited' });
      running++;
      let started = false, finished = false;
      const job = brain(prompt, body.tier === 'quick' ? 'quick' : 'default', text => {
        if (finished || !text) return;
        if (!started) { started = true; res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); }
        res.write(text);
      });
      res.on('close', () => { if (!finished) job.cancel(); });
      job.done.then(() => {
        finished = true; running--;
        if (!started) return json(res, 502, { error: 'Réponse vide de Claude.', code: 'error' });
        res.end();
      }, err => {
        finished = true; running--;
        if (res.destroyed) return;
        if (!started) return json(res, err.status || 502, { error: err.message, code: err.code || 'error' });
        res.end();
      });
    });
  }

  const server = http.createServer((req, res) => {
    if (!localOnly(req)) return json(res, 403, { error: 'Accès refusé' });
    const urlPath = String(req.url || '/').split('?')[0];
    if (urlPath === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true, brain: !!brain, mode: fake ? 'test' : bin ? 'claude-code' : 'aucun' });
    if (urlPath === '/api/sample') return req.method === 'POST' ? sample(req, res) : json(res, 405, { error: 'Méthode refusée' });
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, urlPath);
    json(res, 405, { error: 'Méthode refusée' });
  });
  server.skyTranscript = { brain: !!brain, bin };
  return server;
}

function openBrowser(url) {
  const cmd = IS_WIN ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const c = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsHide: true }); c.on('error', () => {}); c.unref(); } catch (e) { /* on affiche l'adresse, ça suffit */ }
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 4173;
  const url = 'http://' + HOST + ':' + port + '/';
  const noOpen = process.argv.includes('--no-open') || process.env.NO_OPEN === '1';
  const server = createServer();
  server.on('error', e => {
    if (e.code === 'EADDRINUSE') { console.log('Sky-Transcript semble déjà lancé : ' + url); if (!noOpen) openBrowser(url); process.exit(0); }
    console.error('Erreur du serveur : ' + e.message); process.exit(1);
  });
  server.listen(port, HOST, () => {
    console.log('Sky-Transcript est prêt : ' + url);
    console.log(server.skyTranscript.brain ? 'Cerveau : Claude Code (' + server.skyTranscript.bin + ')' : 'ATTENTION : Claude Code est introuvable. Installe-le et connecte-toi (claude, puis /login), puis relance.');
    console.log('Ouvre cette adresse dans Chrome ou Edge pour avoir le micro. Ferme cette fenêtre pour arrêter.');
    if (!noOpen) openBrowser(url);
  });
}

module.exports = { createServer, findClaude };
