'use strict';
/*
 * Banc d'essai de la page : pilote Chrome ou Edge sans fenêtre, sans dépendance.
 * - profil temporaire : rien de commun avec le navigateur de l'utilisateur (ni ses discussions, ni son micro) ;
 * - micro simulé : la reconnaissance vocale du navigateur est remplacée par un faux que le test commande.
 * Sert aux tests (test/page.test.js) et aux mesures.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function findBrowser(kind) {
  if (!kind && process.env.BROWSER_BIN) return process.env.BROWSER_BIN;
  const pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const chrome = [...pf.map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const edge = [...pf.map(d => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/microsoft-edge'];
  const list = kind === 'edge' ? edge : kind === 'chrome' ? chrome : [...chrome, ...edge];
  for (const f of list) { try { if (fs.statSync(f).isFile()) return f; } catch (e) { /* suivant */ } }
  return null;
}

/* Faux micro : le test décide de ce que la reconnaissance vocale « entend » et des pannes qu'elle subit. */
const FAUX_MICRO = `(() => {
  const sr = window.__sr = { panne: null, demarrages: 0, cur: null };
  class FauxSR {
    start(piste) {
      sr.demarrages++; sr.cur = this; sr.piste = piste || null;
      setTimeout(() => {
        if (sr.panne) { if (this.onerror) this.onerror({ error: sr.panne }); if (this.onend) this.onend(); }
        else if (this.onstart) this.onstart();
      }, 0);
    }
    stop() { setTimeout(() => { if (this.onend) this.onend(); }, 0); }
  }
  sr.dire = (texte, fini = true) => { const r = [{ transcript: texte }]; r.isFinal = fini; sr.cur.onresult({ resultIndex: 0, results: [r] }); };
  sr.couper = erreur => { const c = sr.cur; if (c.onerror) c.onerror({ error: erreur }); if (c.onend) c.onend(); };
  for (const n of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, n, { value: FauxSR, configurable: true, writable: true });
})();`;

async function launch(bin, { extraArgs = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sky-transcript-test-'));
  const child = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...extraArgs, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => reject(new Error('Le navigateur ne répond pas : ' + err.slice(-300))), 20000);
    child.stderr.on('data', d => { err += d; const m = err.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(timer); resolve(m[1]); } });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('exit', c => { clearTimeout(timer); reject(new Error('Le navigateur a quitté (code ' + c + ') : ' + err.slice(-300))); });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('Connexion au navigateur impossible')); });
  let seq = 0;
  const waiting = new Map(), listeners = new Set();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(w.method + ' : ' + m.error.message)) : w.resolve(m.result); }
    else if (m.method) for (const f of listeners) f(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq; waiting.set(id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const once = (method, sessionId, ms = 15000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { listeners.delete(f); reject(new Error('Rien reçu : ' + method)); }, ms);
    const f = m => { if (m.method === method && (!sessionId || m.sessionId === sessionId)) { clearTimeout(timer); listeners.delete(f); resolve(m.params); } };
    listeners.add(f);
  });

  async function open(url, { fauxMicro = true } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    await cdp('Page.enable'); await cdp('Runtime.enable');
    if (fauxMicro) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: FAUX_MICRO });
    const page = {
      cdp,
      async goto(u) { const loaded = once('Page.loadEventFired', sessionId); await cdp('Page.navigate', { url: u }); await loaded; },
      async reload() { const loaded = once('Page.loadEventFired', sessionId); await cdp('Page.reload'); await loaded; },
      async eval(expression) {
        const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error('Erreur dans la page : ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
        return r.result.value;
      },
      // Attend qu'une expression devienne vraie dans la page.
      async until(expression, ms = 5000) {
        const end = Date.now() + ms;
        for (;;) { const v = await page.eval(expression); if (v) return v; if (Date.now() > end) throw new Error('Jamais vrai : ' + expression); await new Promise(r => setTimeout(r, 25)); }
      },
      click: sel => page.eval(`document.querySelector(${JSON.stringify(sel)}).click()`),
      text: sel => page.eval(`document.querySelector(${JSON.stringify(sel)}).textContent`),
      async pdf() { const r = await cdp('Page.printToPDF', { printBackground: true }); return Buffer.from(r.data, 'base64'); },
      close: () => send('Target.closeTarget', { targetId })
    };
    await page.goto(url);
    return page;
  }

  async function close() {
    try { await send('Browser.close'); } catch (e) { /* déjà fermé */ }
    await new Promise(r => { if (child.exitCode != null) return r(); child.once('exit', r); setTimeout(() => { try { child.kill(); } catch (e) { /* déjà arrêté */ } r(); }, 5000); });
    for (let i = 0; i < 10; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch (e) { await new Promise(r => setTimeout(r, 300)); } }
  }
  return { open, close, send, dir };
}

module.exports = { findBrowser, launch };
