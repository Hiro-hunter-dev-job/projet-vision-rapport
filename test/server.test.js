'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createServer } = require('../server.js');

function listen(opts) {
  return new Promise(resolve => { const s = createServer(opts); s.listen(0, '127.0.0.1', () => resolve(s)); });
}
// http.request plutôt que fetch : fetch interdit de choisir les en-têtes Host et Origin.
function call(server, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, method, path, headers }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8'), chunks: chunks.length }));
    });
    req.on('error', reject); req.end(body);
  });
}
const post = (server, body, headers = {}) => call(server, { method: 'POST', path: '/api/sample', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('sert la page et le remplaçant local de claude.ai', async () => {
  const s = await listen({ fake: true });
  try {
    const page = await call(s);
    assert.strictEqual(page.status, 200);
    assert.match(page.text, /<title>Sky-Transcript<\/title>/);
    assert.match(page.text, /claude-local\.js/);
    assert.strictEqual((await call(s, { path: '/claude-local.js' })).status, 200);
    assert.strictEqual((await call(s, { path: '/absent.txt' })).status, 404);
  } finally { s.close(); }
});

test('ne sort pas du dossier public', async () => {
  const s = await listen({ fake: true });
  try {
    for (const p of ['/../server.js', '/..%2Fserver.js', '/%2e%2e/package.json']) {
      const r = await call(s, { path: p });
      assert.ok(r.status === 403 || r.status === 404, p + ' -> ' + r.status);
      assert.doesNotMatch(r.text, /createServer|"scripts"/);
    }
  } finally { s.close(); }
});

test('annonce si le cerveau est disponible', async () => {
  const s = await listen({ fake: true });
  try { assert.deepStrictEqual(JSON.parse((await call(s, { path: '/api/health' })).text), { ok: true, brain: true, mode: 'test' }); } finally { s.close(); }
});

test('renvoie la réponse de Claude au fil de l\'eau', async () => {
  const s = await listen({ fake: true });
  try {
    const r = await post(s, { prompt: 'Bonjour', tier: 'quick' });
    assert.strictEqual(r.status, 200);
    assert.match(r.text, /^## En bref\nRéponse de test\.\n\n## Décisions\n- Aucune décision prise$/);
  } finally { s.close(); }
});

test('refuse les demandes vides, mal formées ou venues d\'un autre site', async () => {
  const s = await listen({ fake: true });
  try {
    assert.strictEqual((await post(s, { prompt: '  ' })).status, 400);
    assert.strictEqual((await call(s, { method: 'POST', path: '/api/sample', headers: { 'Content-Type': 'application/json' }, body: '{' })).status, 400);
    assert.strictEqual((await call(s, { method: 'POST', path: '/api/sample', headers: { 'Content-Type': 'text/plain' }, body: '{"prompt":"x"}' })).status, 415);
    assert.strictEqual((await post(s, { prompt: 'x' }, { Origin: 'https://exemple.com' })).status, 403);
    assert.strictEqual((await post(s, { prompt: 'x' }, { Host: 'exemple.com' })).status, 403);
    assert.strictEqual((await call(s, { path: '/api/sample' })).status, 405);
  } finally { s.close(); }
});

test('transmet les erreurs du cerveau avec leur code', async () => {
  const err = Object.assign(new Error('limite atteinte'), { code: 'rate_limited', status: 429 });
  const s = await listen({ brain: () => ({ done: Promise.reject(err), cancel() {} }) });
  try {
    const r = await post(s, { prompt: 'x' });
    assert.strictEqual(r.status, 429);
    assert.strictEqual(JSON.parse(r.text).code, 'rate_limited');
  } finally { s.close(); }
});

test('sans Claude Code, le dit clairement', async () => {
  const s = await listen({ fake: false, brain: null });
  try {
    if (s.skyTranscript.brain) return; // Claude Code est installé ici : cas couvert par l'essai réel
    assert.strictEqual((await post(s, { prompt: 'x' })).status, 503);
  } finally { s.close(); }
});
