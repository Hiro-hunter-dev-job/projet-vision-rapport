/*
 * Remplace, en local, les deux fonctions que claude.ai fournissait à la page :
 *  - 'sample'    : poser une question à Claude (ici via le serveur local, /api/sample)
 *  - 'dictation' : le micro (ici la reconnaissance vocale du navigateur, Chrome ou Edge)
 */
(function () {
  'use strict';
  const health = fetch('/api/health').then(r => r.json()).catch(() => null);

  async function sample(prompt, opts) {
    opts = opts || {};
    const r = await fetch('/api/sample', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: String(prompt), tier: opts.modelTier || 'default' }) });
    if (!r.ok) {
      let j = {}; try { j = await r.json(); } catch (e) { /* pas de détail */ }
      const err = new Error(j.error || ('Erreur ' + r.status)); err.code = j.code || (r.status === 429 ? 'rate_limited' : 'error'); throw err;
    }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      if (opts.onText) opts.onText({ text });
    }
    text += dec.decode();
    return { text };
  }

  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const subs = { partial: [], final: [], state: [], visio: [], raw: [] };
    /* Son de la visio : on mélange le micro (moi) et le son partagé (le client) en une seule piste donnée à la
       reconnaissance vocale, et on mesure le volume de chaque source pour savoir qui a parlé. */
    const SEUIL = 0.012;
    let mix = null, debutPhrase = null;
    const chromium = ((navigator.userAgentData && navigator.userAgentData.brands) || []).find(b => b.brand === 'Chromium');
    // Donner sa propre piste de son à la reconnaissance vocale n'existe que depuis Chromium 139.
    const canPiste = !!(chromium && +chromium.version >= 139 && navigator.mediaDevices);
    const canVisio = !!(canPiste && navigator.mediaDevices.getDisplayMedia);
    const canRaw = !!(canPiste && navigator.mediaDevices.getUserMedia);
    /* Mode haut-parleur : d'ordinaire le navigateur ouvre le micro lui-même, avec réduction du bruit et annulation d'écho,
       qui effacent une voix sortant d'un téléphone ou d'une enceinte. Ici on ouvre le micro sans ces deux filtres
       (le réglage automatique du volume reste, pour remonter un son faible) et on donne cette piste à la reconnaissance. */
    let brut = null;
    function stopRaw() {
      if (!brut) return;
      const b = brut; brut = null;
      b.stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
      emit('raw', { on: false }); relancer();
    }
    async function addRaw() {
      if (brut) return;
      const fail = code => { const e = new Error(code); e.code = code; return e; };
      if (!canRaw) throw fail('unsupported');
      stopVisio();
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
      catch (e) { throw fail(e && e.name === 'NotFoundError' ? 'no_microphone' : 'not_granted'); }
      if (mix || brut) { stream.getTracks().forEach(t => t.stop()); return; } // autre chose a démarré pendant la demande
      brut = { stream, track: stream.getAudioTracks()[0] };
      brut.track.onended = stopRaw; // micro débranché
      emit('raw', { on: true }); relancer();
    }
    function volume(an, buf) { an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); }
    function quiParle(debut, fin) {
      if (!mix) return null;
      let client = 0, moi = 0;
      for (const f of mix.mesures) { if (f.t < debut || f.t > fin) continue; if (f.s > SEUIL) client++; else if (f.m > SEUIL) moi++; }
      if (client + moi < 3) return null;
      return client >= moi ? 'autre' : 'moi';
    }
    function relancer() { if (want && rec) { try { rec.stop(); } catch (e) { /* relance au prochain tour */ } } }
    function stopVisio() {
      if (!mix) return;
      const m = mix; mix = null; clearInterval(m.timer);
      [m.sys, m.mic].forEach(st => st.getTracks().forEach(t => { t.onended = null; t.stop(); }));
      m.ac.close().catch(() => {});
      emit('visio', { on: false }); relancer();
    }
    async function addVisio() {
      if (mix) return;
      const fail = code => { const e = new Error(code); e.code = code; return e; };
      if (!canVisio) throw fail('unsupported');
      let sys;
      try { sys = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include' }); }
      catch (e) { throw fail(e && e.name === 'NotAllowedError' ? 'cancelled' : 'error'); }
      if (!sys.getAudioTracks().length) { sys.getTracks().forEach(t => t.stop()); throw fail('no_audio'); }
      let mic;
      try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } }); }
      catch (e) { sys.getTracks().forEach(t => t.stop()); throw fail('not_granted'); }
      const ac = new AudioContext(); await ac.resume();
      const dest = ac.createMediaStreamDestination();
      const branche = st => { const an = ac.createAnalyser(); an.fftSize = 1024; const src = ac.createMediaStreamSource(new MediaStream(st.getAudioTracks())); src.connect(an); src.connect(dest); return an; };
      const anMic = branche(mic), anSys = branche(sys), buf = new Float32Array(1024), mesures = [];
      const timer = setInterval(() => { const t = performance.now(); mesures.push({ t, m: volume(anMic, buf), s: volume(anSys, buf) }); while (mesures.length && mesures[0].t < t - 90000) mesures.shift(); }, 100);
      stopRaw(); // la visio a son propre micro, avec annulation d'écho
      mix = { ac, sys, mic, timer, mesures, track: dest.stream.getAudioTracks()[0] };
      sys.getTracks().forEach(t => { t.onended = stopVisio; }); // l'utilisateur a cliqué sur « Arrêter le partage »
      emit('visio', { on: true }); relancer();
    }
    const emit = (k, p) => subs[k].forEach(f => { try { f(p); } catch (e) { console.error(e); } });
    let rec = null, want = false, pending = null, fails = 0, lang = 'fr-FR';
    try { lang = localStorage.getItem('souffleur.lang') || lang; } catch (e) { /* stockage indisponible */ }
    let raison = null, stable = null;
    const settle = (ok, err) => { if (!pending) return; const p = pending; pending = null; ok ? p.res() : p.rej(err); };
    const refuse = code => { want = false; raison = code; const e = new Error(code); e.code = code; settle(false, e); };
    const repos = () => { const r = raison; raison = null; emit('state', r ? { state: 'idle', reason: r } : { state: 'idle' }); };
    /* Une panne du service vocal (internet coupé, le plus souvent) ne doit jamais arrêter l'écoute en silence :
       on réessaie tant que le micro est voulu, de plus en plus lentement, et on prévient la page dès la 3e panne d'affilée. */
    function retenter() {
      if (fails >= 3) emit('state', { state: 'retrying' });
      setTimeout(() => {
        if (!want) return repos();
        try { boot(); } catch (e) { fails++; retenter(); }
      }, fails < 3 ? 250 : Math.min(5000, 1000 * (fails - 2)));
    }

    function boot() {
      rec = new SR(); rec.lang = lang; rec.continuous = true; rec.interimResults = true;
      rec.onstart = () => {
        emit('state', { state: 'listening', fragile: fails >= 3 }); settle(true);
        // Après une série de pannes, l'écoute n'est jugée rétablie que si elle tient quelques secondes ou qu'une parole arrive.
        clearTimeout(stable); const moi = rec;
        if (fails) stable = setTimeout(() => { if (want && rec === moi && fails) { fails = 0; emit('state', { state: 'listening' }); } }, 4000);
      };
      rec.onresult = e => {
        if (fails) { fails = 0; clearTimeout(stable); emit('state', { state: 'listening' }); }
        let interim = '';
        const t = performance.now();
        if (debutPhrase == null) debutPhrase = t - 1500; // le premier mot arrive avec un peu de retard
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) { emit('final', { text: r[0].transcript.trim(), speaker: quiParle(debutPhrase, t) }); debutPhrase = null; } else interim += r[0].transcript;
        }
        if (interim) emit('partial', { text: interim });
      };
      rec.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') refuse('not_granted');
        else if (e.error === 'audio-capture') refuse('no_microphone');
        else if (e.error !== 'no-speech' && e.error !== 'aborted') fails++;
      };
      // Le navigateur coupe l'écoute tout seul après un silence : on la relance tant que le micro est voulu.
      rec.onend = () => { clearTimeout(stable); if (want) retenter(); else repos(); };
      debutPhrase = null;
      if (mix) rec.start(mix.track); else if (brut) rec.start(brut.track); else rec.start();
    }

    return {
      onPartial: f => { subs.partial.push(f); }, onFinal: f => { subs.final.push(f); }, onState: f => { subs.state.push(f); },
      start() { if (want) return Promise.resolve(); want = true; fails = 0; return new Promise((res, rej) => { pending = { res, rej }; try { boot(); } catch (e) { want = false; pending = null; rej(e); } }); },
      stop() { want = false; try { if (rec) rec.stop(); } catch (e) { /* déjà arrêté */ } return Promise.resolve(); },
      get lang() { return lang; },
      setLang(l) { lang = l; try { localStorage.setItem('souffleur.lang', l); } catch (e) { /* stockage indisponible */ } relancer(); },
      canVisio, addVisio, stopVisio, onVisio: f => { subs.visio.push(f); }, get visio() { return !!mix; },
      canRaw, addRaw, stopRaw, onRaw: f => { subs.raw.push(f); }, get raw() { return !!brut; }
    };
  }

  window.claude = {
    use: async name => {
      if (name === 'sample') { const h = await health; return h && h.brain ? sample : null; }
      if (name === 'dictation') return makeDictation();
      return null;
    }
  };
})();
