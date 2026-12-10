'use strict';
/*
 * Tests de la page dans un vrai navigateur (Chrome, sinon Edge), sans fenêtre.
 * Profil temporaire et micro simulé : rien ne touche aux discussions ni au micro de l'utilisateur.
 * Choisir le navigateur : NAVIGATEUR=edge npm test (ou chrome). Sans navigateur trouvé, ces tests sont sautés.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');
const { findBrowser, launch } = require('../outils/navigateur.js');

const bin = findBrowser(process.env.NAVIGATEUR);
const skip = !bin ? 'Chrome ou Edge introuvable' : typeof WebSocket !== 'function' ? 'Node 22 ou plus récent requis pour piloter le navigateur' : false;
let server, browser, url, dlDir;

// Faux Claude : un rapport fixe, ou, pour le nettoyage, une réponse ligne par ligne avec des pièges voulus.
const demandes = [];
function cerveau(prompt, tier, onDelta) {
  demandes.push(prompt);
  let texte = '## En bref\nRéponse de test.\n\n## Décisions\n- Aucune décision prise';
  if (prompt.startsWith('Tu nettoies')) {
    texte = prompt.split('Lignes :\n')[1].split('\n').map(l => {
      const [n, ...r] = l.split('| '); const ligne = r.join('| ');
      if (ligne.includes('oubliée')) return null;                                    // Claude saute une ligne
      if (ligne.includes('inventée')) return n + '| ' + ligne + ' et patati'.repeat(20); // Claude brode
      return n + '| ' + ligne.replace('carime', 'Karim').replace(/^./, c => c.toUpperCase()) + '.';
    }).filter(Boolean).join('\n');
  }
  if (prompt.startsWith('Tu traduis en anglais')) {
    texte = prompt.split('Lignes :\n')[1].split('\n').map(l => {
      const [n, ...r] = l.split('| '); const ligne = r.join('| ');
      return ligne.includes('oubliée') ? null : n + '| EN ' + ligne;                  // Claude saute une ligne
    }).filter(Boolean).join('\n');
  }
  return { done: new Promise(r => setTimeout(() => { onDelta(texte); r(); }, 5)), cancel() {} };
}

test.before(async () => {
  if (skip) return;
  server = createServer({ brain: cerveau });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  url = 'http://127.0.0.1:' + server.address().port + '/';
  browser = await launch(bin);
  dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sky-transcript-dl-'));
  await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
});
test.after(async () => {
  if (skip) return;
  await browser.close(); server.close();
  fs.rmSync(dlDir, { recursive: true, force: true });
});

// Une page neuve, stockage vidé.
async function fresh() {
  const p = await browser.open(url);
  await p.eval('localStorage.clear()');
  await p.reload();
  return p;
}
const MICRO_ACTIF = `document.querySelector('#b-mic').textContent.startsWith('Micro actif')`;
const rows = p => p.eval(`[...document.querySelectorAll('#segs .seg')].map(r => r.querySelector('.who').textContent + ' | ' + r.querySelector('.txt').textContent)`);
const type = (p, text) => p.eval(`(() => { document.querySelector('#addIn').value = ${JSON.stringify(text)}; document.querySelector('#addForm').requestSubmit(); })()`);
const stored = (p, key = 'souffleur.session') => p.eval(`JSON.parse(localStorage.getItem(${JSON.stringify(key)}))`);
const hidden = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)}).classList.contains('hide')`);
async function start(p, title = '') {
  await p.eval(`document.querySelector('#f-title').value = ${JSON.stringify(title)}`);
  await p.click('#b-start');
  await p.until(MICRO_ACTIF);
}
async function waitFile(prefix) {
  const end = Date.now() + 10000;
  for (;;) {
    const f = fs.readdirSync(dlDir).find(n => n.startsWith(prefix) && n.endsWith('.txt'));
    if (f) return fs.readFileSync(path.join(dlDir, f), 'utf8');
    if (Date.now() > end) throw new Error('Fichier non téléchargé : ' + prefix);
    await new Promise(r => setTimeout(r, 50));
  }
}

test('écrit ce qui est dit ou tapé, et le garde après un rechargement', { skip }, async () => {
  const p = await fresh();
  await start(p, 'Point avec Martin');
  await p.eval(`__sr.dire('bonjour à', false)`);
  assert.strictEqual(await p.text('#partialTxt'), 'bonjour à');
  await p.eval(`__sr.dire('Bonjour à tous')`);
  await type(p, 'Phrase tapée');
  assert.deepStrictEqual(await rows(p), ['— | Bonjour à tous', '— | Phrase tapée']);
  assert.ok(await hidden(p, '#partial'));
  await p.reload();
  assert.deepStrictEqual(await rows(p), ['— | Bonjour à tous', '— | Phrase tapée']);
  assert.match(await p.text('#status'), /^Enregistrement arrêté : Point avec Martin/);
  await p.close();
});

test('micro en panne : alerte visible, puis reprise toute seule', { skip }, async () => {
  const p = await fresh();
  await start(p);
  await p.eval(`__sr.panne = 'network'; __sr.couper('network')`);
  await p.until(`!document.querySelector('#micAlert').classList.contains('hide')`, 8000);
  assert.match(await p.text('#micAlert'), /Le micro n'écrit plus rien/);
  assert.match(await p.eval('document.title'), /^⚠ Micro arrêté/);
  assert.strictEqual(await p.text('#b-mic'), 'Micro : nouvel essai…');
  // Pendant la panne, l'alerte ne disparaît pas entre deux essais.
  await new Promise(r => setTimeout(r, 2500));
  assert.ok(!(await hidden(p, '#micAlert')));
  await p.eval(`__sr.panne = null`);
  await p.until(MICRO_ACTIF, 8000);
  await p.eval(`__sr.dire('me revoilà')`);
  assert.ok(await hidden(p, '#micAlert'));
  assert.strictEqual(await p.eval('document.title'), 'Sky-Transcript');
  assert.deepStrictEqual(await rows(p), ['— | me revoilà']);
  await p.close();
});

test('micro refusé en cours de route : alerte et arrêt', { skip }, async () => {
  const p = await fresh();
  await start(p);
  await p.eval(`__sr.couper('not-allowed')`);
  await p.until(`!document.querySelector('#micAlert').classList.contains('hide')`);
  assert.match(await p.text('#micAlert'), /ne l'autorise plus/);
  assert.strictEqual(await p.text('#b-mic'), 'Activer le micro');
  await p.close();
});

test('mode haut-parleur : micro ouvert sans réduction du bruit, choix retenu', { skip }, async () => {
  const p = await fresh();
  await start(p);
  assert.ok(!(await hidden(p, '#b-hp')), 'le bouton doit être proposé dans Chrome et Edge récents');
  assert.strictEqual(await p.eval('__sr.piste'), null);
  const piste = `(() => { const t = __sr.piste; if (!t) return null; const s = t.getSettings(); return { kind: t.kind, etat: t.readyState, bruit: s.noiseSuppression, echo: s.echoCancellation, volume: s.autoGainControl } })()`;
  const ACTIF = `document.querySelector('#b-hp').classList.contains('on') && __sr.piste && __sr.piste.readyState === 'live' && ${MICRO_ACTIF}`;
  await p.click('#b-hp');
  await p.until(ACTIF);
  assert.deepStrictEqual(await p.eval(piste), { kind: 'audio', etat: 'live', bruit: false, echo: false, volume: true });
  assert.strictEqual(await p.text('#b-hp'), 'Mode haut-parleur activé : arrêter');
  assert.match(await p.text('#micNote'), /^Mode haut-parleur/);
  await p.eval(`__sr.dire('voix du téléphone')`);
  assert.deepStrictEqual(await rows(p), ['— | voix du téléphone']);
  // À l'arrêt le micro est rendu ; à la reprise le mode revient tout seul.
  await p.click('#b-stop');
  assert.strictEqual(await p.eval(`__sr.piste.readyState`), 'ended');
  await p.click('#b-resume');
  await p.until(ACTIF);
  // Un second clic revient au micro ordinaire du navigateur et oublie le choix.
  await p.click('#b-hp');
  await p.until(`!document.querySelector('#b-hp').classList.contains('on') && __sr.piste === null && ${MICRO_ACTIF}`);
  assert.strictEqual(await p.eval(`localStorage.getItem('souffleur.hp')`), null);
  await p.close();
});

test('corriger une phrase, la supprimer, dire qui a parlé', { skip }, async () => {
  const p = await fresh();
  await start(p);
  await type(p, 'premiere frase');
  await type(p, 'deuxième phrase');
  const who = n => p.eval(`document.querySelectorAll('#segs [data-who]')[${n}].click()`);
  const people = v => p.eval(`(() => { const i = document.querySelector('#f-people'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('change')); })()`);

  // Sans prénom : —, Moi, Autre, puis retour au tiret.
  await who(0); await who(0);
  assert.deepStrictEqual(await rows(p), ['Autre | premiere frase', '— | deuxième phrase']);
  // Un seul prénom : « Autre » prend ce prénom.
  await people('Martin');
  assert.deepStrictEqual(await rows(p), ['Martin | premiere frase', '— | deuxième phrase']);
  // Plusieurs prénoms : ils s'ajoutent au cycle de l'étiquette.
  await people(' Martin ; Julie, Martin ');
  assert.strictEqual(await p.eval(`document.querySelector('#f-people').value`), 'Martin, Julie');
  await who(0); await who(0);
  assert.deepStrictEqual(await rows(p), ['Julie | premiere frase', '— | deuxième phrase']);
  await who(0);
  assert.deepStrictEqual(await rows(p), ['— | premiere frase', '— | deuxième phrase']);
  await who(0); await who(0); await who(0);

  // Corriger le texte.
  await p.eval(`document.querySelectorAll('#segs [data-edit]')[0].click()`);
  await p.eval(`(() => { const f = document.querySelector('#segs .ed'); f.querySelector('input').value = 'Première phrase'; f.requestSubmit(); })()`);
  assert.deepStrictEqual(await rows(p), ['Martin | Première phrase', '— | deuxième phrase']);
  // Annuler ne change rien.
  await p.eval(`document.querySelectorAll('#segs [data-edit]')[0].click()`);
  await p.eval(`(() => { const f = document.querySelector('#segs .ed'); f.querySelector('input').value = 'autre chose'; f.querySelector('[data-cancel]').click(); })()`);
  assert.deepStrictEqual(await rows(p), ['Martin | Première phrase', '— | deuxième phrase']);
  // Supprimer demande deux clics.
  await p.eval(`document.querySelectorAll('#segs [data-edit]')[1].click()`);
  await p.click('#segs [data-del]');
  assert.strictEqual((await stored(p)).segs.length, 2);
  await p.click('#segs [data-del]');
  assert.deepStrictEqual(await rows(p), ['Martin | Première phrase']);

  // Une phrase qui arrive pendant qu'on corrige ne ferme pas la correction.
  await p.eval(`document.querySelectorAll('#segs [data-edit]')[0].click()`);
  await p.eval(`__sr.dire('phrase arrivée entre-temps')`);
  assert.ok(await p.eval(`!!document.querySelector('#segs .ed input')`));
  await p.click('#segs [data-cancel]');

  await p.reload();
  assert.deepStrictEqual(await rows(p), ['Martin | Première phrase', '— | phrase arrivée entre-temps']);
  assert.deepStrictEqual((await stored(p)).people, ['Martin', 'Julie']);
  await p.close();
});

test('nettoyer la transcription : corrige, garde l\'origine, refuse les réponses douteuses', { skip }, async () => {
  const p = await fresh();
  await start(p);
  await p.eval(`(() => { const i = document.querySelector('#f-terms'); i.value = ' Karim ; clôture annuelle '; i.dispatchEvent(new Event('change')); })()`);
  await type(p, 'bonjour carime on commence');
  await type(p, 'une ligne oubliée par claude');
  await type(p, 'une ligne inventée');
  assert.ok(await hidden(p, '#b-clean'), 'pas de nettoyage pendant l\'enregistrement');
  await p.click('#b-stop');
  demandes.length = 0;
  await p.click('#b-clean');
  await p.until(`document.querySelector('#tmsg').textContent.startsWith('Nettoyage terminé')`);
  assert.match(await p.text('#tmsg'), /^Nettoyage terminé : 1 phrase corrigée\./);
  assert.deepStrictEqual(await rows(p), ['— | Bonjour Karim on commence.', '— | une ligne oubliée par claude', '— | une ligne inventée']);
  assert.match(demandes[0], /Mots à connaître[^\n]*: Karim, clôture annuelle\n/);
  assert.strictEqual((await stored(p)).segs[0].orig, 'bonjour carime on commence');
  assert.strictEqual(await p.eval(`document.querySelector('#segs .txt').title`), 'Avant nettoyage : bonjour carime on commence');
  // Les mots à connaître partent aussi dans la consigne du rapport, et restent après rechargement.
  await p.click('#b-report');
  await p.until(`(JSON.parse(localStorage.getItem('souffleur.session')) || {}).report`);
  assert.match(demandes[demandes.length - 1], /Mots à connaître[^\n]*: Karim, clôture annuelle\n/);
  await p.reload();
  await p.eval(`location.hash = 'discussion'`);
  assert.strictEqual(await p.eval(`document.querySelector('#f-terms').value`), 'Karim, clôture annuelle');
  assert.deepStrictEqual(await rows(p), ['— | Bonjour Karim on commence.', '— | une ligne oubliée par claude', '— | une ligne inventée']);
  // Revenir au texte d'origine : deux clics.
  await p.click('#b-orig');
  assert.strictEqual((await rows(p))[0], '— | Bonjour Karim on commence.');
  await p.click('#b-orig');
  assert.deepStrictEqual(await rows(p), ['— | bonjour carime on commence', '— | une ligne oubliée par claude', '— | une ligne inventée']);
  assert.strictEqual((await stored(p)).segs[0].orig, undefined);
  assert.ok(await hidden(p, '#b-orig'));
  await p.close();
});

test('nettoyer une longue transcription : par lots, toutes les phrases y passent', { skip }, async () => {
  const p = await fresh();
  await p.eval(`localStorage.setItem('souffleur.session', JSON.stringify({ title: 'Longue', startedAt: Date.now() - 600000, elapsed: 600000,
    segs: Array.from({ length: 250 }, (_, i) => ({ id: i + 1, sp: null, text: 'phrase numéro ' + i, at: i * 2000 })), report: '', reportEn: '' }))`);
  await p.reload();
  demandes.length = 0;
  await p.click('#b-clean');
  await p.until(`document.querySelector('#tmsg').textContent.startsWith('Nettoyage terminé')`, 15000);
  assert.strictEqual(demandes.length, 3, '250 phrases par lots de 120 : trois demandes');
  assert.match(await p.text('#tmsg'), /^Nettoyage terminé : 250 phrases corrigées\./);
  const lignes = await rows(p);
  assert.strictEqual(lignes[0], '— | Phrase numéro 0.');
  assert.strictEqual(lignes[249], '— | Phrase numéro 249.');
  await p.close();
});

test('volet anglais : chaque phrase traduite en face, au fur et à mesure, seulement volet ouvert', { skip }, async () => {
  const p = await fresh();
  const en = () => p.eval(`[...document.querySelectorAll('#segs .seg .en')].map(c => c.textContent)`);
  const traduites = n => p.until(`(JSON.parse(localStorage.getItem('souffleur.session')).segs.filter(s => s.en != null).length) === ${n}`, 10000);
  await start(p);
  demandes.length = 0;
  await type(p, 'bonjour à tous');
  await type(p, 'une ligne oubliée par claude');
  await new Promise(r => setTimeout(r, 600));
  assert.strictEqual(demandes.length, 0, 'volet fermé : rien ne part');
  assert.ok(await hidden(p, '#cols'));
  assert.deepStrictEqual(await en(), []);
  // On ouvre le volet : les phrases déjà là sont traduites, une ligne oubliée par Claude reçoit un tiret.
  await p.click('#b-tren');
  assert.ok(!(await hidden(p, '#cols')));
  await traduites(2);
  assert.deepStrictEqual(await en(), ['EN bonjour à tous', '—']);
  assert.strictEqual(demandes.length, 1, 'les deux phrases partent dans la même demande');
  // Une phrase dite ensuite est traduite toute seule, avec les précédentes en contexte.
  await p.eval(`__sr.dire('on parle de la facturation')`);
  assert.strictEqual((await en())[2], '…');
  await traduites(3);
  assert.strictEqual((await en())[2], 'EN on parle de la facturation');
  assert.match(demandes[1], /contexte seulement[^\n]*\nbonjour à tous\nune ligne oubliée par claude\n\nLignes :\n1\| on parle de la facturation$/);
  // Corriger une phrase refait sa traduction.
  await p.eval(`document.querySelector('#segs .seg [data-edit]').click()`);
  await p.eval(`(() => { const f = document.querySelector('#segs .ed'); f.querySelector('input').value = 'bonsoir à tous'; f.requestSubmit(); })()`);
  await p.until(`document.querySelector('#segs .seg .en').textContent === 'EN bonsoir à tous'`, 10000);
  // Le téléchargement porte les deux langues ; tout reste après rechargement, volet compris.
  await p.click('#b-stop');
  await p.click('#b-dlt');
  assert.match(await waitFile('transcription-discussion'), /bonsoir à tous[\s\S]*# English version\n\n\[00:0\d\] EN bonsoir à tous\n/);
  await p.reload();
  assert.deepStrictEqual(await en(), ['EN bonsoir à tous', '—', 'EN on parle de la facturation']);
  // Volet fermé : la colonne disparaît, les traductions restent gardées.
  await p.click('#b-tren');
  assert.deepStrictEqual(await en(), []);
  assert.strictEqual((await stored(p)).segs[2].en, 'EN on parle de la facturation');
  assert.strictEqual(await p.eval(`localStorage.getItem('souffleur.en')`), null);
  await p.close();
});

test('rapport, traduction, et deux clics pour les refaire', { skip }, async () => {
  const p = await fresh();
  await start(p, 'Essai');
  await type(p, 'On décide de livrer lundi.');
  await p.click('#b-stop');
  await p.click('#b-report');
  await p.until(`(JSON.parse(localStorage.getItem('souffleur.session')) || {}).report`);
  assert.match(await p.eval(`document.querySelector('#doc').innerHTML`), /<h3>En bref<\/h3><p>Réponse de test\.<\/p><h3>Décisions<\/h3><ul><li>Aucune décision prise<\/li><\/ul>/);
  await p.click('#b-en');
  await p.until(`(JSON.parse(localStorage.getItem('souffleur.session')) || {}).reportEn`);
  assert.ok(!(await hidden(p, '#tabs')));
  // Un seul clic sur « Refaire » ne remplace rien.
  await p.click('#b-make');
  assert.match(await p.text('#b-make'), /^Cliquer encore/);
  await new Promise(r => setTimeout(r, 300));
  assert.ok((await stored(p)).reportEn, 'la traduction doit être encore là après un seul clic');
  // Le second clic refait le rapport et retire la traduction, devenue périmée.
  await p.click('#b-make');
  await p.until(`(() => { const d = JSON.parse(localStorage.getItem('souffleur.session')); return d.report && !d.reportEn })()`);
  assert.strictEqual(await p.text('#b-make'), 'Refaire le rapport');
  await p.close();
});

test('discussions précédentes : garder, rouvrir, supprimer', { skip }, async () => {
  const p = await fresh();
  const hist = () => p.eval(`[...document.querySelectorAll('#histList .hrow b')].map(b => b.textContent)`);
  await start(p, 'Réunion A');
  await type(p, 'phrase de A');
  await p.click('#b-archive');
  assert.ok(!(await hidden(p, '#startbox')));
  assert.deepStrictEqual(await hist(), ['Réunion A']);
  assert.strictEqual(await stored(p), null);
  await new Promise(r => setTimeout(r, 5)); // deux discussions ne démarrent pas dans la même milliseconde
  await start(p, 'Réunion B');
  await type(p, 'phrase de B');
  await p.click('#b-archive');
  assert.deepStrictEqual(await hist(), ['Réunion B', 'Réunion A']);
  // Rouvrir A : elle redevient la discussion affichée, arrêtée, avec sa phrase.
  await p.eval(`document.querySelectorAll('#histList [data-open]')[1].click()`);
  assert.deepStrictEqual(await rows(p), ['— | phrase de A']);
  assert.match(await p.text('#status'), /^Enregistrement arrêté : Réunion A/);
  await p.reload();
  assert.deepStrictEqual(await rows(p), ['— | phrase de A']);
  // Réinitialiser efface A pour de bon (deux clics) ; B reste dans la liste.
  await p.click('#b-new');
  assert.ok((await stored(p)), 'un seul clic ne doit rien effacer');
  await p.click('#b-new');
  assert.deepStrictEqual(await hist(), ['Réunion B']);
  // Supprimer B de la liste : deux clics.
  await p.click('#histList [data-drop]');
  assert.deepStrictEqual(await hist(), ['Réunion B']);
  await p.click('#histList [data-drop]');
  assert.deepStrictEqual(await hist(), []);
  assert.ok(await hidden(p, '#hist'));
  // Une discussion vide n'encombre pas la liste.
  await start(p, 'Vide');
  await p.click('#b-archive');
  assert.deepStrictEqual(await hist(), []);
  await p.close();
});

test('changer de discussion pendant la rédaction : le rapport ne tombe pas dans la nouvelle', { skip }, async () => {
  const p = await fresh();
  await start(p, 'Ancienne');
  await type(p, 'phrase');
  await p.click('#b-stop');
  await p.eval(`(() => { location.hash = 'rapport'; document.querySelector('#b-make').click(); document.querySelector('#b-archive').click(); })()`);
  await new Promise(r => setTimeout(r, 500));
  assert.strictEqual(await stored(p), null);
  assert.doesNotMatch(await p.eval(`document.querySelector('#doc').innerHTML`), /Réponse de test/);
  await p.close();
});

test('boutons Télécharger : transcription et rapport', { skip }, async () => {
  const p = await fresh();
  await start(p, 'Été à Paris');
  await type(p, 'Une phrase à garder.');
  await p.click('#b-stop');
  await p.click('#b-dlt');
  const t = await waitFile('transcription-ete-a-paris-');
  assert.ok(t.startsWith('﻿Été à Paris · '), 'en-tête et accents du fichier');
  assert.match(t, /\[00:0\d\] Une phrase à garder\.$/);
  await p.click('#b-report');
  await p.until(`(JSON.parse(localStorage.getItem('souffleur.session')) || {}).report`);
  await p.click('#b-dl');
  assert.match(await waitFile('rapport-ete-a-paris-'), /## En bref\nRéponse de test\./);
  await p.close();
});

test('impression : seule la feuille du rapport sort, et le PDF se fabrique', { skip }, async () => {
  const p = await fresh();
  await start(p, 'Essai');
  await type(p, 'phrase');
  await p.click('#b-stop');
  await p.click('#b-report');
  await p.until(`(JSON.parse(localStorage.getItem('souffleur.session')) || {}).report`);
  await p.cdp('Emulation.setEmulatedMedia', { media: 'print' });
  const shown = sel => p.eval(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).display !== 'none'`);
  for (const sel of ['.top', '.rep .head', '#v-discussion']) assert.ok(!(await shown(sel)), sel + ' ne doit pas sortir à l\'impression');
  for (const sel of ['.sheet', '#r-title', '#doc']) assert.ok(await shown(sel), sel + ' doit sortir à l\'impression');
  const pdf = await p.pdf();
  assert.strictEqual(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(pdf.length > 3000, 'PDF trop petit : ' + pdf.length + ' octets');
  await p.close();
});

test('longue discussion : la page reste rapide', { skip }, async () => {
  const p = await fresh();
  await p.eval(`localStorage.setItem('souffleur.session', JSON.stringify({ title: 'Longue', startedAt: Date.now() - 7200000, elapsed: 7200000,
    segs: Array.from({ length: 3000 }, (_, i) => ({ id: i + 1, sp: i % 2 ? 'moi' : 'autre', text: 'Phrase numéro ' + i + ' assez longue pour ressembler à une vraie phrase dite en réunion.', at: i * 2400 })), report: '', reportEn: '' }))`);
  await p.reload();
  assert.strictEqual(await p.eval(`document.querySelectorAll('#segs .seg').length`), 3000);
  await p.click('#b-resume');
  await p.until(MICRO_ACTIF);
  const parMot = await p.eval(`(() => { const t = performance.now(); for (let i = 0; i < 50; i++) __sr.dire('mot en cours ' + i, false); return (performance.now() - t) / 50 })()`);
  const parPhrase = await p.eval(`(() => { const t = performance.now(); for (let i = 0; i < 20; i++) __sr.dire('phrase finie ' + i, true); return (performance.now() - t) / 20 })()`);
  // Avant la correction : environ 90 ms par mot entendu avec 3 000 phrases.
  assert.ok(parMot < 10, 'trop lent par mot entendu : ' + parMot.toFixed(1) + ' ms');
  assert.ok(parPhrase < 40, 'trop lent par phrase : ' + parPhrase.toFixed(1) + ' ms');
  assert.strictEqual(await p.eval(`document.querySelectorAll('#segs .seg').length`), 3020);
  await p.close();
});
