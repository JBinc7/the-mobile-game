/* =====================================================================
   FLOODLIGHTS ENGINE · real-time 3D stadium, players, ball and mini-games
   Built on three.js (loaded on demand). One overlay, one renderer, reused
   by every mode: Player Career matchdays, Training, the Arena, Manager
   highlights and Director of Football match reels.
   ===================================================================== */
const G3 = (()=>{
  const CDN = "https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js";
  const GZ = -52.5, GW = 3.66, GH = 2.44, GD = 2.1, BALL_R = 0.11;
  let T = null;                 // THREE namespace once loaded
  let loading = null, built = false, ui = null, renderer, scene, camera, clock, raf = 0, running = false;
  let W = {};                   // world objects
  let game = null;              // the active mini-game
  let slow = 1, shake = 0, quality = "high", audio = null, muted = false;
  let swipe = null, trail = [];
  const tmpV = () => new T.Vector3();
  const store = (()=>{ try{ return JSON.parse(localStorage.getItem("efp-3d")||"{}"); }catch(e){ return {}; } })();
  if (store.quality) quality = store.quality; if (store.muted) muted = true;
  let voice = !!store.voice, TTS = null;
  const persist = () => { try{ localStorage.setItem("efp-3d", JSON.stringify({quality, muted, voice})); }catch(e){} };

  /* ---------- loading ---------- */
  let ADD = null;                // addons: GLTFLoader, SkeletonUtils, post-processing
  function loadThree(onProgress){
    if (T) return Promise.resolve();
    if (loading) return loading;
    // preferred path: ES modules through the page's import map (three + addons, same instance)
    if (window.G3_ESM && HTMLScriptElement.supports && HTMLScriptElement.supports("importmap")){
      loading = (async()=>{
        onProgress && onProgress(.15);
        const three = await import("three"); T = three; onProgress && onProgress(.45);
        const [gl, su, ec, rp, ub, op] = await Promise.all(["loaders/GLTFLoader.js","utils/SkeletonUtils.js","postprocessing/EffectComposer.js","postprocessing/RenderPass.js","postprocessing/UnrealBloomPass.js","postprocessing/OutputPass.js"].map(f=>import("three/addons/"+f).catch(()=>null)));
        ADD = {GLTFLoader:gl&&gl.GLTFLoader, SU:su, EffectComposer:ec&&ec.EffectComposer, RenderPass:rp&&rp.RenderPass, UnrealBloomPass:ub&&ub.UnrealBloomPass, OutputPass:op&&op.OutputPass};
        onProgress && onProgress(.8);
      })().catch(e=>{ loading = null; T = null; window.G3_ESM = false; return loadThree(onProgress); });
      return loading;
    }
    if (window.THREE) { T = window.THREE; return Promise.resolve(); }
    loading = new Promise((res, rej)=>{
      const src = window.G3_LOCAL || CDN;
      // fetch with progress when allowed, otherwise a plain script tag
      const viaTag = () => { const s = document.createElement("script"); s.src = src; s.async = true;
        s.onload = () => { T = window.THREE; res(); }; s.onerror = () => { loading = null; rej(new Error("3D engine failed to load")); }; document.head.appendChild(s); };
      try{
        fetch(src).then(r=>{
          if (!r.ok || !r.body) throw 0;
          const total = +r.headers.get("Content-Length") || 650000, reader = r.body.getReader(), parts = []; let got = 0;
          const pump = () => reader.read().then(({done, value})=>{
            if (done){ const blob = new Blob(parts, {type:"text/javascript"}), url = URL.createObjectURL(blob), s = document.createElement("script");
              s.src = url; s.onload = () => { T = window.THREE; URL.revokeObjectURL(url); res(); }; s.onerror = () => { URL.revokeObjectURL(url); viaTag(); }; document.head.appendChild(s); return; }
            parts.push(value); got += value.length; onProgress && onProgress(Math.min(.99, got/total)); return pump(); });
          return pump();
        }).catch(viaTag);
      }catch(e){ viaTag(); }
    });
    return loading;
  }

  /* ---------- overlay UI ---------- */
  function makeUI(){
    if (ui) return ui;
    const el = document.createElement("div");
    el.className = "g3"; el.hidden = true;
    el.innerHTML = `
      <canvas class="g3-c" aria-label="3D football scene"></canvas>
      <canvas class="g3-trail" aria-hidden="true"></canvas>
      <div class="g3-hud">
        <div class="g3-top">
          <div class="g3-chip g3-score" hidden></div>
          <div class="g3-chip g3-title"></div>
          <div class="g3-tools">
            <button class="g3-btn g3-q" type="button" title="Graphics quality">HD</button>
            <button class="g3-btn g3-snd" type="button" aria-label="Sound on or off">🔊</button>
            <button class="g3-btn g3-voice" type="button" aria-label="Spoken commentary" hidden>🎙</button>
            <button class="g3-btn g3-x" type="button" aria-label="Close">✕</button>
          </div>
        </div>
        <div class="g3-banner" aria-live="assertive"></div>
        <div class="g3-ring" hidden><i></i></div>
        <div class="g3-bar" hidden><span></span><em></em></div>
        <div class="g3-comm" aria-live="polite"></div>
        <div class="g3-tip"></div>
        <div class="g3-power" hidden><span></span></div>
      </div>
      <div class="g3-card" hidden></div>
      <div class="g3-load" hidden><div class="g3-load-in"><div class="g3-load-t">Floodlights on…</div><div class="g3-load-b"><span></span></div></div></div>`;
    document.body.appendChild(el);
    const q = s => el.querySelector(s);
    ui = {el, canvas:q(".g3-c"), trail:q(".g3-trail"), score:q(".g3-score"), title:q(".g3-title"), banner:q(".g3-banner"), tip:q(".g3-tip"),
      ring:q(".g3-ring"), bar:q(".g3-bar"), card:q(".g3-card"), load:q(".g3-load"), power:q(".g3-power"), qbtn:q(".g3-q"), sbtn:q(".g3-snd")};
    q(".g3-x").onclick = () => abort();
    ui.qbtn.onclick = () => { quality = quality==="high" ? "low" : "high"; persist(); applyQuality(); };
    ui.sbtn.onclick = () => { muted = !muted; persist(); ui.sbtn.textContent = muted ? "🔇" : "🔊"; if (audio) audio.master.gain.value = muted ? 0 : .9; };
    ui.sbtn.textContent = muted ? "🔇" : "🔊"; ui.qbtn.textContent = quality==="high" ? "HD" : "SD";
    ui.comm = q(".g3-comm"); ui.vbtn = q(".g3-voice"); ui.vbtn.onclick = () => { voice = !voice; persist(); ui.vbtn.dataset.on = voice ? "1" : "0"; if (!voice && TTS) try{ TTS.stop(); }catch(e){} };
    // input
    const cv = ui.canvas;
    const pt = e => { const r = cv.getBoundingClientRect(); return {x:e.clientX - r.left, y:e.clientY - r.top, t:performance.now()}; };
    cv.addEventListener("pointerdown", e=>{ if (!game) return; cv.setPointerCapture(e.pointerId); swipe = {pts:[pt(e)]}; trail = [pt(e)]; game.onDown && game.onDown(pt(e)); ensureAudio(); });
    cv.addEventListener("pointermove", e=>{ if (!swipe) return; const p = pt(e); swipe.pts.push(p); trail.push(p); if (trail.length>40) trail.shift(); game && game.onMove && game.onMove(swipe); });
    const up = e => { if (!swipe) return; const p = pt(e); swipe.pts.push(p); const s = swipe; swipe = null; game && game.onUp && game.onUp(analyseSwipe(s)); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", ()=>{ swipe = null; });
    el.addEventListener("keydown", e=>{ if (e.key==="Escape") return abort(); if (!ui.card.hidden) return; if (game && game.onKeyDown && /^(Arrow|\s$| |a|A|d|D|q|Q|e|E)/.test(e.key)){ e.preventDefault(); if (!e.repeat || e.key.startsWith("Arrow")) game.onKeyDown(e.key); ensureAudio(); } });
    el.addEventListener("keyup", e=>{ if (game && game.onKeyUp){ e.preventDefault(); game.onKeyUp(e.key); } });
    window.addEventListener("resize", resize);
    return ui;
  }
  function analyseSwipe(s){
    const p = s.pts, a = p[0], b = p[p.length-1];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), dur = Math.max(16, b.t - a.t);
    // speed over the final stretch decides power
    let k = p.length-1; while (k>0 && b.t - p[k].t < 110) k--;
    const tail = Math.hypot(b.x - p[k].x, b.y - p[k].y) / Math.max(16, b.t - p[k].t);
    // curvature: average signed distance of midpoints from the straight line
    let bend = 0; if (len > 10){ for (const q of p){ bend += ((q.x - a.x)*dy - (q.y - a.y)*dx) / len; } bend /= p.length; }
    const H = ui.canvas.clientHeight || 600;
    return {a, b, dx, dy, len, dur, speed: tail * 1000 / H, bend: bend / H, tap: len < 12 && dur < 350};
  }

  /* ---------- audio: synthesised crowd, kicks, whistles ---------- */
  function ensureAudio(){
    if (audio || muted===null) return;
    try{
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ctx = new AC(), master = ctx.createGain(); master.gain.value = muted ? 0 : .9; master.connect(ctx.destination);
      const len = ctx.sampleRate*2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0; for (let i=0;i<len;i++){ const w = Math.random()*2-1; last = (last + .02*w)/1.02; d[i] = last*3.5; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 520; bp.Q.value = .6;
      const crowd = ctx.createGain(); crowd.gain.value = .16; src.connect(bp); bp.connect(crowd); crowd.connect(master); src.start();
      audio = {ctx, master, crowd, buf};
    }catch(e){ audio = null; }
  }
  function sfx(kind, v=1){
    if (!audio || muted) return; const {ctx, master} = audio, t = ctx.currentTime;
    const env = (g, a, peak, d) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t+a); g.gain.exponentialRampToValueAtTime(.0001, t+a+d); };
    if (kind==="kick"){ const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(50, t+.12); env(g,.003,.9*v,.16); o.connect(g); g.connect(master); o.start(t); o.stop(t+.25); }
    if (kind==="net" || kind==="post"){ const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = audio.buf; f.type = kind==="post"?"bandpass":"lowpass"; f.frequency.value = kind==="post"?2400:900; f.Q.value = kind==="post"?18:1;
      env(g,.002,kind==="post"?1.2:.7,kind==="post"?.5:.35); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t+.6);
      if (kind==="post"){ const o = ctx.createOscillator(), g2 = ctx.createGain(); o.frequency.value = 1180; env(g2,.002,.25,.6); o.connect(g2); g2.connect(master); o.start(t); o.stop(t+.7); } }
    if (kind==="whistle"){ [2900, 3020].forEach(fq=>{ const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.frequency.value = fq; l.frequency.value = 28; lg.gain.value = 60; l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(.12*v,t+.02); g.gain.setValueAtTime(.12*v,t+.32); g.gain.linearRampToValueAtTime(0,t+.38); o.connect(g); g.connect(master); o.start(t); l.start(t); o.stop(t+.4); l.stop(t+.4); }); }
    if (kind==="roar" || kind==="groan" || kind==="ooh"){ const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = audio.buf; s.loop = true; f.type = "bandpass";
      f.frequency.setValueAtTime(kind==="roar"?700:kind==="ooh"?600:420, t); f.frequency.linearRampToValueAtTime(kind==="roar"?1100:kind==="ooh"?380:260, t+1.6); f.Q.value = .7;
      const dur = kind==="roar"?3.2:1.6; g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime((kind==="roar"?1.1:.55)*v, t+.25); g.gain.linearRampToValueAtTime(0, t+dur);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t+dur+.1); }
  }

  /* ---------- textures drawn on canvas ---------- */
  function canvasTex(w, h, draw, opts={}){
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); draw(g, w, h);
    const tx = new T.CanvasTexture(c); tx.colorSpace = opts.srgb===false ? T.NoColorSpace : T.SRGBColorSpace;
    tx.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
    if (opts.repeat){ tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.repeat.set(opts.repeat[0], opts.repeat[1]); }
    return tx;
  }
  function pitchTexture(hi){
    const ppm = hi ? 20 : 12, Wm = 84, Hm = 120, w = Wm*ppm, h = Hm*ppm;
    return canvasTex(w, h, (g)=>{
      const cx = x => (x + 42)*ppm, cy = z => (z + 60)*ppm;
      g.fillStyle = "#27612d"; g.fillRect(0,0,w,h);
      // mown bands across the pitch, alternating shades, plus a faint checker
      const band = 5.25;
      for (let i=0; i*band < Hm; i++){ g.fillStyle = i%2 ? "#2c6c33" : "#336f37"; g.fillRect(0, i*band*ppm, w, band*ppm+1); }
      for (let i=0; i*band*1.3 < Wm; i++){ if (i%2){ g.fillStyle = "rgba(255,255,255,.018)"; g.fillRect(i*band*1.3*ppm, 0, band*1.3*ppm, h); } }
      // grain
      const img = g.getImageData(0,0,w,h), d = img.data;
      for (let i=0;i<d.length;i+=4){ const n = (Math.random()-.5)*14; d[i]+=n*.6; d[i+1]+=n; d[i+2]+=n*.5; }
      g.putImageData(img,0,0);
      // wear in the goalmouths and centre
      const wear = (x,z,rx,rz,a) => { const gr = g.createRadialGradient(cx(x),cy(z),0,cx(x),cy(z),rx*ppm); gr.addColorStop(0,`rgba(92,84,48,${a})`); gr.addColorStop(1,"rgba(92,84,48,0)"); g.save(); g.translate(cx(x),cy(z)); g.scale(1, rz/rx); g.translate(-cx(x),-cy(z)); g.fillStyle = gr; g.beginPath(); g.arc(cx(x),cy(z),rx*ppm,0,7); g.fill(); g.restore(); };
      wear(0,-50.5,3.4,2.2,.42); wear(0,50.5,3.4,2.2,.42); wear(0,-41.5,1.3,1.3,.3); wear(0,41.5,1.3,1.3,.3); wear(0,0,2,2,.14);
      // lines
      g.strokeStyle = "rgba(250,252,246,.93)"; g.lineWidth = .13*ppm; g.lineCap = "round";
      const L = (x1,z1,x2,z2) => { g.beginPath(); g.moveTo(cx(x1),cy(z1)); g.lineTo(cx(x2),cy(z2)); g.stroke(); };
      const A = (x,z,r,a0,a1) => { g.beginPath(); g.arc(cx(x),cy(z),r*ppm,a0,a1); g.stroke(); };
      g.strokeRect(cx(-34),cy(-52.5),68*ppm,105*ppm); L(-34,0,34,0); A(0,0,9.15,0,7);
      g.fillStyle = "rgba(250,252,246,.95)"; const dot = (x,z,r=.14)=>{ g.beginPath(); g.arc(cx(x),cy(z),r*ppm,0,7); g.fill(); };
      dot(0,0,.2);
      for (const s of [-1,1]){
        const gl = 52.5*s;
        g.strokeRect(cx(-20.16), s<0?cy(gl):cy(gl-16.5), 40.32*ppm, 16.5*ppm);
        g.strokeRect(cx(-9.16), s<0?cy(gl):cy(gl-5.5), 18.32*ppm, 5.5*ppm);
        dot(0, gl - 11*s);
        const ang = Math.acos(5.5/9.15); if (s<0) A(0,gl+11,9.15,Math.PI/2-ang,Math.PI/2+ang); else A(0,gl-11,9.15,-Math.PI/2-ang,-Math.PI/2+ang);
        A(-34,gl,1,s<0?0:-Math.PI/2,s<0?Math.PI/2:0); A(34,gl,1,s<0?Math.PI/2:Math.PI,s<0?Math.PI:Math.PI*1.5);
      }
      // the six-yard line of "the D" in front of each goal
      g.lineWidth = .06*ppm; g.strokeStyle = "rgba(250,252,246,.25)"; for (const s of [-1,1]) L(-GW, 52.5*s, GW, 52.5*s);
    });
  }
  function grainTexture(){ return canvasTex(256,256,(g,w,h)=>{ const img = g.createImageData(w,h); for (let i=0;i<img.data.length;i+=4){ const v = 110 + Math.random()*145; img.data[i]=img.data[i+1]=img.data[i+2]=v; img.data[i+3]=255; } g.putImageData(img,0,0); }, {repeat:[220,320], srgb:false}); }
  function ballTexture(){
    return canvasTex(512,256,(g,w,h)=>{
      g.fillStyle = "#f7f7f2"; g.fillRect(0,0,w,h);
      // modern match-ball panels: curved swooshes in gold and ink
      const sw = (x, col, wd) => { g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); g.moveTo(x, -10); g.bezierCurveTo(x+60, h*.3, x-60, h*.7, x+20, h+10); g.stroke(); };
      for (let i=0;i<4;i++){ sw(i*128+20, "#11161a", 16); sw(i*128+44, "#e8ae0c", 9); sw(i*128+60, "#c0262d", 4); }
      g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 2; for (let i=0;i<8;i++){ g.beginPath(); g.arc(i*64+32, h/2, 38, 0, 7); g.stroke(); }
    });
  }
  function glowTexture(c1="rgba(255,246,214,1)", c2="rgba(255,226,150,.0)"){ return canvasTex(128,128,(g,w)=>{ const gr = g.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2); gr.addColorStop(0,c1); gr.addColorStop(.18,"rgba(255,240,200,.75)"); gr.addColorStop(.45,"rgba(255,220,150,.18)"); gr.addColorStop(1,c2); g.fillStyle = gr; g.fillRect(0,0,w,w); }); }
  function shadowTexture(){ return canvasTex(64,64,(g,w)=>{ const gr = g.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2); gr.addColorStop(0,"rgba(0,0,0,.55)"); gr.addColorStop(1,"rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0,0,w,w); }); }
  function netTexture(){ return canvasTex(128,128,(g,w)=>{ g.clearRect(0,0,w,w); g.strokeStyle = "rgba(245,245,245,.95)"; g.lineWidth = 3; for (let i=0;i<=4;i++){ g.beginPath(); g.moveTo(i*32,0); g.lineTo(i*32,w); g.stroke(); g.beginPath(); g.moveTo(0,i*32); g.lineTo(w,i*32); g.stroke(); } }, {repeat:[1,1]}); }
  function crowdTexture(){
    return canvasTex(256,64,(g)=>{
      g.clearRect(0,0,256,64);
      for (let k=0;k<4;k++){ const ox = k*64 + 32;
        g.fillStyle = "#fff";
        g.beginPath(); g.ellipse(ox, 52, 20 + (k%2)*3, 18, 0, Math.PI, 0); g.fill();                 // shoulders
        g.fillRect(ox-20-(k%2)*3, 52, 40+(k%2)*6, 12);
        g.fillStyle = "#e9c9a6"; g.beginPath(); g.arc(ox, 26 + (k===2?2:0), 10, 0, 7); g.fill();       // head
        g.fillStyle = "#222"; g.beginPath(); g.arc(ox, 22 + (k===2?2:0), 10, Math.PI, 0); g.fill();   // hair
        if (k===3){ g.fillStyle = "#fff"; g.fillRect(ox-28, 2, 6, 34); g.fillRect(ox-30, 2, 26, 10); }  // a raised scarf
      }
    });
  }
  function boardTexture(lines){
    return canvasTex(1024,64,(g,w,h)=>{
      const cols = [["#0b1a14","#F5C542"],["#101418","#ffffff"],["#1d0b24","#C77DFF"],["#06210f","#3DDC97"],["#200a0a","#FF6B6B"]];
      const seg = w/lines.length;
      lines.forEach((t,i)=>{ const [bg,fg] = cols[i%cols.length]; g.fillStyle = bg; g.fillRect(i*seg,0,seg,h); g.fillStyle = fg; let fs = 40; g.font = `900 ${fs}px 'Big Shoulders Display', Impact, sans-serif`; while (g.measureText(t).width > seg*.86 && fs > 14){ fs -= 2; g.font = `900 ${fs}px 'Big Shoulders Display', Impact, sans-serif`; } g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, i*seg+seg/2, h/2+2); });
      g.fillStyle = "rgba(0,0,0,.25)"; for (let y=0;y<h;y+=3) g.fillRect(0,y,w,1);
    }, {repeat:[3,1]});
  }
  function numberTexture(num, name, shirt, ink){
    return canvasTex(256,256,(g)=>{ g.clearRect(0,0,256,256); g.fillStyle = ink; g.textAlign = "center";
      g.font = "800 40px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.fillText(String(name||"").toUpperCase().slice(0,12), 128, 56);
      g.font = "900 150px 'Big Shoulders Display', Impact, sans-serif"; g.fillText(String(num||""), 128, 200); });
  }

  /* ---------- renderer & world ---------- */
  function init(){
    makeUI();
    renderer = new T.WebGLRenderer({canvas:ui.canvas, antialias:true, powerPreference:"high-performance"});
    renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene(); camera = new T.PerspectiveCamera(50, 1, .1, 900); clock = new T.Clock();
    buildWorld(); applyQuality(); resize(); built = true;
    try{ if (ADD && ADD.EffectComposer && ADD.UnrealBloomPass){ const c = new ADD.EffectComposer(renderer); c.addPass(new ADD.RenderPass(scene, camera)); const b = new ADD.UnrealBloomPass(new T.Vector2(512, 512), .55, .45, .86); c.addPass(b); if (ADD.OutputPass) c.addPass(new ADD.OutputPass()); W.composer = c; W.bloom = b; resize(); } }catch(e){ W.composer = null; }
  }
  function applyQuality(){
    if (!renderer) return;
    const hi = quality==="high";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, hi ? 2 : 1));
    if (W.sun){ W.sun.shadow.mapSize.set(hi?2048:1024, hi?2048:1024); if (W.sun.shadow.map){ W.sun.shadow.map.dispose(); W.sun.shadow.map = null; } }
    if (W.crowd) W.crowd.count = hi ? W.crowd.userData.max : Math.floor(W.crowd.userData.max*.45);
    if (ui) ui.qbtn.textContent = hi ? "HD" : "SD";
    resize();
  }
  function resize(){
    if (!renderer || !ui || ui.el.hidden) return;
    const w = ui.el.clientWidth, h = ui.el.clientHeight;
    renderer.setSize(w, h, false); if (W.composer){ W.composer.setPixelRatio(renderer.getPixelRatio()); W.composer.setSize(w, h); } camera.aspect = w/h; camera.fov = w/h < .8 ? 62 : 50; camera.updateProjectionMatrix();
    ui.trail.width = w; ui.trail.height = h;
  }

  function buildWorld(){
    const hi = quality==="high";
    scene.background = new T.Color(0x05080d);
    scene.fog = new T.FogExp2(0x070b12, .0032);
    // sky dome with a gradient and stars
    const sky = new T.Mesh(new T.SphereGeometry(500, 32, 16), new T.ShaderMaterial({side:T.BackSide, depthWrite:false, fog:false,
      uniforms:{top:{value:new T.Color(0x020409)}, mid:{value:new T.Color(0x0b1630)}, hor:{value:new T.Color(0x23304a)}},
      vertexShader:"varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader:"uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h>0.15 ? mix(mid, top, smoothstep(.15,.8,h)) : mix(hor, mid, smoothstep(-.05,.15,h)); gl_FragColor = vec4(c,1.); }"}));
    scene.add(sky);
    const sp = []; for (let i=0;i<900;i++){ const th = Math.random()*Math.PI*2, ph = Math.acos(.15 + Math.random()*.85), r = 480; sp.push(r*Math.sin(ph)*Math.cos(th), r*Math.cos(ph), r*Math.sin(ph)*Math.sin(th)); }
    const sg = new T.BufferGeometry(); sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3));
    scene.add(new T.Points(sg, new T.PointsMaterial({color:0xcfd8ff, size:1.3, sizeAttenuation:false, fog:false, transparent:true, opacity:.8})));

    // lights: floodlit night
    scene.add(new T.HemisphereLight(0x9fb4d9, 0x1a3318, .55));
    const sun = new T.DirectionalLight(0xfff3dc, 2.4); sun.position.set(-38, 70, 22); sun.castShadow = true;
    sun.shadow.camera.left = -30; sun.shadow.camera.right = 30; sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30; sun.shadow.camera.near = 10; sun.shadow.camera.far = 180;
    sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; scene.add(sun); scene.add(sun.target); W.sun = sun;
    const fill = new T.DirectionalLight(0xdfe8ff, .9); fill.position.set(44, 55, -30); scene.add(fill);
    const fill2 = new T.DirectionalLight(0xffefd5, .6); fill2.position.set(30, 50, 70); scene.add(fill2);

    // environment reflections from a tiny floodlit scene
    try{
      const pm = new T.PMREMGenerator(renderer), env = new T.Scene();
      env.add(new T.Mesh(new T.SphereGeometry(50,16,8), new T.MeshBasicMaterial({color:0x0c1424, side:T.BackSide})));
      [[-30,25,-30],[30,25,-30],[-30,25,30],[30,25,30]].forEach(p=>{ const m = new T.Mesh(new T.SphereGeometry(4,8,8), new T.MeshBasicMaterial({color:0xffffff})); m.position.set(...p); env.add(m); });
      const ground = new T.Mesh(new T.PlaneGeometry(100,100), new T.MeshBasicMaterial({color:0x1f5a2a})); ground.rotation.x = -Math.PI/2; ground.position.y = -5; env.add(ground);
      scene.environment = pm.fromScene(env, .04).texture; scene.environmentIntensity = .6;
    }catch(e){}

    // pitch
    const pitchMat = new T.MeshStandardMaterial({map:pitchTexture(hi), roughness:.92, metalness:0, bumpMap:grainTexture(), bumpScale:.22});
    const pitch = new T.Mesh(new T.PlaneGeometry(84, 120), pitchMat); pitch.rotation.x = -Math.PI/2; pitch.receiveShadow = true; scene.add(pitch);
    const apron = new T.Mesh(new T.PlaneGeometry(260, 280), new T.MeshStandardMaterial({color:0x173a1e, roughness:1})); apron.rotation.x = -Math.PI/2; apron.position.y = -.02; scene.add(apron);
    // goals at both ends
    W.goals = [buildGoal(-1), buildGoal(1)];
    // advertising boards
    const ads = ["JBinc","PYRAMID","JBP","EMULSION STUDIO","FLOODLIGHTS"], bt = boardTexture(ads), bm = new T.MeshStandardMaterial({map:bt, emissive:0xffffff, emissiveMap:bt, emissiveIntensity:.9, roughness:.6});
    W.boardTex = bt;
    const board = (w, x, z, ry) => { const b = new T.Mesh(new T.BoxGeometry(w, .9, .12), [null,null,null,null,bm,bm].map(m=>m||new T.MeshStandardMaterial({color:0x111111}))); b.position.set(x,.45,z); b.rotation.y = ry; scene.add(b); };
    board(100, -38.5, 0, Math.PI/2); board(100, 38.5, 0, -Math.PI/2); board(28, -17, -56.5, 0); board(28, 17, -56.5, 0); board(28, -17, 56.5, Math.PI); board(28, 17, 56.5, Math.PI);
    // dugouts
    [-8, 8].forEach(z=>{ const d = new T.Mesh(new T.BoxGeometry(1.8, 1.8, 7), new T.MeshPhysicalMaterial({color:0x223344, roughness:.2, transmission:.0, transparent:true, opacity:.55})); d.position.set(-37.4, .9, z); scene.add(d); });
    buildStands(hi);
    buildFloodlights();
    // ball and its blob shadow
    const ball = new T.Mesh(new T.SphereGeometry(BALL_R, 32, 20), new T.MeshStandardMaterial({map:ballTexture(), roughness:.38, metalness:.0}));
    ball.castShadow = true; scene.add(ball); W.ball = ball;
    const bs = new T.Mesh(new T.PlaneGeometry(.5,.5), new T.MeshBasicMaterial({map:shadowTexture(), transparent:true, depthWrite:false})); bs.rotation.x = -Math.PI/2; scene.add(bs); W.ballShadow = bs;
    // aiming reticle
    const ret = new T.Mesh(new T.RingGeometry(.22, .3, 32), new T.MeshBasicMaterial({color:0xF5C542, transparent:true, opacity:.9, depthTest:false, side:T.DoubleSide}));
    ret.renderOrder = 10; ret.visible = false; scene.add(ret); W.reticle = ret;
    const tgt = new T.Group(); scene.add(tgt); W.targets = tgt;
    W.people = new T.Group(); scene.add(W.people);
    W.fx = new T.Group(); scene.add(W.fx);
  }
  function buildGoal(side){
    const g = new T.Group(), z = 52.5*side, post = new T.MeshStandardMaterial({color:0xffffff, roughness:.3, metalness:.1});
    const cyl = (r, h) => new T.CylinderGeometry(r, r, h, 16);
    const p1 = new T.Mesh(cyl(.06, GH), post); p1.position.set(-GW, GH/2, z); const p2 = p1.clone(); p2.position.x = GW;
    const bar = new T.Mesh(cyl(.06, GW*2+.12), post); bar.rotation.z = Math.PI/2; bar.position.set(0, GH, z);
    [p1,p2,bar].forEach(m=>{ m.castShadow = true; g.add(m); });
    const back = new T.MeshStandardMaterial({color:0x9aa0a6, roughness:.6});
    [-1,1].forEach(s=>{ const sp = new T.Mesh(cyl(.03, GD+.2), back); sp.rotation.x = Math.PI/2; sp.position.set(s*GW, 0.05, z + side*GD/2); g.add(sp);
      const st = new T.Mesh(cyl(.03, Math.hypot(GD, GH)), back); st.position.set(s*GW, GH/2, z + side*GD/2); st.rotation.x = side*Math.atan2(GD, GH); g.add(st); });
    // the net: back panel is deformable so shots bulge it
    const nt = netTexture(), mk = (w,h,rx,rt) => { const t = nt.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, rt); return new T.MeshBasicMaterial({map:t, transparent:true, opacity:.6, side:T.DoubleSide, depthWrite:false, alphaTest:.1}); };
    const backGeo = new T.PlaneGeometry(GW*2, GH, 24, 10), backNet = new T.Mesh(backGeo, mk(GW*2,GH,18,6));
    backNet.position.set(0, GH/2, z + side*GD); g.add(backNet);
    const top = new T.Mesh(new T.PlaneGeometry(GW*2, GD), mk(GW*2,GD,18,5)); top.rotation.x = Math.PI/2; top.position.set(0, GH, z + side*GD/2); g.add(top);
    [-1,1].forEach(s=>{ const sd = new T.Mesh(new T.PlaneGeometry(GD, GH), mk(GD,GH,5,6)); sd.rotation.y = Math.PI/2; sd.position.set(s*GW, GH/2, z + side*GD/2); g.add(sd); });
    scene.add(g);
    return {group:g, backNet, base:backGeo.attributes.position.array.slice(), bulge:null, side, z};
  }
  function buildStands(hi){
    const rows = hi ? 26 : 18, rise = .55, depth = .85;
    const stepGeo = new T.BoxGeometry(1, 1, 1), stepMat = new T.MeshStandardMaterial({color:0x1a2230, roughness:.9});
    const sides = [
      {x0:-41, dir:[-1,0], len:112, axis:"z", ry:Math.PI/2},
      {x0:41, dir:[1,0], len:112, axis:"z", ry:-Math.PI/2},
      {z0:-61, dir:[0,-1], len:80, axis:"x", ry:0},
      {z0:61, dir:[0,1], len:80, axis:"x", ry:Math.PI}
    ];
    const steps = new T.InstancedMesh(stepGeo, stepMat, sides.length*rows); let si = 0;
    const m = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), pos = new T.Vector3();
    const seats = [];
    sides.forEach(s=>{
      for (let r=0;r<rows;r++){
        const off = r*depth, y = 1.2 + r*rise;
        if (s.axis==="z"){ pos.set(s.x0 + s.dir[0]*off, y/2, 0); sc.set(depth, y, s.len); }
        else { pos.set(0, y/2, s.z0 + s.dir[1]*off); sc.set(s.len, y, depth); }
        m.compose(pos, q.identity(), sc); steps.setMatrixAt(si++, m);
        const n = Math.floor(s.len/.62);
        for (let k=0;k<n;k++){ const a = -s.len/2 + .31 + k*.62; if (Math.random() < .06) continue;
          seats.push(s.axis==="z" ? [s.x0 + s.dir[0]*off, y+.36, a, s.ry] : [a, y+.36, s.z0 + s.dir[1]*off, s.ry]); }
      }
    });
    steps.receiveShadow = true; scene.add(steps);
    // roofs with a strip of lights under the leading edge
    const roofMat = new T.MeshStandardMaterial({color:0x0b0f16, roughness:.8, metalness:.3}), stripMat = new T.MeshBasicMaterial({color:0xfff2cc});
    sides.forEach(s=>{
      const span = rows*depth + 4, y = 1.2 + rows*rise + 6;
      const r = new T.Mesh(new T.BoxGeometry(s.axis==="z"?span:s.len+4, .6, s.axis==="z"?s.len+4:span), roofMat);
      const st = new T.Mesh(new T.BoxGeometry(s.axis==="z"?.25:s.len, .12, s.axis==="z"?s.len:.25), stripMat);
      if (s.axis==="z"){ r.position.set(s.x0 + s.dir[0]*span/2, y, 0); st.position.set(s.x0 + s.dir[0]*2, y-.35, 0); }
      else { r.position.set(0, y, s.z0 + s.dir[1]*span/2); st.position.set(0, y-.35, s.z0 + s.dir[1]*2); }
      scene.add(r); scene.add(st);
      const back = new T.Mesh(new T.BoxGeometry(s.axis==="z"?1:s.len+4, y, s.axis==="z"?s.len+4:1), roofMat);
      if (s.axis==="z") back.position.set(s.x0 + s.dir[0]*(span-1), y/2, 0); else back.position.set(0, y/2, s.z0 + s.dir[1]*(span-1));
      scene.add(back);
    });
    // the crowd: one instanced mesh, animated in the vertex shader
    const max = seats.length, geo = new T.PlaneGeometry(.58, .78), tex = crowdTexture();
    const phase = new Float32Array(max), frame = new Float32Array(max);
    for (let i=0;i<max;i++){ phase[i] = Math.random()*6.28; frame[i] = Math.floor(Math.random()*4); }
    geo.setAttribute("aPhase", new T.InstancedBufferAttribute(phase, 1)); geo.setAttribute("aFrame", new T.InstancedBufferAttribute(frame, 1));
    const mat = new T.MeshLambertMaterial({map:tex, transparent:false, alphaTest:.45, side:T.DoubleSide});
    const uni = {uTime:{value:0}, uExcite:{value:.15}};
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = uni.uTime; sh.uniforms.uExcite = uni.uExcite;
      sh.vertexShader = "attribute float aPhase; attribute float aFrame; uniform float uTime; uniform float uExcite;\n" + sh.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n float hop = max(0., sin(uTime*(5.5+aPhase)+aPhase*7.));\n transformed.y += hop*hop*uExcite*0.55 + sin(uTime*1.3+aPhase)*0.02;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\n #ifdef USE_MAP\n vMapUv = vec2((uv.x + aFrame)*0.25, uv.y);\n #endif");
      // tint only the white shirts, keep faces and hair their own colour
      sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", "#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\n vec4 tcol = texture2D( map, vMapUv ); float wsh = step(0.93, min(tcol.r, min(tcol.g, tcol.b)));\n diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vColor, wsh);\n #endif");
    };
    const crowd = new T.InstancedMesh(geo, mat, max);
    const col = new T.Color(), mm = new T.Matrix4(), qq = new T.Quaternion(), e = new T.Euler();
    seats.forEach((st,i)=>{ e.set(0, st[3], 0); qq.setFromEuler(e); mm.compose(new T.Vector3(st[0], st[1], st[2]), qq, new T.Vector3(1,1,1)); crowd.setMatrixAt(i, mm); crowd.setColorAt(i, col.setHSL(Math.random(), .5, .5)); });
    crowd.userData = {max, uni, seats}; scene.add(crowd); W.crowd = crowd;
  }
  function paintCrowd(c1, c2, awayC1){
    const cr = W.crowd; if (!cr) return; const a = new T.Color(c1), b = new T.Color(c2), aw = new T.Color(awayC1 || "#cccccc"), tmp = new T.Color();
    const seats = cr.userData.seats;
    for (let i=0;i<cr.userData.max;i++){
      const s = seats[i], awayEnd = s[2] > 58;          // away fans behind the far goal
      const r = Math.random();
      if (awayEnd) tmp.copy(r<.7 ? aw : tmp.setHSL(Math.random(),.15,.35));
      else tmp.copy(r<.48 ? a : r<.7 ? b : tmp.setHSL(Math.random(), .2, .2 + Math.random()*.4));
      tmp.offsetHSL(0, 0, (Math.random()-.5)*.12); cr.setColorAt(i, tmp);
    }
    cr.instanceColor.needsUpdate = true;
  }
  function buildFloodlights(){
    const mast = new T.MeshStandardMaterial({color:0x2a3038, metalness:.6, roughness:.4}), lamp = new T.MeshBasicMaterial({color:0xfffaf0});
    const glow = glowTexture(); W.flares = [];
    [[-52,-70],[52,-70],[-52,70],[52,70]].forEach(([x,z])=>{
      const g = new T.Group(); g.position.set(x,0,z);
      const pole = new T.Mesh(new T.CylinderGeometry(.5,.9,48,10), mast); pole.position.y = 24; g.add(pole);
      const head = new T.Group(); head.position.y = 49; head.lookAt(new T.Vector3(-x*.2, -10, -z*.2).sub(g.position).add(new T.Vector3(0,49,0)));
      const frame = new T.Mesh(new T.BoxGeometry(9,5,.5), mast); head.add(frame);
      for (let i=0;i<5;i++) for (let j=0;j<3;j++){ const l = new T.Mesh(new T.BoxGeometry(1.2,1,.2), lamp); l.position.set(-3.6+i*1.8, -1.5+j*1.5, .3); head.add(l); }
      const fl = new T.Sprite(new T.SpriteMaterial({map:glow, color:0xfff1cf, transparent:true, depthWrite:false, blending:T.AdditiveBlending, fog:false}));
      fl.scale.set(34,34,1); fl.position.z = 1; head.add(fl); W.flares.push(fl);
      g.add(head); scene.add(g);
    });
  }

  /* ---------- people ---------- */
  const SKINS = ["#F1C9A5","#D9A37A","#B57D52","#8A5A3B","#5C3A24"];
  function mat(c, r=.62){ return new T.MeshStandardMaterial({color:new T.Color(c), roughness:r, metalness:0}); }
  function human(o){ if (GLB) try{ return glbHuman(o); }catch(e){ console.warn(e); }
    return humanPrim(o); }
  function humanPrim(o){
    const shirt = mat(o.shirt), shorts = mat(o.shorts || "#ffffff"), socks = mat(o.socks || o.shirt), skin = mat(o.skin || pick3(SKINS), .5), boot = mat(o.boot || "#121212", .35), hair = mat(o.hair || "#17130f", .8);
    const glove = o.gk ? mat(o.glove || "#e9f542", .5) : skin;
    const root = new T.Group(), hips = new T.Group(); hips.position.y = .98; root.add(hips);
    const cap = (r, l, m) => { const x = new T.Mesh(new T.CapsuleGeometry(r, l, 5, 12), m); x.castShadow = true; return x; };
    const pelvis = new T.Mesh(new T.CylinderGeometry(.17,.2,.28,14), shorts); pelvis.position.y = -.02; pelvis.castShadow = true; hips.add(pelvis);
    const chest = new T.Group(); chest.position.y = .1; hips.add(chest);
    const torso = cap(.19, .3, shirt); torso.scale.set(1.18, 1, .74); torso.position.y = .24; chest.add(torso);
    const neck = new T.Mesh(new T.CylinderGeometry(.055,.06,.12,10), skin); neck.position.y = .52; chest.add(neck);
    const head = new T.Group(); head.position.y = .66; chest.add(head);
    const skull = new T.Mesh(new T.SphereGeometry(.115, 20, 16), skin); skull.scale.set(.95, 1.12, 1.02); skull.castShadow = true; head.add(skull);
    const hairM = new T.Mesh(new T.SphereGeometry(.122, 20, 12, 0, Math.PI*2, 0, Math.PI*(o.bald ? .3 : .55)), hair); hairM.position.y = .02; hairM.rotation.x = -.25; head.add(hairM);
    const nose = new T.Mesh(new T.SphereGeometry(.022, 8, 6), skin); nose.position.set(0, -.01, .11); head.add(nose);
    const limbs = {};
    for (const s of [-1, 1]){
      const sh = new T.Group(); sh.position.set(s*.25, .44, 0); chest.add(sh);
      const ua = cap(.056, .22, shirt); ua.position.y = -.15; sh.add(ua);
      const el = new T.Group(); el.position.y = -.31; sh.add(el);
      const fa = cap(.046, .2, o.gk ? shirt : skin); fa.position.y = -.13; el.add(fa);
      const hand = new T.Mesh(new T.SphereGeometry(o.gk ? .068 : .05, 10, 8), glove); hand.position.y = -.28; hand.scale.set(1,1.2,.7); el.add(hand);
      const hp = new T.Group(); hp.position.set(s*.1, -.1, 0); hips.add(hp);
      const th = cap(.078, .3, skin); th.position.y = -.21; hp.add(th);
      const legShort = new T.Mesh(new T.CylinderGeometry(.09,.085,.16,12), shorts); legShort.position.y = -.08; hp.add(legShort);
      const kn = new T.Group(); kn.position.y = -.43; hp.add(kn);
      const sn = cap(.062, .3, socks); sn.position.y = -.2; kn.add(sn);
      const ft = new T.Mesh(new T.BoxGeometry(.1, .07, .26), boot); ft.position.set(0, -.42, .05); ft.castShadow = true; kn.add(ft);
      limbs[s<0?"L":"R"] = {sh, el, hp, kn};
    }
    if (o.number != null){
      const back = new T.Mesh(new T.PlaneGeometry(.36,.36), new T.MeshBasicMaterial({map:numberTexture(o.number, o.name, o.shirt, o.ink || (isLightHex(o.shirt)?"#111":"#fff")), transparent:true, depthWrite:false}));
      back.position.set(0, .27, -.15); back.rotation.y = Math.PI; chest.add(back);
    }
    W.people.add(root);
    const H = {root, hips, chest, head, limbs, phase:Math.random()*6, state:"idle", t:0, gk:!!o.gk, vel:new T.Vector3(), face:0, dive:null, kick:null, pose:null};
    return H;
  }
  function isLightHex(h){ const c = new T.Color(h); return (c.r*.299 + c.g*.587 + c.b*.114) > .62; }
  function pick3(a){ return a[Math.floor(Math.random()*a.length)]; }
  function clearPeople(){ while (W.people.children.length){ const c = W.people.children[0]; W.people.remove(c); c.traverse(o=>{ if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); }); } }
  // procedural animation
  function animate(H, dt){
    if (H.glb) return glbAnimate(H, dt);
    H.t += dt; const L = H.limbs.L, R = H.limbs.R; let s = H.state;
    const set = (g, x=0, y=0, z=0) => g.rotation.set(x, y, z);
    H.hips.position.y = .98; H.hips.rotation.set(0,0,0); H.chest.rotation.set(0,0,0); H.root.rotation.z = 0; H.root.rotation.x = 0;
    if (s==="run" || s==="jog" || s==="sprint"){
      const sp = s==="sprint" ? 15 : s==="run" ? 11 : 7, amp = s==="sprint" ? 1 : s==="run" ? .85 : .55; H.phase += dt*sp; const p = H.phase;
      set(L.hp, Math.sin(p)*amp); set(R.hp, -Math.sin(p)*amp);
      set(L.kn, Math.max(0, -Math.cos(p))*1.4*amp + .15); set(R.kn, Math.max(0, Math.cos(p))*1.4*amp + .15);
      set(L.sh, -Math.sin(p)*amp*.9, 0, .1); set(R.sh, Math.sin(p)*amp*.9, 0, -.1); set(L.el, -1.1); set(R.el, -1.1);
      H.hips.position.y = .98 + Math.abs(Math.sin(p))*.05*amp; H.chest.rotation.x = .12*amp;
    } else if (s==="kick"){
      const k = clamp01(H.t/ (H.kickDur||.55)), w = k<.55 ? -k/.55*1.0 : -1 + (k-.55)/.45*2.4; const leg = H.foot==="L" ? L : R, other = H.foot==="L" ? R : L;
      set(leg.hp, -w*1.0); set(leg.kn, k<.55 ? 1.5*k/.55 : Math.max(0, 1.5 - (k-.55)*6)); set(other.hp, -.15); set(other.kn, .3);
      set(L.sh, -.4, 0, .7); set(R.sh, .5, 0, -.7); set(L.el, -.6); set(R.el, -.6); H.chest.rotation.x = k>.5 ? -.15 : .1; H.hips.position.y = .95;
      if (H.t > (H.kickDur||.55) + .5) H.state = "idle";
    } else if (s==="ready"){            // keeper set position
      set(L.hp, -.5, 0, -.12); set(R.hp, -.5, 0, .12); set(L.kn, .9); set(R.kn, .9); H.hips.position.y = .82 + Math.sin(H.t*4)*.01;
      set(L.sh, -.6, 0, .6); set(R.sh, -.6, 0, -.6); set(L.el, -.8); set(R.el, -.8); H.chest.rotation.x = .35;
    } else if (s==="dive"){
      const d = H.dive, k = clamp01(H.t/d.dur), e = 1 - Math.pow(1-k, 2.2);
      H.root.position.x = d.x0 + (d.x1 - d.x0)*e; H.root.position.z = d.z0 + (d.z1 - d.z0)*e;
      const arc = Math.sin(Math.min(1,k*1.15)*Math.PI);
      H.hips.position.y = .6 + d.h*arc*.9 + (1-e)*.2;
      H.root.rotation.z = -d.dir*Math.min(1.45, 1.45*e)*(d.h>1.3 ? .9 : 1.05);
      set(L.sh, -2.9, 0, d.dir>0?-.2:.2); set(R.sh, -2.9, 0, d.dir>0?-.2:.2); set(L.el, 0); set(R.el, 0);
      set(L.hp, -.3); set(R.hp, .4); set(L.kn, .4); set(R.kn, .8);
    } else if (s==="jump"){
      const k = clamp01(H.t/.7), j = Math.sin(k*Math.PI); H.hips.position.y = .98 + j*.55; set(L.kn, j*.9); set(R.kn, j*.9); set(L.sh, -.2, 0, .1); set(R.sh, -.2, 0, -.1);
      if (H.wallHands){ set(L.sh, .4, .6, .2); set(R.sh, .4, -.6, -.2); set(L.el, -1.8); set(R.el, -1.8); }
      if (k>=1) H.state = "wall";
    } else if (s==="wall"){
      set(L.sh, .4, .6, .2); set(R.sh, .4, -.6, -.2); set(L.el, -1.8); set(R.el, -1.8); H.hips.position.y = .98;
    } else if (s==="celebrate"){
      const c = H.celeb || "arms", p = H.t;
      if (c==="slide"){ const k = clamp01(p/1.1); H.hips.position.y = .98 - .45*Math.min(1,k*3); H.root.position.z += dt*Math.max(0, 6*(1-k)) * (H.slideDir||1); set(L.kn, 1.9*Math.min(1,k*3)); set(R.kn, 1.9*Math.min(1,k*3)); set(L.hp, .2); set(R.hp, .2); H.chest.rotation.x = -.5*Math.min(1,k*3); set(L.sh, -2.6, 0, .5); set(R.sh, -2.6, 0, -.5); }
      else if (c==="fist"){ H.phase += dt*9; set(L.hp, Math.sin(H.phase)*.5); set(R.hp, -Math.sin(H.phase)*.5); set(L.kn, .4); set(R.kn, .4); set(R.sh, -2.8 + Math.sin(p*10)*.25, 0, -.2); set(R.el, -.4); set(L.sh, .2, 0, .2); H.chest.rotation.x = -.15; }
      else { H.phase += dt*8; set(L.hp, Math.sin(H.phase)*.6); set(R.hp, -Math.sin(H.phase)*.6); set(L.kn, .5); set(R.kn, .5); set(L.sh, -.1, 0, 1.4); set(R.sh, -.1, 0, -1.4); H.chest.rotation.x = -.2; H.chest.rotation.y = Math.sin(p*2)*.2; }
    } else if (s==="dejected"){
      set(L.sh, .1, 0, .15); set(R.sh, .1, 0, -.15); H.chest.rotation.x = .45; H.head.rotation.x = .3; set(L.kn, .1); set(R.kn, .1);
    } else if (s==="slide"){              // sliding tackle
      const k = clamp01(H.t/.6); H.hips.position.y = .98 - .62*Math.min(1,k*2.5); H.root.rotation.x = -.2*Math.min(1,k*2);
      set(R.hp, -1.35); set(R.kn, 0); set(L.hp, -.3); set(L.kn, 1.6); set(L.sh, -.6, 0, .9); set(R.sh, .4, 0, -.5);
    } else if (s==="header"){
      const k = clamp01(H.t/.6), j = Math.sin(k*Math.PI); H.hips.position.y = .98 + j*.5; H.chest.rotation.x = k<.5 ? -.5*k*2 : -.5 + (k-.5)*2.2; set(L.sh, .3, 0, .9); set(R.sh, .3, 0, -.9); set(L.kn, j); set(R.kn, j*.7);
      if (k>=1) H.state = "idle";
    } else if (s==="volley"){
      const k = clamp01(H.t/.5); H.root.rotation.z = (H.foot==="L"?1:-1)*.5*Math.sin(k*Math.PI); const leg = H.foot==="L"?L:R; set(leg.hp, -1.6*Math.sin(k*Math.PI)); set(leg.kn, .3); set(L.sh, -.3,0,1.1); set(R.sh, -.3,0,-1.1);
      if (k>=1) H.state = "idle";
    } else if (s==="juggle"){
      set(R.hp, H.lift ? -.9 : -.05); set(R.kn, H.lift ? .7 : .05); set(L.sh, -.1, 0, .35); set(R.sh, -.1, 0, -.35); set(L.kn, .15); if (H.lift) H.lift = Math.max(0, H.lift - dt*6);
    } else { // idle
      const b = Math.sin(H.t*2.2)*.02; set(L.sh, b, 0, .12); set(R.sh, -b, 0, -.12); set(L.el, -.2); set(R.el, -.2); set(L.hp, 0); set(R.hp, 0); set(L.kn, .05); set(R.kn, .05); H.chest.rotation.x = .03; H.head.rotation.x = 0;
    }
    H.root.rotation.y = H.face;
  }
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const lerp = (a,b,t) => a + (b-a)*t;
  function faceTo(H, x, z){ H.face = Math.atan2(x - H.root.position.x, z - H.root.position.z); }

  /* ---------- ball flight ---------- */
  // a shot follows a guided path to its target (so curve bends around a wall), then free physics takes over
  const BF = {mode:"rest", p:null, v:null, spin:0, path:null, t:0, onCross:null, trailPts:[]};
  function ballAt(x, y, z){ BF.mode = "rest"; BF.path = null; W.ball.position.set(x, y ?? BALL_R, z); BF.v = new T.Vector3(); BF.spin = 0; }
  function launch(from, to, flight, arc, curve, opts={}){
    BF.mode = "path"; BF.t = 0; BF.path = {from:from.clone(), to:to.clone(), flight, arc, curve, ...opts}; BF.crossed = false; BF.trailPts = [];
  }
  function pathPos(P, k, out){
    out.lerpVectors(P.from, P.to, k);
    out.y += P.arc * 4 * k * (1-k);
    const dx = P.to.x - P.from.x, dz = P.to.z - P.from.z, len = Math.hypot(dx, dz) || 1;
    const s = P.curve * Math.sin(Math.PI * k);
    out.x += -dz/len * s; out.z += dx/len * s;
    return out;
  }
  function freeBall(dt){
    const b = W.ball.position, v = BF.v;
    v.y -= 9.81*dt; v.multiplyScalar(1 - .12*dt);
    b.addScaledVector(v, dt);
    if (b.y < BALL_R){ b.y = BALL_R; if (v.y < 0){ v.y = -v.y*.55; v.x *= .86; v.z *= .86; if (Math.abs(v.y) < .6) v.y = 0; } v.x *= (1 - 1.2*dt); v.z *= (1 - 1.2*dt); }
    collideGoal(b, v);
  }
  function collideGoal(b, v){
    for (const G of W.goals){
      const side = G.side, z = G.z;
      // posts and bar
      for (const px of [-GW, GW]){ const dx = b.x - px, dz = b.z - z, d = Math.hypot(dx, dz); if (d < .17 && b.y < GH + .06){ const nx = dx/d, nz = dz/d, dot = v.x*nx + v.z*nz; if (dot < 0){ v.x -= 1.7*dot*nx; v.z -= 1.7*dot*nz; b.x = px + nx*.17; b.z = z + nz*.17; BF.hitPost = true; sfx("post"); } } }
      { const dy = b.y - GH, dz = b.z - z, d = Math.hypot(dy, dz); if (d < .17 && Math.abs(b.x) < GW){ const ny = dy/d, nz = dz/d, dot = v.y*ny + v.z*nz; if (dot < 0){ v.y -= 1.7*dot*ny; v.z -= 1.7*dot*nz; b.y = GH + ny*.17; b.z = z + nz*.17; BF.hitPost = true; sfx("post"); } } }
      // inside the goal: the net catches it
      const inside = Math.abs(b.x) < GW && b.y < GH && (side<0 ? b.z < z : b.z > z);
      if (inside){
        if (!BF.inNet){ BF.inNet = G; }
        const depth = Math.abs(b.z - z);
        if (depth > GD - .15){ if (!G.bulge) { G.bulge = {x:b.x, y:b.y, t:0, amp:Math.min(.55, Math.abs(v.z)*.03)}; sfx("net"); } v.z *= -.15; v.x *= .3; b.z = z + side*(GD - .15); }
        if (Math.abs(b.x) > GW - .12){ v.x *= -.2; b.x = Math.sign(b.x)*(GW - .12); }
        if (b.y > GH - .12){ v.y = -Math.abs(v.y)*.2; b.y = GH - .12; }
      }
    }
  }
  function updateNets(dt){
    for (const G of W.goals){
      if (!G.bulge) continue; const B = G.bulge; B.t += dt;
      const pos = G.backNet.geometry.attributes.position, a = pos.array, base = G.base, amp = B.amp * Math.exp(-B.t*2.6) * Math.cos(B.t*9);
      for (let i=0;i<a.length;i+=3){ const x = base[i], y = base[i+1] + GH/2; const d = Math.hypot(x - B.x, y - B.y); a[i+2] = base[i+2] + G.side*amp*Math.exp(-d*d*.9); }
      pos.needsUpdate = true; if (B.t > 2.2){ for (let i=0;i<a.length;i+=3) a[i+2] = base[i+2]; pos.needsUpdate = true; G.bulge = null; }
    }
  }
  function updateBall(dt){
    const b = W.ball;
    if (BF.mode === "path"){
      const P = BF.path; BF.t += dt / P.flight; const k = Math.min(1, BF.t);
      const prev = b.position.clone(); pathPos(P, k, b.position);
      BF.v = b.position.clone().sub(prev).divideScalar(Math.max(dt, 1e-4));
      if (P.onStep) P.onStep(k);
      if (k >= 1){ BF.mode = "free"; if (P.onEnd) P.onEnd(); }
      b.rotation.x -= dt*P.spinX; b.rotation.y += dt*(P.spinY||0);
      BF.trailPts.push(b.position.clone()); if (BF.trailPts.length > 28) BF.trailPts.shift();
    } else if (BF.mode === "free"){
      freeBall(dt); b.rotation.x -= dt*BF.v.length()*4;
    } else if (BF.mode === "held"){ /* carried by a keeper or player */ }
    W.ballShadow.position.set(b.position.x, .012, b.position.z); const sz = .5 + b.position.y*.12; W.ballShadow.scale.set(sz, sz, 1); W.ballShadow.material.opacity = Math.max(.15, 1 - b.position.y*.12);
  }

  /* ---------- effects ---------- */
  const fxList = [];
  function confetti(x, y, z, cols){
    const n = 140, g = new T.BufferGeometry(), p = new Float32Array(n*3), c = new Float32Array(n*3), vel = [];
    const pal = cols.map(h=>new T.Color(h));
    for (let i=0;i<n;i++){ p[i*3]=x; p[i*3+1]=y; p[i*3+2]=z; const cc = pal[i%pal.length]; c[i*3]=cc.r; c[i*3+1]=cc.g; c[i*3+2]=cc.b; vel.push([(Math.random()-.5)*9, 4+Math.random()*9, (Math.random()-.5)*9]); }
    g.setAttribute("position", new T.BufferAttribute(p,3)); g.setAttribute("color", new T.BufferAttribute(c,3));
    const pts = new T.Points(g, new T.PointsMaterial({size:.16, vertexColors:true, transparent:true})); W.fx.add(pts);
    fxList.push({obj:pts, vel, t:0, upd(dt){ const a = g.attributes.position.array; for (let i=0;i<n;i++){ vel[i][1] -= 6*dt; vel[i][0] *= .99; vel[i][2] *= .99; a[i*3]+=vel[i][0]*dt; a[i*3+1]=Math.max(.02, a[i*3+1]+vel[i][1]*dt); a[i*3+2]+=vel[i][2]*dt; } g.attributes.position.needsUpdate = true; pts.material.opacity = Math.max(0, 1 - this.t/3.5); return this.t < 3.5; }});
  }
  function flash(){ fxList.push({t:0, upd(){ W.flares.forEach(f=>f.material.opacity = .7 + Math.random()*.6); return this.t < 1.2; }, end(){ W.flares.forEach(f=>f.material.opacity = 1); }}); }
  function updateFx(dt){ for (let i=fxList.length-1;i>=0;i--){ const f = fxList[i]; f.t += dt; if (!f.upd(dt)){ if (f.obj){ W.fx.remove(f.obj); f.obj.geometry.dispose(); } f.end && f.end(); fxList.splice(i,1); } } }

  /* ---------- camera ---------- */
  const CAM = {pos:null, look:null, tPos:null, tLook:null, k:3.5, fovT:null};
  function camTo(pos, look, k=3.5){ CAM.tPos = pos.clone ? pos.clone() : new T.Vector3(...pos); CAM.tLook = look.clone ? look.clone() : new T.Vector3(...look); CAM.k = k; }
  function camSnap(pos, look){ camTo(pos, look); CAM.pos = CAM.tPos.clone(); CAM.look = CAM.tLook.clone(); }
  function updateCam(dt){
    if (!CAM.pos) return; const a = 1 - Math.exp(-CAM.k*dt);
    CAM.pos.lerp(CAM.tPos, a); CAM.look.lerp(CAM.tLook, a);
    camera.position.copy(CAM.pos); if (shake > 0){ camera.position.x += (Math.random()-.5)*shake; camera.position.y += (Math.random()-.5)*shake; shake = Math.max(0, shake - dt*1.6); }
    camera.lookAt(CAM.look);
    W.sun.target.position.set(CAM.look.x, 0, CAM.look.z); W.sun.position.set(CAM.look.x - 38, 70, CAM.look.z + 22);
  }

  /* ---------- HUD helpers ---------- */
  function tip(t){ ui.tip.innerHTML = t || ""; ui.tip.hidden = !t; }
  let bannerT = 0;
  function banner(text, kind="good", ms=1500){ ui.banner.textContent = text; ui.banner.dataset.kind = kind; ui.banner.classList.remove("on"); void ui.banner.offsetWidth; ui.banner.classList.add("on"); clearTimeout(bannerT); bannerT = setTimeout(()=>ui.banner.classList.remove("on"), ms); }
  function hudScore(t){ ui.score.hidden = !t; ui.score.innerHTML = t || ""; }
  function card(html, buttons){
    return new Promise(res=>{
      ui.card.innerHTML = `<div class="g3-card-in">${html}<div class="g3-card-b">${buttons.map((b,i)=>`<button type="button" class="btn ${i===0?"primary":""}" data-i="${i}">${b}</button>`).join("")}</div></div>`;
      ui.card.hidden = false; const first = ui.card.querySelector("button"); first && first.focus({preventScroll:true});
      ui.card.onclick = e => { const b = e.target.closest("button[data-i]"); if (!b) return; ui.card.hidden = true; ui.card.onclick = null; res(+b.dataset.i); };
    });
  }
  function drawTrail(){
    const c = ui.trail, g = c.getContext("2d"); g.clearRect(0,0,c.width,c.height);
    if (trail.length < 2) return; const now = performance.now();
    g.lineCap = "round"; g.lineJoin = "round";
    for (let i=1;i<trail.length;i++){ const a = trail[i-1], b = trail[i], age = (now - b.t)/450; if (age > 1) continue;
      g.strokeStyle = `rgba(245,197,66,${(1-age)*.85})`; g.lineWidth = 3 + 9*(i/trail.length)*(1-age); g.beginPath(); g.moveTo(a.x,a.y); g.lineTo(b.x,b.y); g.stroke(); }
    if (now - trail[trail.length-1].t > 500) trail = [];
  }
  function ringShow(x, y, k, ok){ const r = ui.ring; r.hidden = false; r.style.left = x+"px"; r.style.top = y+"px"; r.style.setProperty("--k", k.toFixed(3)); r.dataset.ok = ok ? "1" : "0"; }
  function ringHide(){ ui.ring.hidden = true; }
  function toScreen(v){ const p = v.clone().project(camera); return {x:(p.x+1)/2*ui.canvas.clientWidth, y:(1-p.y)/2*ui.canvas.clientHeight, behind:p.z>1}; }
  function screenRayToPlaneZ(sx, sy, z){
    const nd = new T.Vector2(sx/ui.canvas.clientWidth*2-1, -(sy/ui.canvas.clientHeight*2-1)), rc = new T.Raycaster(); rc.setFromCamera(nd, camera);
    const o = rc.ray.origin, d = rc.ray.direction; if (Math.abs(d.z) < 1e-5) return null; const t = (z - o.z)/d.z; if (t < 0) return null; return o.clone().addScaledVector(d, t);
  }

  /* ---------- main loop ---------- */
  function loop(){
    if (!running) return; raf = requestAnimationFrame(loop);
    let dt = Math.min(.05, clock.getDelta()); const sdt = dt*slow;
    W.crowd.userData.uni.uTime.value += dt; W.crowd.userData.uni.uExcite.value += ((game && game.excite || .18) - W.crowd.userData.uni.uExcite.value)*Math.min(1, dt*2);
    if (W.boardTex) W.boardTex.offset.x = (W.boardTex.offset.x + dt*.03) % 1;
    if (game && game.update) game.update(sdt, dt);
    updateBall(sdt); updateNets(sdt); updateFx(sdt);
    (game && game.humans || []).forEach(h=>animate(h, sdt));
    updateCam(dt); drawTrail();
    if (audio && game) audio.crowd.gain.value += (((game.excite||.18)*.5 + .1) - audio.crowd.gain.value)*Math.min(1, dt*2);
    if (W.composer && quality==="high") W.composer.render(); else renderer.render(scene, camera);
  }

  /* ---------- open / close ---------- */
  let finishFn = null;
  async function open(theme={}){
    const u = makeUI(); u.el.hidden = false; document.documentElement.classList.add("g3-open");
    if (!T){ u.load.hidden = false; const bar = u.load.querySelector(".g3-load-b span");
      try{ await loadThree(p=>bar.style.width = (p*100).toFixed(0)+"%"); }catch(e){ u.load.querySelector(".g3-load-t").textContent = "The 3D engine couldn't load. Check your connection and try again."; await new Promise(r=>setTimeout(r, 2200)); close(); throw e; }
      bar.style.width = "100%"; }
    if (!built){ u.load.hidden = false; u.load.querySelector(".g3-load-t").textContent = "Building the stadium…"; await new Promise(r=>setTimeout(r, 30)); try{ init(); }catch(e){ u.load.querySelector(".g3-load-t").textContent = "3D isn't supported on this device."; await new Promise(r=>setTimeout(r, 2200)); close(); throw e; } }
    if (!glbTried){ u.load.hidden = false; u.load.querySelector(".g3-load-t").textContent = "Warming up the players…"; await loadGLB(); }
    if (TTS && ui.vbtn){ ui.vbtn.hidden = false; ui.vbtn.dataset.on = voice ? "1" : "0"; }
    u.load.hidden = true; resize();
    paintCrowd(theme.c1 || "#1D6537", theme.c2 || "#ffffff", theme.awayC1);
    if (!running){ running = true; clock.getDelta(); loop(); }
    u.el.tabIndex = -1; u.el.focus({preventScroll:true});
    return true;
  }
  function close(){
    running = false; cancelAnimationFrame(raf); game = null; if (ui){ ui.el.hidden = true; ui.card.hidden = true; ringHide(); ui.bar.hidden = true; ui.power.hidden = true; }
    document.documentElement.classList.remove("g3-open");
    if (audio){ try{ audio.ctx.suspend(); }catch(e){} }
  }
  function abort(){ const f = finishFn; finishFn = null; close(); if (f) f({aborted:true}); }

  /* =====================================================================
     MINI-GAMES
     Each returns a promise of {success, goal, assist, save, quality, points}.
     spec.skill: 0–100 relevant attribute; spec.diff: 0–1 opponent quality.
     ===================================================================== */
  function kitFor(theme, away){ return away ? {shirt:theme.awayC1 || "#e5e7eb", shorts:theme.awayC2 || "#111827", socks:theme.awayC1 || "#e5e7eb"} : {shirt:theme.c1 || "#1D6537", shorts:theme.c2 || "#ffffff", socks:theme.c1 || "#1D6537"}; }
  function keeperKit(theme, away){ return {shirt: away ? "#22c55e" : "#f97316", shorts:"#111", socks: away ? "#22c55e" : "#f97316", gk:true}; }

  function setupScene(spec){
    clearPeople(); W.targets.clear(); W.reticle.visible = false; ringHide(); ui.bar.hidden = true; ui.power.hidden = true; slow = 1;
    for (const G of W.goals){ G.bulge = null; const a = G.backNet.geometry.attributes.position.array; for (let i=0;i<a.length;i++) a[i] = G.base[i]; G.backNet.geometry.attributes.position.needsUpdate = true; }
    BF.inNet = null; BF.hitPost = false;
  }
  function makeMe(spec, x, z){
    const th = spec.theme || {}, me = human({...kitFor(th), skin:spec.skin, hair:spec.hair, number:spec.number, name:spec.surname, gk:spec.gkMe, boot:spec.boot, sleeves:spec.sleeves});
    me.root.position.set(x, 0, z); return me;
  }
  function makeKeeper(spec, defendingAway=true){ const k = human({...keeperKit(spec.theme||{}, defendingAway), skin:pick3(SKINS)}); k.root.position.set(0, 0, GZ + .4); k.face = 0; k.state = "ready"; return k; }

  // analytic save check: can the keeper get a hand to it before it crosses the line?
  function keeperPlan(K, target, flight, skill, opts={}){
    const reach = .95 + skill*.35, speed = 4.6 + skill*3.2, react = opts.guess ? 0 : (.34 - skill*.18) + (opts.screened ? .12 : 0);
    const kx = K.root.position.x, ky = 1.05, dx = target.x - kx, dy = Math.max(0, target.y - ky), d = Math.hypot(dx, dy*1.15);
    const avail = Math.max(0, flight - react), cover = reach + speed*avail;
    const margin = cover - d; let save = Math.abs(target.x) < GW + .3 && target.y < GH + .25 && Math.random() < 1/(1 + Math.exp(-margin*2.6)) * (.78 + skill*.2);
    // a guessing penalty keeper commits early: right side or nothing
    if (opts.guess){ save = Math.sign(target.x || .001) === opts.guess.dir && Math.abs(target.x - opts.guess.x) < reach + 1.1 && target.y < 2.2 + skill*.15 ? Math.random() < .72 + skill*.2 : Math.abs(target.x) < .8 && target.y < 1.7 && opts.guess.dir===0; }
    const corner = Math.abs(target.x) > GW - .55 && (target.y > GH - .5 || target.y < .45);
    if (save && corner) save = Math.random() < .3 + skill*.25;
    return {save, react, reachX: kx + Math.sign(dx)*Math.min(Math.abs(dx), cover*.95), reachY: Math.min(GH, ky + Math.min(dy, cover*.7))};
  }
  function diveKeeper(K, tx, ty, react, flight){
    setTimeout(()=>{ if (!K || K.state!=="ready") return; const dir = Math.sign(tx - K.root.position.x) || (Math.random()<.5?-1:1);
      K.state = "dive"; K.t = 0; K.dive = {x0:K.root.position.x, z0:K.root.position.z, x1: Math.abs(tx - K.root.position.x) < .5 ? K.root.position.x : tx - dir*.55, z1:K.root.position.z - .25, h:ty, dir, dur:Math.max(.3, flight - react + .12)};
      if (Math.abs(tx - K.root.position.x) < .55){ K.state = "ready"; K.root.position.y = 0; }
    }, react*1000/slow);
  }

  /* ----- SHOOTING (penalty, free kick, edge of the box, 1v1, long shot, volley, header, tap-in) ----- */
  function shotGame(spec){
    return new Promise(resolve=>{
      setupScene(spec);
      const th = spec.theme || {}, skill = (spec.skill ?? 60)/100, diff = spec.diff ?? .5, kSkill = clamp01(.25 + diff*.6 + (spec.keeperBoost||0));
      const bx = spec.ball[0], bz = spec.ball[1];
      const me = makeMe(spec, bx + (spec.foot==="L" ? .75 : -.75), bz + 1.5); faceTo(me, bx, bz);
      const K = makeKeeper(spec); faceTo(K, bx, bz); K.face = Math.atan2(bx - K.root.position.x, bz - K.root.position.z);
      if (spec.noKeeper){ K.root.visible = false; K.root.position.x = 40; }
      const humans = [me, K], wall = [], defs = []; me.state = "idle";
      if (spec.wall){ // wall 9.15m from the ball, on the line to the near post
        const dir = new T.Vector3(-bx, 0, GZ - bz).normalize(), c = new T.Vector3(bx, 0, bz).addScaledVector(dir, 9.15), perp = new T.Vector3(-dir.z, 0, dir.x);
        for (let i=0;i<spec.wall;i++){ const h = human({...kitFor(th, true)}); const off = (i - (spec.wall-1)/2)*.62 + (bx>0?-.35:.35); h.root.position.copy(c).addScaledVector(perp, off); faceTo(h, bx, bz); h.state = "wall"; h.wallHands = true; wall.push(h); humans.push(h); }
      }
      (spec.defenders||[]).forEach(d=>{ const h = human({...kitFor(th, true)}); h.root.position.set(d[0], 0, d[1]); faceTo(h, bx, bz); h.state = d[2] || "idle"; h.chase = d[3]; defs.push(h); humans.push(h); });
      (spec.mates||[]).forEach(d=>{ const h = human({...kitFor(th)}); h.root.position.set(d[0], 0, d[1]); faceTo(h, 0, GZ); h.state = "jog"; h.vel.set(0,0,-3); humans.push(h); h.mate = true; });
      const incoming = spec.cross; // {from:[x,y,z], h, t}
      let ring = null;
      if (spec.setupTargets){ const [tx, ty] = spec.setupTargets; ring = new T.Group(); const o = new T.Mesh(new T.RingGeometry(.5,.75,40), new T.MeshBasicMaterial({color:0x7AA2FF, transparent:true, opacity:.85, side:T.DoubleSide})), i2 = new T.Mesh(new T.CircleGeometry(.35,40), new T.MeshBasicMaterial({color:0xF5C542, transparent:true, opacity:.9, side:T.DoubleSide}));
        ring.add(o); ring.add(i2); ring.position.set(tx, ty, GZ + .03); W.targets.add(ring); }
      if (incoming) ballAt(...incoming.from); else ballAt(bx, BALL_R, bz);
      // camera behind the shooter
      const camPos = new T.Vector3(bx*.95 + (spec.foot==="L" ? -.9 : .9), spec.camH || 2.5, bz + (spec.camBack || 5.6)), look = new T.Vector3(bx*.3, .9, GZ);
      camSnap(new T.Vector3(bx + 10, 7, bz + 14), look); camTo(camPos, look, 2.6);
      ui.title.textContent = spec.title || "Shoot"; hudScore(spec.score || "");
      let phase = "aim", tLeft = spec.timer || 0, crossT = 0, swipeOK = !incoming, result = null, endT = 0;
      const G = {humans, excite:.22};
      tip(spec.tip || (incoming ? "Swipe when the ring turns <b>gold</b> to strike it first time" : "Swipe from the ball towards goal. Faster = harder. Bend your swipe to curl it."));
      if (spec.timer){ ui.bar.hidden = false; }
      const aimTarget = (sw) => {
        const bs = toScreen(W.ball.position), gs = toScreen(new T.Vector3(0, GH*.55, GZ));
        const gain = clamp(Math.abs(gs.y - bs.y) / Math.max(60, ui.canvas.clientHeight*.3), 1, 3.4);
        const ex = bs.x + (sw.b.x - sw.a.x)*gain, ey = bs.y + (sw.b.y - sw.a.y)*gain;
        const hit = screenRayToPlaneZ(ex, ey, GZ); return hit;
      };
      G.onMove = s => { if (!swipeOK || phase!=="aim") return; const a = analyseSwipe(s); if (a.len < 15) return; const t = aimTarget(a); if (!t) return; W.reticle.visible = true; W.reticle.position.set(clamp(t.x,-6,6), clamp(t.y, .1, 3.6), GZ + .05); };
      // keyboard: arrows aim, A/D curl, hold Space for power
      const kb = {x:0, y:1.1, curl:0, t0:0};
      const kbShow = () => { W.reticle.visible = true; W.reticle.position.set(kb.x, kb.y, GZ + .05); tip(`Aim with the arrows${spec.cross?"":", A and D to curl"}${kb.curl?` (curl ${kb.curl>0?"right":"left"})`:""}, hold <b>Space</b> and release to shoot`); };
      G.onKeyDown = key => { if (phase!=="aim") return;
        if (key==="ArrowLeft") kb.x = Math.max(-GW-.4, kb.x - .3); if (key==="ArrowRight") kb.x = Math.min(GW+.4, kb.x + .3);
        if (key==="ArrowUp") kb.y = Math.min(GH+.4, kb.y + .25); if (key==="ArrowDown") kb.y = Math.max(.15, kb.y - .25);
        if (key==="a"||key==="A") kb.curl = Math.max(-2, kb.curl - 1); if (key==="d"||key==="D") kb.curl = Math.min(2, kb.curl + 1);
        if (key===" " && !kb.t0){ kb.t0 = performance.now(); ui.power.hidden = false; }
        kbShow(); };
      G.onKeyUp = key => { if (key!==" " || !kb.t0 || phase!=="aim") return; const held = (performance.now() - kb.t0)/1000; kb.t0 = 0;
        shoot(new T.Vector3(kb.x, kb.y, GZ), clamp(held/.9*1.15, .25, 1.5), kb.curl*.07); };
      G.kbTick = () => { if (kb.t0){ const held = (performance.now() - kb.t0)/1000; ui.power.querySelector("span").style.width = Math.min(100, held/.9*1.15/1.4*100)+"%"; ui.power.dataset.hot = held/.9*1.15 > 1.1 ? "1" : "0"; } };
      G.onUp = sw => {
        W.reticle.visible = false;
        if (phase!=="aim" || sw.len < 18 || sw.dy > -8) return;
        let tgt = aimTarget(sw); if (!tgt) return;
        shoot(tgt, clamp(sw.speed / 2.4, .2, 1.6), sw.bend);
      };
      function shoot(tgt, pw, bend){
        W.reticle.visible = false;
        // timing for first-time strikes
        let timing = 1;
        if (incoming){ const k = crossT / incoming.t; timing = 1 - Math.min(1, Math.abs(k - .86)/.2); if (timing <= 0){ banner(k < .86 ? "Too early" : "Too late", "bad", 900); finishShot({miss:true, why: k<.86?"early":"late"}); phase = "done"; return; } }
        const speed = (spec.header ? 13 : 15) + pw*17 + skill*3;
        // accuracy: skill, power extremes, pressure and timing
        const err = (.12 + (1-skill)*.55 + Math.max(0, pw-1.05)*1.2 + (spec.pressure||0)*.3 + (1-timing)*.9) * (spec.header ? 1.3 : 1);
        tgt.x += gaussR()*err*.6; tgt.y += gaussR()*err*.45 + Math.max(0, pw - 1.1)*1.6;
        tgt.y = Math.max(BALL_R, tgt.y); tgt.z = GZ;
        const from = W.ball.position.clone(), dist = from.distanceTo(tgt), flight = dist / speed;
        G.final = tgt.clone();
        let curve = clamp(bend * 26, -4.5, 4.5) * (spec.header ? .2 : 1) * (.5 + skill*.6);
        let arc = Math.max(0, (tgt.y - from.y) < 1.4 ? .25 + dist*.012 : .15) + (spec.chip ? 0 : 0);
        // chip: a slow, high swipe
        const chip = spec.chipAllowed && pw < .55 && tgt.y > 1.2; if (chip){ arc = 2.2 + dist*.05; }
        // keeper decision
        const guess = spec.keeperGuess ? {dir:spec.keeperGuess.dir, x:spec.keeperGuess.dir*2.2, h:spec.keeperGuess.h} : spec.penalty ? {dir: Math.random() < .17 ? 0 : (Math.random()<.5?-1:1), x:0} : null; if (guess && !spec.keeperGuess) guess.x = guess.dir*2.2;
        const plan = keeperPlan(K, tgt, chip ? flight*1.6 : flight, kSkill * (chip ? .5 : 1) * (spec.oneVone ? .9 : 1), {guess, screened: !!spec.wall});
        if (spec.noKeeper) plan.save = false;
        // wall and defender blocks
        let blocked = null;
        if (wall.length){ const wz = wall[0].root.position.z, k = (wz - from.z)/(tgt.z - from.z); const p = pathPos({from, to:tgt, arc, curve}, clamp01(k), new T.Vector3()); const xs = wall.map(h=>h.root.position.x); const minx = Math.min(...xs) - .32, maxx = Math.max(...xs) + .32; if (p.x > minx && p.x < maxx && p.y < 2.05 + .25) blocked = {k:clamp01(k), wallHit:true}; }
        defs.forEach(h=>{ if (blocked) return; const dz = h.root.position.z, k = (dz - from.z)/(tgt.z - from.z); if (k <= .02 || k >= .98) return; const p = pathPos({from, to:tgt, arc, curve}, k, new T.Vector3()); if (Math.abs(p.x - h.root.position.x) < .55 && p.y < 1.9 && Math.random() < .8) blocked = {k}; });
        // kick
        me.state = incoming ? (spec.header ? "header" : "volley") : "kick"; me.t = 0; me.foot = spec.foot || "R"; me.kickDur = .35;
        wall.forEach(h=>{ h.state = "jump"; h.t = 0; });
        phase = "flight"; tip(""); G.excite = .5; rec.length = 0; G.recording = true;
        setTimeout(()=>{ if (!running || game!==G) return; sfx("kick", .6 + pw*.4); strike(); }, (incoming ? 40 : 190)/slow);
        function strike(){
        const onTarget = Math.abs(tgt.x) < GW - .05 && tgt.y < GH - .05;
        if (!plan.save || blocked || !onTarget) { if (K.state==="ready") diveKeeper(K, guess ? guess.x : (onTarget ? plan.reachX : clamp(tgt.x, -GW, GW)*.6), onTarget ? plan.reachY*.7 : 1, plan.react, flight); }
        else diveKeeper(K, tgt.x, tgt.y, plan.react, flight);
        if (guess){ setTimeout(()=>{ if (K.state==="ready" && guess.dir!==0){ K.state = "dive"; K.t = 0; K.dive = {x0:0, z0:K.root.position.z, x1:guess.x, z1:K.root.position.z-.2, h:Math.min(1.6, tgt.y), dir:guess.dir, dur:.55}; } }, 30); }
        launch(from, tgt, chip ? flight*1.6 : flight, arc, curve, {spinX: speed*6, spinY: curve*4,
          onStep: k => { if (blocked && k >= blocked.k && BF.mode==="path"){ BF.mode = "free"; BF.v.set((Math.random()-.5)*6, 3 + Math.random()*3, 6 + Math.random()*4); sfx("kick", .5); banner(blocked.wallHit ? "Off the wall!" : "Blocked!", "bad"); finishShot({blocked:true}); }
            if (!blocked && plan.save && onTarget && k > .985 && BF.mode==="path"){ BF.mode = "free"; const parry = Math.random() < .55; BF.v.set((Math.random()-.5)*5, parry ? 2 + Math.random()*3 : 0, parry ? 7 + Math.random()*5 : 0); if (!parry){ BF.mode = "held"; } sfx("kick", .7); G.excite = .3; banner(parry ? "Saved!" : "Held!", "bad"); sfx("ooh"); finishShot({saved:true}); } },
          onEnd: () => { BF.v.multiplyScalar(.9); }});
        ui.power.hidden = false; ui.power.querySelector("span").style.width = Math.min(100, pw/1.4*100)+"%"; ui.power.dataset.hot = pw > 1.1 ? "1" : "0";
        setTimeout(()=>ui.power.hidden = true, 900);
        camTo(new T.Vector3(from.x*.7 + 1, 3.1, from.z + 5.5), new T.Vector3(tgt.x*.5, 1.1, GZ), 1.4);
        }
      }
      const rec = [];
      function finishShot(r){ if (result) return; result = r; endT = 0; }
      G.update = (dt, rdt) => {
        if (G.kbTick) G.kbTick();
        if (G.recording && rec.length < 400) rec.push({b:W.ball.position.clone(), h:humans.map(h=>[h.root.position.clone(), h.root.rotation.z, h.face])});
        if (G.replay){ G.replay.t += rdt*.5; const i = Math.min(rec.length-1, Math.floor(G.replay.t*60)); const f = rec[i]; if (f){ W.ball.position.copy(f.b); humans.forEach((h,j)=>{ h.root.position.copy(f.h[j][0]); h.root.rotation.z = f.h[j][1]; h.face = f.h[j][2]; }); } if (i >= rec.length-1 && !G.replay.done){ G.replay.done = true; ui.el.classList.remove("g3-replay"); G.replay.cb(); } return; }
        if (spec.timer && phase==="aim"){ tLeft -= rdt; ui.bar.querySelector("span").style.width = Math.max(0, tLeft/spec.timer*100) + "%"; ui.bar.querySelector("em").textContent = spec.timerLabel || "Defender closing in";
          defs.forEach(h=>{ if (!h.chase) return; h.state = "run"; const to = W.ball.position; const d = new T.Vector3(to.x - h.root.position.x, 0, to.z - h.root.position.z); const L = d.length(); if (L > .8){ h.root.position.addScaledVector(d.normalize(), rdt*5.2); faceTo(h, to.x, to.z); } });
          if (tLeft <= 0){ phase = "done"; ui.bar.hidden = true; const h = defs[0]; if (h){ h.state = "slide"; h.t = 0; } banner("Tackled!", "bad"); BF.mode = "free"; BF.v.set(4, .5, 3); finishShot({tackled:true}); } }
        if (incoming && phase==="aim"){
          crossT += dt; const k = Math.min(1.25, crossT / incoming.t);
          const to = new T.Vector3(bx, spec.header ? 1.95 : .55, bz);
          const fr = new T.Vector3(...incoming.from); const p = new T.Vector3().lerpVectors(fr, to, k); p.y = lerp(fr.y, to.y, k) + incoming.h*4*k*(1-k); W.ball.position.copy(p); W.ball.rotation.x += dt*12;
          const ok = k > .66 && k < 1.06; swipeOK = true; const sp = toScreen(to); ringShow(sp.x, sp.y, Math.max(0, 1 - k), ok && Math.abs(k-.86) < .2);
          if (k >= 1.25){ phase = "done"; ringHide(); banner("Missed it!", "bad"); BF.mode = "free"; BF.v.set(-6, 0, 2); finishShot({miss:true, why:"late"}); }
        } else ringHide();
        // mates make their runs
        humans.forEach(h=>{ if (h.mate && phase==="aim"){ h.root.position.addScaledVector(h.vel, dt); } });
        if (result){ endT += dt;
          const scored = BF.inNet && !result.saved && !result.blocked;
          if (!result.decided && (scored || endT > 1.9 || (BF.mode==="free" && W.ball.position.z < GZ - 1 && !BF.inNet) )){
            result.decided = true; const goal = !!(BF.inNet && !result.saved && !result.blocked);
            if (goal){ result.goal = true; G.recording = false; say(line("goal", spec)); 
              if (!spec.quickGoal && rec.length > 20){ celebrateGoal(me, th, true); setTimeout(()=>{ if (game!==G) return; BF.mode = "held"; G.replay = {t:0, cb:()=>{ BF.mode = "free"; celebrateGoal(me, th); }}; ui.el.classList.add("g3-replay"); const f = G.final || new T.Vector3(0,1,GZ); camSnap(new T.Vector3(f.x > 0 ? -3.4 : 3.4, .9, GZ - 1.2), new T.Vector3(W.ball.position.x, 1, GZ + 6)); camTo(new T.Vector3(f.x > 0 ? -3.2 : 3.2, 1, GZ - 1.4), new T.Vector3(f.x*.5, 1, GZ + 2), 1.5); }, 1300); }
              else celebrateGoal(me, th); }
            else if (!result.saved && !result.blocked && !result.tackled && !result.miss){ banner(BF.hitPost ? "Off the woodwork!" : "Wide!", "bad"); sfx("groan"); say(line(BF.hitPost ? "post" : "wide", spec)); }
            else if (result.saved) say(line("save", spec)); else if (result.blocked) say(line("blocked", spec));
            let hitTarget = null; if (ring && G.final){ const d = Math.hypot(G.final.x - ring.position.x, G.final.y - ring.position.y); hitTarget = d < .4 ? 3 : d < .8 ? 1 : 0; if (hitTarget) banner(hitTarget===3 ? "BULLSEYE +3" : "On target +1", "goal", 1400); }
            setTimeout(()=>{ const q = result.goal ? 1 : result.saved ? .55 : result.blocked ? .35 : .2; resolve({success:!!result.goal, goal:!!result.goal, quality:q, saved:!!result.saved, post:BF.hitPost, hitTarget, missWhy:result.why}); }, result.goal ? (spec.quickGoal ? 1800 : rec.length > 20 ? 1300 + rec.length/30*1000 + 2600 : 3200) : 1600);
          }
        }
        if (BF.mode==="path" && !result){ const p = W.ball.position; if (p.z < GZ - .05 && !BF.crossed){ BF.crossed = true; } if (BF.inNet && !result) finishShot({}); }
        if (BF.mode==="free" && !result && phase==="flight"){ finishShot({}); }
      };
      game = G;
    });
  }
  function celebrateGoal(me, th, firstHalf){
    if (firstHalf || !me.celebrated){ slow = .45; setTimeout(()=>slow = 1, 900); shake = .25; flash(); sfx("roar"); sfx("whistle", .4);
    banner(pick3(["GOAL!","WHAT A FINISH!","GOAL!!","SCORES!","TOP BINS!"]), "goal", 2600);
    game.excite = 1; confetti(0, 3, GZ - 4, [th.c1||"#F5C542", th.c2||"#ffffff", "#F5C542"]); me.celebrated = true; if (firstHalf) return; }
    if (navigator.vibrate) try{ navigator.vibrate([60, 40, 120]); }catch(e){}
    setTimeout(()=>{ if (!me) return; me.state = "celebrate"; me.t = 0; me.celeb = (window.G3_CELEB || pick3(["arms","slide","fist"])); me.slideDir = -1; faceTo(me, me.root.position.x*.5, me.root.position.z + 10);
      camTo(new T.Vector3(me.root.position.x + 2.5, 1.7, me.root.position.z - 4.5), new T.Vector3(me.root.position.x, 1.2, me.root.position.z), 2); }, 700);
  }

  /* ----- PASSING: thread it through to a runner ----- */
  function passGame(spec){
    return new Promise(resolve=>{
      setupScene(spec);
      const th = spec.theme||{}, skill = (spec.skill ?? 60)/100, diff = spec.diff ?? .5;
      const bx = spec.ball[0], bz = spec.ball[1];
      const me = makeMe(spec, bx - .4, bz + 1); faceTo(me, 0, GZ); ballAt(bx, BALL_R, bz);
      const K = makeKeeper(spec); const humans = [me, K];
      const runners = (spec.runners || [[-9, bz - 6, -1, -1.2], [8, bz - 8, 1, -1.1]]).map(r=>{ const h = human({...kitFor(th)}); h.root.position.set(r[0], 0, r[1]); h.state = "run"; h.vel.set(r[2]*1.2, 0, r[3]*6.2); h.vel.z = -6.2; faceTo(h, r[0] + r[2]*3, r[1] - 10); humans.push(h); return h; });
      const defs = (spec.defs || [[-3, bz - 5], [4, bz - 6], [0, bz - 12]]).map(d=>{ const h = human({...kitFor(th, true)}); h.root.position.set(d[0], 0, d[1]); faceTo(h, bx, bz); h.state = "jog"; humans.push(h); return h; });
      camSnap(new T.Vector3(bx, 9, bz + 14), new T.Vector3(bx*.3, 0, bz - 12)); camTo(new T.Vector3(bx*.7, 6.5, bz + 9), new T.Vector3(bx*.2, 0, bz - 12), 2.4);
      ui.title.textContent = spec.title || "Through ball"; hudScore(spec.score || "");
      tip(spec.tip || "Swipe towards a runner to play the pass. Lead them: aim into the space ahead.");
      let phase = "aim", t = 0, result = null, endT = 0, recv = null;
      const G = {humans, excite:.25};
      let sel = 0; G.onKeyDown = key => { if (phase!=="aim") return; if (key==="ArrowLeft"||key==="ArrowRight"){ sel = (sel + (key==="ArrowLeft"?-1:1) + runners.length) % runners.length; const r = runners[sel].root.position; W.reticle.visible = true; W.reticle.rotation.x = -Math.PI/2; W.reticle.position.set(r.x, .05, r.z - 3); tip("Left and right to pick a runner, <b>Space</b> to play it"); }
        if (key===" "){ const r = runners[sel].root.position; const lead = r.clone().addScaledVector(runners[sel].vel, .9); const s1 = toScreen(W.ball.position), s2 = toScreen(lead); W.reticle.visible = false; W.reticle.rotation.x = 0; G.onUp({a:{x:s1.x,y:s1.y}, b:{x:s1.x + (s2.x-s1.x)/1.8, y:s1.y + (s2.y-s1.y)/1.8}, len:99, speed:1.9, bend:0, dx:1, dy:-1}); } };
      G.onUp = sw => {
        if (phase!=="aim" || sw.len < 20) return;
        const end = screenRayToGround(sw.b.x + (sw.b.x - sw.a.x)*.8, sw.b.y + (sw.b.y - sw.a.y)*.8); if (!end) return;
        const pw = clamp(sw.speed/2.2, .3, 1.4), from = W.ball.position.clone();
        const err = .5 + (1-skill)*1.8 + Math.max(0, pw-1.05)*2; end.x += gaussR()*err*.5; end.z += gaussR()*err*.5; end.y = BALL_R;
        const dist = from.distanceTo(end), speed = 10 + pw*14, flight = dist/speed;
        // which runner is closest to where the pass arrives when it arrives?
        let best = null; runners.forEach(h=>{ const fut = h.root.position.clone().addScaledVector(h.vel, flight); const d = fut.distanceTo(end); if (!best || d < best.d) best = {h, d}; });
        // interception: a defender near the line of the pass
        let cut = null; defs.forEach(h=>{ const p = h.root.position, ab = end.clone().sub(from), ap = p.clone().sub(from); const k = clamp01(ap.dot(ab)/ab.lengthSq()); const c = from.clone().addScaledVector(ab, k); const reachD = 1.1 + diff*.9 + (1-pw)*1.1; if (c.distanceTo(p) < reachD && k > .08 && !cut) cut = {h, k}; });
        me.state = "kick"; me.t = 0; me.kickDur = .4; sfx("kick", .5);
        const lofted = sw.bend && Math.abs(sw.bend) > .05;
        launch(from, end, flight, lofted ? 2.5 : .05, clamp(sw.bend*16, -3, 3), {spinX: speed*5, onEnd:()=>{}});
        if (cut){ setTimeout(()=>{ if (phase==="flight"){ BF.mode = "free"; BF.v.set((Math.random()-.5)*4, 1, 4); cut.h.state = "slide"; cut.h.t = 0; banner("Intercepted!", "bad"); sfx("groan"); finish({intercepted:true}); } }, flight*cut.k*1000/slow); }
        recv = best && best.d < 2.2 + skill*.8 ? best.h : null;
        phase = "flight"; tip(""); camTo(new T.Vector3(end.x*.6 + 6, 8, end.z + 12), new T.Vector3(end.x, 0, end.z - 4), 1.8);
        setTimeout(()=>{ if (phase!=="flight") return;
          if (!recv){ banner("Overhit!", "bad"); sfx("groan"); finish({miss:true}); return; }
          // the runner takes it and shoots: goal chance from teammate quality and angle
          BF.mode = "rest"; W.ball.position.copy(recv.root.position).add(new T.Vector3(0, BALL_R, -.6)); phase = "finish"; recv.state = "kick"; recv.t = 0; recv.kickDur = .4;
          const q = clamp((spec.mateSkill ?? .55) + (1 - Math.min(1, Math.abs(recv.root.position.x)/20))*.25 - diff*.2, .2, .92), goal = Math.random() < q;
          const tgt = new T.Vector3(goal ? (Math.random()<.5?-1:1)*(GW - .5 - Math.random()) : (Math.random()<.5?-1:1)*(GW + .3 + Math.random()), goal ? .3 + Math.random()*1.6 : .5 + Math.random()*2, GZ);
          const fl = W.ball.position.distanceTo(tgt)/26; sfx("kick", .8);
          const sv = !goal && Math.random() < .55; if (sv) { tgt.x = clamp(tgt.x, -GW + .4, GW - .4); }
          diveKeeper(K, tgt.x, tgt.y, .15, fl);
          launch(W.ball.position.clone(), tgt, fl, .3, 0, {spinX:150, onStep:k=>{ if (sv && k > .97 && BF.mode==="path"){ BF.mode = "free"; BF.v.set(3, 2, 6); banner("Saved!", "bad"); sfx("ooh"); finish({chance:true}); } }});
          camTo(new T.Vector3(recv.root.position.x + 5, 3, recv.root.position.z + 6), new T.Vector3(0, 1, GZ), 2);
          setTimeout(()=>{ if (result) return; if (BF.inNet){ celebrateGoal(recv, th); banner("ASSIST!", "goal", 2600); say(line("assist", spec)); finish({assist:true}); } else { banner("Chance created", "warn"); sfx("groan"); finish({chance:true}); } }, (fl+.5)*1000/slow);
        }, flight*1000/slow + 60);
      };
      function finish(r){ if (result) return; result = r; phase = "done"; setTimeout(()=>resolve({success:!!(r.assist||r.chance), assist:!!r.assist, quality: r.assist?1:r.chance?.6:.15}), r.assist ? 3200 : 1500); }
      G.update = dt => {
        t += dt;
        if (phase==="aim" || phase==="flight") runners.forEach(h=>{ h.root.position.addScaledVector(h.vel, dt); if (h.root.position.z < GZ + 12) h.vel.multiplyScalar(.96); });
        defs.forEach((h,i)=>{ const tgt = runners[i % runners.length].root.position; const d = new T.Vector3(tgt.x - h.root.position.x, 0, tgt.z - h.root.position.z + 1.5); if (d.length() > .6 && phase!=="done"){ h.root.position.addScaledVector(d.normalize(), dt*(4.4 + diff*1.6)); h.state = "run"; faceTo(h, tgt.x, tgt.z); } });
        if (phase==="aim" && t > (spec.time || 5)){ banner("Too slow, closed down", "bad"); finish({miss:true}); }
        ui.bar.hidden = phase!=="aim"; if (phase==="aim"){ ui.bar.querySelector("span").style.width = Math.max(0, 1 - t/(spec.time||5))*100+"%"; ui.bar.querySelector("em").textContent = "Runners on the move"; }
      };
      game = G;
    });
  }
  function screenRayToGround(sx, sy){ const nd = new T.Vector2(sx/ui.canvas.clientWidth*2-1, -(sy/ui.canvas.clientHeight*2-1)), rc = new T.Raycaster(); rc.setFromCamera(nd, camera); const o = rc.ray.origin, d = rc.ray.direction; if (d.y >= -1e-4) return null; const t = (BALL_R - o.y)/d.y; return o.clone().addScaledVector(d, t); }

  /* ----- DRIBBLING: beat your man with the right move at the right time ----- */
  function dribbleGame(spec){
    return new Promise(resolve=>{
      setupScene(spec);
      const th = spec.theme||{}, skill = (spec.skill ?? 60)/100, diff = spec.diff ?? .5;
      const me = makeMe(spec, spec.ball[0], spec.ball[1]); me.state = "run"; ballAt(spec.ball[0], BALL_R, spec.ball[1] - .8);
      const n = spec.count || 2, defs = [];
      for (let i=0;i<n;i++){ const h = human({...kitFor(th, true)}); h.root.position.set(spec.ball[0] + (Math.random()-.5)*2, 0, spec.ball[1] - 10 - i*9); h.state = "jog"; h.lean = (Math.random()<.5?-1:1); defs.push(h); }
      const K = makeKeeper(spec); const humans = [me, K, ...defs];
      ui.title.textContent = spec.title || "Take him on"; hudScore(spec.score||"");
      tip("When the ring turns <b>gold</b>, swipe <b>left</b> or <b>right</b> away from the way he leans. Swipe <b>up</b> to knock it past him.");
      let idx = 0, phase = "run", result = null, window_ = null, beaten = 0;
      const G = {humans, excite:.25};
      const speed = 6.5 + skill*1.5;
      G.onKeyDown = key => { const m = {ArrowLeft:[-80,0], ArrowRight:[80,0], ArrowUp:[0,-80]}[key]; if (m) G.onUp({dx:m[0], dy:m[1], len:80}); };
      G.onUp = sw => {
        if (phase!=="run" || !window_) return;
        const d = defs[idx], dirX = Math.abs(sw.dx) > Math.abs(sw.dy) ? Math.sign(sw.dx) : 0, up = sw.dy < -30 && Math.abs(sw.dx) < Math.abs(sw.dy);
        const dist = d.root.position.distanceTo(me.root.position), k = clamp01((dist - 1.6)/3.4), perfect = Math.abs(k - .45) < .22 + skill*.12;
        const right = up ? (Math.random() < .45 + skill*.3) : dirX !== 0 && dirX !== d.lean;
        window_ = null; ringHide();
        if (perfect && right && Math.random() < .78 + skill*.2 - diff*.15){ beaten++; banner(pick3(["Skinned him!","Nutmeg!","Gone past!","Elastico!"]), "good", 900); say(line("beaten")); sfx("ooh", .6); G.excite = .45; me.side = (me.side||0) + (dirX || 0)*1.6; d.state = "slide"; d.t = 0; d.beaten = true; idx++; slow = .5; setTimeout(()=>slow = 1, 380);
          if (idx >= defs.length){ phase = "through"; tip(""); setTimeout(()=>{ G.done = true; resolve({success:true, beaten, quality:1, through:true}); }, 700); } }
        else { phase = "lost"; d.state = "slide"; d.t = 0; banner(perfect ? "Read it!" : "Mistimed!", "bad"); sfx("groan"); BF.mode = "free"; BF.v.set(3*(d.lean||1), .6, 4); setTimeout(()=>resolve({success:false, beaten, quality:beaten/(defs.length+1)}), 1500); }
      };
      G.update = dt => {
        if (phase==="run"){
          me.root.position.z -= speed*dt; me.root.position.x += ((me.side||0) - me.root.position.x + spec.ball[0])*dt*2;
          W.ball.position.set(me.root.position.x, BALL_R, me.root.position.z - .75 + Math.sin(performance.now()/120)*.08); W.ball.rotation.x -= dt*speed*9;
          const d = defs[idx];
          if (d){ const dist = d.root.position.distanceTo(me.root.position); faceTo(d, me.root.position.x, me.root.position.z); d.state = dist < 6 ? "ready" : "jog"; d.root.position.x += Math.sign(me.root.position.x - d.root.position.x)*dt*.8; d.root.position.z += dt*1.4;
            d.chest.rotation.z = d.lean*.25;
            if (dist < 6.5 && dist > 1.2){ window_ = true; const sp = toScreen(d.root.position.clone().add(new T.Vector3(0,1.2,0))); const k = clamp01((dist - 1.6)/3.4); ringShow(sp.x, sp.y, k, Math.abs(k-.45) < .22 + skill*.12); }
            if (dist <= 1.2 && phase==="run"){ phase = "lost"; ringHide(); banner("Dispossessed", "bad"); sfx("groan"); d.state = "slide"; d.t = 0; BF.mode = "free"; BF.v.set(2, .4, 4); setTimeout(()=>resolve({success:false, beaten, quality:beaten/(defs.length+1)}), 1400); } }
          defs.forEach(h=>{ if (h.beaten){ h.root.position.z += dt*1; } });
          camTo(new T.Vector3(me.root.position.x*.8, 2.6, me.root.position.z + 6), new T.Vector3(me.root.position.x*.5, 1, me.root.position.z - 8), 4);
        } else if (phase==="through"){ me.root.position.z -= speed*dt; W.ball.position.set(me.root.position.x, BALL_R, me.root.position.z - .75); }
      };
      camSnap(new T.Vector3(spec.ball[0], 2.6, spec.ball[1] + 6), new T.Vector3(spec.ball[0]*.5, 1, spec.ball[1] - 8));
      game = G;
    });
  }

  /* ----- DEFENDING: time the tackle, or throw yourself in front of it ----- */
  function tackleGame(spec){
    return new Promise(resolve=>{
      setupScene(spec);
      const th = spec.theme||{}, skill = (spec.skill ?? 60)/100, diff = spec.diff ?? .5;
      const start = spec.ball || [0, -20];
      const me = makeMe(spec, start[0], start[1] + 1); faceTo(me, start[0], start[1] - 20); me.face = Math.PI; me.state = "ready";
      const att = human({...kitFor(th, true), skin:pick3(SKINS)}); att.root.position.set(start[0] + (Math.random()-.5)*4, 0, start[1] - 18); att.state = "run"; faceTo(att, start[0], start[1] + 10);
      const myK = human({...keeperKit(th, false)}); myK.root.position.set(0, 0, 52.1); myK.state = "ready"; myK.face = Math.PI;
      ballAt(att.root.position.x, BALL_R, att.root.position.z + .7);
      const humans = [me, att, myK];
      // we defend the goal behind us (+z end); camera sits behind the defender looking up the pitch
      camSnap(new T.Vector3(start[0], 3.2, start[1] + 8), new T.Vector3(start[0], 1, start[1] - 12));
      ui.title.textContent = spec.title || "Stop him"; hudScore(spec.score||"");
      tip("<b>Tap</b> when the ring turns <b>gold</b> to win the ball. Too early and he's past you, too late is a foul.");
      let phase = "come", result = null; const G = {humans, excite:.25}, spd = 6 + diff*2.5;
      G.onKeyDown = key => { if (key===" ") G.onUp({len:0, dx:0, dy:0, tap:true}); if (key==="ArrowLeft"||key==="ArrowRight") G.onUp({len:60, dx:key==="ArrowLeft"?-60:60, dy:0}); };
      const resolveT = (ok, txt, kind, extra={}) => { if (result) return; result = true; banner(txt, kind); ringHide(); setTimeout(()=>resolve({success:ok, quality:ok?1:.1, ...extra}), ok ? 1500 : 2200); };
      G.onUp = sw => {
        if (phase!=="come") return;
        const d = att.root.position.distanceTo(me.root.position), k = clamp01((d - 1.3)/5), good = Math.abs(k - .3) < .14 + skill*.12;
        if (sw.len > 40 && Math.abs(sw.dx) > Math.abs(sw.dy)) { me.state = "slide"; me.t = 0; } else { me.state = "kick"; me.t = 0; me.kickDur = .35; }
        phase = "done";
        if (good && Math.random() < .8 + skill*.18 - diff*.12){ G.excite = .5; sfx("kick"); sfx("ooh", .6); BF.mode = "free"; BF.v.set((Math.random()-.5)*4, 1.5, 7); att.state = "dejected"; resolveT(true, pick3(["Won it!","Clean tackle!","Read it perfectly!"]), "good", {tackle:true}); say(line("tackle")); }
        else if (k < .3){ // late: foul
          sfx("whistle"); const inBox = me.root.position.z > 36; resolveT(false, inBox ? "Penalty! Foul in the box" : "Foul! Yellow card", "bad", {foul:true, pen:inBox}); att.state = "dejected"; }
        else { // early: he skips past, shoots at our keeper
          att.state = "sprint"; banner("He's past you!", "bad"); setTimeout(()=>{ const tgt = new T.Vector3((Math.random()<.5?-1:1)*(1.5+Math.random()*1.8), .3+Math.random()*1.5, 52.5), fl = att.root.position.distanceTo(tgt)/24; att.state = "kick"; att.t = 0;
            const saved = Math.random() < .45; launch(W.ball.position.clone(), tgt, fl, .3, 0, {spinX:-120, onStep:k=>{ if (saved && k>.96 && BF.mode==="path"){ BF.mode = "free"; BF.v.set(3, 2, -6); } }});
            diveKeeper(myK, saved ? tgt.x : tgt.x*.4, tgt.y, .2, fl);
            setTimeout(()=>{ resolveT(false, saved ? "Keeper bails you out" : "They score", saved ? "warn" : "bad", {conceded:!saved}); if (!saved) sfx("groan"); }, (fl+.4)*1000); }, 600); }
      };
      G.update = dt => {
        if (phase==="come" || (phase==="done" && att.state==="sprint")){
          const dir = new T.Vector3(me.root.position.x - att.root.position.x + (phase==="done"?3:0), 0, 52 - att.root.position.z).normalize();
          att.root.position.addScaledVector(dir, spd*dt); faceTo(att, att.root.position.x + dir.x, att.root.position.z + dir.z); att.state = phase==="done" ? "sprint" : "run";
          if (BF.mode==="rest") W.ball.position.set(att.root.position.x + dir.x*.7, BALL_R, att.root.position.z + dir.z*.7);
          if (phase==="come"){ const d = att.root.position.distanceTo(me.root.position), k = clamp01((d - 1.3)/5); const sp = toScreen(att.root.position.clone().add(new T.Vector3(0,1.1,0))); ringShow(sp.x, sp.y, k, Math.abs(k-.3) < .14 + skill*.12);
            me.root.position.x += (att.root.position.x - me.root.position.x)*dt*1.6;
            if (d < 1.1){ phase = "done"; att.state = "sprint"; banner("Too late, he's through", "bad"); resolveT(false, "Beaten", "bad", {conceded:Math.random()<.5}); } }
          camTo(new T.Vector3(me.root.position.x*.7, 3.2, me.root.position.z + 8), new T.Vector3(att.root.position.x*.6, 1, att.root.position.z - 4), 3);
        }
      };
      game = G;
    });
  }

  /* ----- GOALKEEPING: read the shot and dive ----- */
  function saveGame(spec){
    return new Promise(resolve=>{
      setupScene(spec);
      const th = spec.theme||{}, skill = (spec.skill ?? 60)/100, diff = spec.diff ?? .5, pen = !!spec.penalty;
      const me = human({...keeperKit(th, false), skin:spec.skin, hair:spec.hair, number:spec.number, name:spec.surname}); me.root.position.set(0, 0, 52.1); me.face = Math.PI; me.state = "ready";
      const sx = pen ? 0 : (spec.ball ? spec.ball[0] : (Math.random()-.5)*16), sz = pen ? 41.5 : (spec.ball ? spec.ball[1] : 36 - Math.random()*8);
      const st = human({...kitFor(th, true), skin:pick3(SKINS)}); st.root.position.set(sx + (pen?-.5:0), 0, sz - (pen ? 2.6 : 1.2)); faceTo(st, 0, 52.5);
      ballAt(sx, BALL_R, sz);
      const humans = [me, st];
      camSnap(new T.Vector3(0, 2.05, 54.2), new T.Vector3(sx*.8, 1, sz));
      ui.title.textContent = spec.title || (pen ? "Penalty save" : "Make the save"); hudScore(spec.score||"");
      tip(pen ? "Swipe the way you'll dive, <b>before or as</b> he strikes it. Watch his hips." : "Swipe towards the ball's path to dive. React fast.");
      let phase = "runup", t = 0, dive = null, result = null, tgt = null, flight = 0;
      const G = {humans, excite:.25};
      // the shot: corner choice biased by the striker's body shape (a learnable tell)
      const side = Math.random()<.5 ? -1 : 1, high = Math.random() < .4;
      tgt = new T.Vector3(side*(GW - .4 - Math.random()*1.3), high ? 1.6 + Math.random()*.6 : .25 + Math.random()*.5, 52.5);
      if (Math.random() < .14) tgt.x = (Math.random()-.5)*1;
      const speed = 22 + diff*9; flight = new T.Vector3(sx, BALL_R, sz).distanceTo(tgt)/speed;
      G.onKeyDown = key => { const m = {ArrowLeft:[-70,-10], ArrowRight:[70,-10], ArrowUp:[0,-70], q:[-60,-60], e:[60,-60], Q:[-60,-60], E:[60,-60]}[key]; if (m) G.onUp({dx:m[0], dy:m[1], len:70}); };
      G.onUp = sw => {
        if (dive || phase==="done") return; if (sw.len < 25) return;
        const dx = Math.sign(sw.dx), up = clamp01(-sw.dy / Math.max(1, sw.len));
        dive = {dir:dx || 1, h: up > .55 ? 1.9 : up > .25 ? 1.2 : .45, at: phase, t};
        me.state = "dive"; me.t = 0; me.dive = {x0:0, z0:52.1, x1:dx*Math.min(GW - .4, 1.9 + skill*.8), z1:52.2, h:dive.h, dir:-dx, dur:.5 - skill*.12};
      };
      G.update = dt => {
        t += dt;
        if (phase==="runup"){ st.state = "run"; const tz = sz - .6; st.root.position.z += (tz - st.root.position.z > 0 ? 1 : 0)*dt*4.5; st.chest.rotation.y = side*.25*(pen?1:0); // the tell
          if (st.root.position.z >= tz - .05 || t > (pen ? 1.8 : 1.2)){ phase = "strike"; st.state = "kick"; st.t = 0; st.kickDur = .35; sfx("kick", .8); launch(W.ball.position.clone(), tgt, flight, .2, (Math.random()-.5)*1.2, {spinX:-speed*6}); t = 0; } }
        else if (phase==="strike"){
          if (t >= flight - .02 && !result){
            let saved = false;
            if (dive){ const reachX = me.dive.x1, dist = Math.hypot(tgt.x - reachX*Math.min(1, (t - (dive.at==="strike"?dive.t:0) + .2)/(me.dive.dur)), (tgt.y - dive.h)*.8);
              const timely = dive.at==="runup" ? true : dive.t < flight*.85; saved = Math.sign(tgt.x) === Math.sign(me.dive.x1) && timely && Math.abs(tgt.x - me.dive.x1) < 1.15 + skill*.4 && Math.abs(tgt.y - dive.h) < 1.1;
              if (Math.abs(tgt.x) < .6 && dive) saved = false; }
            else saved = Math.abs(tgt.x) < .7 && tgt.y < 1.8;
            result = true; phase = "done";
            if (saved){ BF.mode = "free"; BF.v.set(-Math.sign(tgt.x)*-2 + (Math.random()-.5)*3, 2.5, -7); sfx("kick", .8); G.excite = .6; banner(pick3(["SAVED!","WHAT A STOP!","Fingertips!"]), "goal", 1800); sfx("roar", .7); confetti(0, 2.5, 50, [th.c1||"#F5C542", "#fff"]); }
            else { G.excite = .2; sfx("groan"); banner("Goal…", "bad"); }
            setTimeout(()=>resolve({success:saved, save:saved, quality:saved?1:.15}), 1800);
          }
        }
        camTo(new T.Vector3(0, 2.05, 54.2), new T.Vector3(W.ball.position.x*.6, 1, Math.min(W.ball.position.z, 46)), 2);
      };
      game = G;
    });
  }

  /* ----- KEEPY-UPPY: training ----- */
  function juggleGame(spec){
    return new Promise(resolve=>{
      setupScene(spec);
      const me = makeMe(spec, 0, 0); me.state = "juggle"; me.face = Math.PI; ballAt(0, 1.4, .45); BF.mode = "free"; BF.v = new T.Vector3(0, 1, 0);
      camSnap(new T.Vector3(0, 1.6, -4.2), new T.Vector3(0, .9, 0));
      ui.title.textContent = spec.title || "Keepy-uppy"; let count = 0, over = false; hudScore("0 touches");
      tip("<b>Tap</b> the ball as it drops to knee height. Tap its <b>left or right</b> side to steer it back.");
      const G = {humans:[me], excite:.12};
      G.onKeyDown = key => { if (key===" "||key==="ArrowLeft"||key==="ArrowRight"){ const bs = toScreen(W.ball.position); G.onUp({b:{x:bs.x + (key==="ArrowLeft"?30:key==="ArrowRight"?-30:0), y:bs.y}}); } };
      G.onUp = sw => {
        if (over) return; const b = W.ball.position, bs = toScreen(b);
        if (b.y > .25 && b.y < .95 && BF.v.y < 0){ count++; hudScore(count + " touches"); me.lift = 1; sfx("kick", .35);
          const off = clamp((sw.b.x - bs.x)/60, -1, 1); BF.v.set(BF.v.x - off*.6 + (Math.random()-.5)*(.35 + count*.01), 4.2 + Math.random()*.6, (Math.random()-.5)*.25);
          if (count % 10 === 0){ banner(count + "!", "good", 700); G.excite = .3; } }
        else if (b.y >= .95) { banner("Wait for it", "warn", 500); }
      };
      G.update = dt => {
        const b = W.ball.position; if (over) return;
        if (BF.mode !== "free") { BF.mode = "free"; }
        if (b.y <= BALL_R + .01 || Math.abs(b.x - me.root.position.x) > 1.1){ over = true; banner(count >= 25 ? "Brilliant control!" : "Dropped it", count >= 25 ? "goal" : "bad"); sfx(count>=25?"roar":"groan", .5); setTimeout(()=>resolve({success:count>=10, points:count, quality:Math.min(1, count/40)}), 1500); }
        me.root.position.x += (b.x - me.root.position.x)*dt*1.8;
      };
      game = G;
    });
  }

  /* ----- TARGET PRACTICE / CROSSBAR CHALLENGE: training & arena ----- */
  async function targetsGame(spec){
    const balls = spec.balls || 6; let pts = 0, goals = 0;
    for (let i=0;i<balls;i++){
      const tg = spec.crossbar ? null : [[-GW+.5, GH-.45],[GW-.5, GH-.45],[-GW+.5,.4],[GW-.5,.4]][Math.floor(Math.random()*4)];
      const r = await shotGame({...spec, quickGoal:true, ball:spec.crossbar ? [0, GZ+18] : [(Math.random()-.5)*14, GZ + 18 + Math.random()*6], noKeeper:true, diff:0,
        title:(spec.crossbar ? "Crossbar challenge" : "Target practice") + ` · ball ${i+1} of ${balls}`, score:`${pts} pts`, tip: spec.crossbar ? "Hit the crossbar. Swipe and aim just at the bar." : "Hit the glowing target. Inner ring scores 3, outer 1.",
        setupTargets: tg });
      if (spec.crossbar){ if (r.post) { pts += 3; banner("CROSSBAR! +3", "goal", 1200); } }
      else if (r.hitTarget){ pts += r.hitTarget; }
      if (r.aborted) return r;
      if (r.goal) goals++;
    }
    return {success: pts >= balls, points: pts, goals, quality: Math.min(1, pts/(balls*2))};
  }

  /* ----- HIGHLIGHTS: auto-played goals for manager & director modes ----- */
  async function highlights(reel){
    // reel = {home:{n,c1,c2}, away:{n,c1,c2}, goals:[{min, home:bool, scorer, kind}], score:"2-1"}
    const th = {c1:reel.home.c1, c2:reel.home.c2, awayC1:reel.away.c1, awayC2:reel.away.c2};
    let h = 0, a = 0;
    for (const g of reel.goals){
      if (g.home) h++; else a++;
      setupScene({});
      const atk = g.home ? th : {c1:th.awayC1, c2:th.awayC2, awayC1:th.c1, awayC2:th.c2};
      const sx = (Math.random()-.5)*22, sz = GZ + 9 + Math.random()*16, kind = g.kind || pick3(["shot","shot","header","curler","pen"]);
      const s = human({...kitFor(atk)}); s.root.position.set(kind==="pen"?-.4:sx, 0, kind==="pen"? GZ+12.6 : sz+1.2); faceTo(s, 0, GZ);
      const p = human({...kitFor(atk)}); p.root.position.set(sx + (sx<0?14:-14), 0, sz + 8);
      const K = makeKeeper({theme:atk}); const d1 = human({...kitFor(atk, true)}); d1.root.position.set(sx*.6, 0, sz - 3); faceTo(d1, sx, sz);
      const humans = [s, p, K, d1];
      const G = {humans, excite:.3}; game = G;
      ui.title.textContent = `${g.min}' ${g.scorer || ""}`; hudScore(`${reel.home.n} ${h}-${a} ${reel.away.n}`); tip("");
      // pass in, then strike
      const shotFrom = new T.Vector3(kind==="pen"?0:sx, kind==="header"?1.9:BALL_R, kind==="pen"?GZ+11:sz);
      ballAt(p.root.position.x, BALL_R, p.root.position.z);
      camSnap(new T.Vector3(-42, 16, sz + 10), new T.Vector3(sx*.5, 0, sz - 6)); camTo(new T.Vector3(-30, 11, sz + 3), new T.Vector3(sx*.4, 0, sz - 8), 1.2);
      p.state = "kick"; p.t = 0; p.kickDur = .4;
      await wait(.35);
      if (kind!=="pen"){ launch(W.ball.position.clone(), shotFrom, .9, kind==="header" ? 3 : .4, 0, {spinX:80}); sfx("kick", .4); s.state = "run"; }
      else ballAt(0, BALL_R, GZ + 11);
      await wait(kind==="pen" ? .6 : .9);
      const tgt = new T.Vector3((Math.random()<.5?-1:1)*(GW - .4 - Math.random()*1.3), .3 + Math.random()*1.8, GZ);
      s.state = kind==="header" ? "header" : "kick"; s.t = 0; s.kickDur = .3; sfx("kick", .9);
      const fl = shotFrom.distanceTo(tgt)/(kind==="header"?15:25);
      diveKeeper(K, tgt.x*.7, tgt.y*.8, .25, fl);
      launch(W.ball.position.clone(), tgt, fl, .25, kind==="curler" ? (sx>0?-2.2:2.2) : 0, {spinX:160});
      camTo(new T.Vector3(tgt.x*.3 + 6, 2.2, GZ + 7), new T.Vector3(tgt.x*.5, 1.1, GZ), 2.2);
      await wait(fl + .35);
      if (g.home){ celebrateGoal(s, th); } else { banner("Goal for " + reel.away.n, "bad", 1600); sfx("groan"); G.excite = .2; }
      await wait(2.4);
      if (!running) return {aborted:true};
    }
    return {done:true};
  }
  function wait(s){ return new Promise(r=>setTimeout(r, s*1000)); }
  function gaussR(){ let u=0,v=0; while(!u)u=Math.random(); while(!v)v=Math.random(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); }
  function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }


  /* ---------- motion-captured footballers (Quaternius CC0 mannequin + mocap clips) ---------- */
  let GLB = null, glbTried = false;
  const REG = {SKIN:0, SHIRT:1, SHORTS:2, SOCKS:3, BOOTS:4, HAND:5, JOINT:6, FOREARM:7};
  async function loadGLB(){
    if (glbTried) return; glbTried = true;
    if (!ADD || !ADD.GLTFLoader || !ADD.SU) return;
    try{
      const gltf = await new ADD.GLTFLoader().loadAsync(window.G3_GLB_URL || ((window.G3_ASSETS || "assets/") + "footballer.glb"));
      const sc = gltf.scene; sc.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(sc), h = box.max.y - box.min.y, scale = 1.84/h;
      const bones = {}; sc.traverse(o=>{ if (o.isBone) bones[o.name] = o; });
      const fl = new T.Vector3(), bl = new T.Vector3(); bones.foot_l.getWorldPosition(fl); bones.ball_l.getWorldPosition(bl);
      const fwd = bl.sub(fl).setY(0).normalize(), rotY = Math.atan2(fwd.x, fwd.z);
      const meshes = []; sc.traverse(o=>{ if (o.isSkinnedMesh) meshes.push(o); });
      // which part of the kit each vertex belongs to, from its strongest bone
      const regionOf = name => /^(Head|neck)/.test(name) ? REG.SKIN : /hand|thumb|index|middle|ring|pinky/.test(name) ? REG.HAND : /lowerarm/.test(name) ? REG.FOREARM : /spine|clavicle|upperarm/.test(name) ? REG.SHIRT : /pelvis|root/.test(name) ? REG.SHORTS : /thigh/.test(name) ? REG.SHORTS : /calf/.test(name) ? REG.SOCKS : /foot|ball/.test(name) ? REG.BOOTS : REG.SKIN;
      const head = {min:new T.Vector3(1e9,1e9,1e9), max:new T.Vector3(-1e9,-1e9,-1e9)};
      const info = meshes.map(m=>{
        const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position, n = pos.count, reg = new Uint8Array(n), joint = /Joint/i.test(m.material.name || m.name);
        const v = new T.Vector3(), kneeY = (()=>{ const p = new T.Vector3(); bones.calf_l.getWorldPosition(p); return p.y; })(), hipY = (()=>{ const p = new T.Vector3(); bones.thigh_l.getWorldPosition(p); return p.y; })();
        for (let i=0;i<n;i++){
          let best = 0, bw = -1; const ws = [sw.getX(i),sw.getY(i),sw.getZ(i),sw.getW(i)], is = [si.getX(i),si.getY(i),si.getZ(i),si.getW(i)]; for (let k=0;k<4;k++){ if (ws[k] > bw){ bw = ws[k]; best = is[k]; } }
          const bn = m.skeleton.bones[best] ? m.skeleton.bones[best].name : ""; let r = regionOf(bn);
          (m.getVertexPosition ? m.getVertexPosition(i, v) : v.fromBufferAttribute(pos, i)).applyMatrix4(m.matrixWorld);
          if (/thigh/.test(bn) && v.y < hipY - (hipY - kneeY)*.42) r = REG.SKIN;      // shorts stop mid-thigh
          if (/calf/.test(bn) && v.y > kneeY - .02*h) r = REG.SOCKS;
          if (r===REG.SKIN && /^(Head)/.test(bn)){ head.min.min(v); head.max.max(v); }
          reg[i] = joint && r===REG.SHIRT ? REG.SHIRT : joint && r===REG.SKIN ? REG.JOINT : r;
        }
        return {reg, joint};
      });
      GLB = {gltf, scale, rotY, meshes:meshes.map(m=>m.name), info, clips:Object.fromEntries(gltf.animations.map(a=>[a.name, a])), cache:new Map(), head:{c:head.min.clone().add(head.max).multiplyScalar(.5), r:(head.max.y - head.min.y)/2}, bindHeight:h};
    }catch(e){ console.warn("footballer.glb", e); GLB = null; }
  }
  function kitMaterials(o){
    const key = [o.shirt,o.shorts,o.socks,o.skin,o.boot,o.gk?1:0,o.glove,o.sleeves].join("|"); if (GLB.cache.has(key)) return GLB.cache.get(key);
    const col = c => new T.Color(c), C = [col(o.skin || "#D9A37A"), col(o.shirt), col(o.shorts || "#fff"), col(o.socks || o.shirt), col(o.boot || "#121212"), col(o.gk ? (o.glove || "#e9f542") : (o.skin || "#D9A37A")), col(o.skin || "#D9A37A"), col((o.sleeves==="long" || o.gk) ? o.shirt : (o.skin || "#D9A37A"))];
    if (o.sleeves==="long" || o.gk) C[REG.JOINT] = C[REG.SHIRT];
    const out = GLB.info.map((inf, idx)=>{
      const n = inf.reg.length, arr = new Float32Array(n*3);
      for (let i=0;i<n;i++){ let r = inf.reg[i]; if ((o.sleeves==="long" || o.gk) && r===REG.SKIN && false) r = REG.SHIRT; const c = C[r]; arr[i*3] = c.r; arr[i*3+1] = c.g; arr[i*3+2] = c.b; }
      return {arr, mat:new T.MeshStandardMaterial({vertexColors:true, roughness:.62, metalness:0})};
    });
    GLB.cache.set(key, out); return out;
  }
  const SKEL_KEYS = ["pelvis","spine_02","spine_03","Head","thigh_l","thigh_r","calf_l","calf_r","upperarm_l","upperarm_r","lowerarm_l","lowerarm_r","foot_l","foot_r"];
  function glbHuman(o){
    const model = ADD.SU.clone(GLB.gltf.scene), kit = kitMaterials(o);
    let mi = 0; model.traverse(x=>{ if (x.isSkinnedMesh){ const k = kit[mi++]; x.geometry = x.geometry.clone(); x.geometry.setAttribute("color", new T.BufferAttribute(k.arr, 3)); x.material = k.mat; x.castShadow = true; x.frustumCulled = false; } });
    const inner = new T.Group(); inner.add(model); model.scale.setScalar(GLB.scale); model.rotation.y = -GLB.rotY;
    const root = new T.Group(); root.add(inner); W.people.add(root);
    const bones = {}; model.traverse(x=>{ if (x.isBone && SKEL_KEYS.includes(x.name)) bones[x.name] = x; });
    // hair and the shirt number ride on their bones
    model.updateMatrixWorld(true);
    const attach = (bone, obj, worldPos, worldQuat) => { bone.add(obj); const inv = new T.Matrix4().copy(bone.matrixWorld).invert(); const m = new T.Matrix4().compose(worldPos, worldQuat || new T.Quaternion(), new T.Vector3(1,1,1)); m.premultiply(inv); m.decompose(obj.position, obj.quaternion, obj.scale); };
    if (!o.bald){ const hc = GLB.head.c.clone().multiplyScalar(GLB.scale), r = GLB.head.r*GLB.scale; const hcR = hc.applyAxisAngle(new T.Vector3(0,1,0), -GLB.rotY);
      const hair = new T.Mesh(new T.SphereGeometry(r*1.05, 18, 10, 0, Math.PI*2, 0, Math.PI*.5), mat(o.hair || "#17130f", .85)); hair.castShadow = true;
      attach(bones.Head, hair, hcR.add(new T.Vector3(0, r*.12, -r*.06)), new T.Quaternion().setFromEuler(new T.Euler(-.3, 0, 0))); }
    if (o.number != null && bones.spine_03){ const p = new T.Vector3(); bones.spine_03.getWorldPosition(p);
      const back = new T.Mesh(new T.PlaneGeometry(.34,.34), new T.MeshBasicMaterial({map:numberTexture(o.number, o.name, o.shirt, o.ink || (isLightHex(o.shirt)?"#111":"#fff")), transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2}));
      attach(bones.spine_03, back, p.add(new T.Vector3(0, -.06, -.17)), new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0), Math.PI)); }
    const mixer = new T.AnimationMixer(model), actions = {};
    const H = {root, inner, model, bones, mixer, actions, glb:true, hips:{position:{y:0}}, chest:{rotation:{set(){},x:0,y:0,z:0}}, head:{rotation:{x:0}}, limbs:{L:{},R:{}}, phase:0, state:"idle", t:0, gk:!!o.gk, vel:new T.Vector3(), face:0, dive:null, cur:null};
    return H;
  }
  const CLIP = {idle:"Idle_Loop", jog:"Jog_Fwd_Loop", run:"Jog_Fwd_Loop", sprint:"Sprint_Loop", ready:"Idle_Loop", wall:"Idle_FoldArms_Loop", jump:"Jump_Start", header:"Jump_Start", kick:"Idle_Loop", volley:"Idle_Loop", dive:"Idle_Loop", dejected:"Idle_No_Loop", slide:"Slide_Start", juggle:"Idle_Loop", tackled:"Hit_Knockback"};
  const ONCE = {jump:1, header:1, slide:1, tackled:1};
  function glbPlay(H, name, once, ts=1){
    if (H.cur===name && H.curTs===ts) return; const clip = GLB.clips[name]; if (!clip) return;
    let a = H.actions[name]; if (!a){ a = H.actions[name] = H.mixer.clipAction(clip); }
    a.reset(); a.setLoop(once ? T.LoopOnce : T.LoopRepeat); a.clampWhenFinished = !!once; a.timeScale = ts;
    if (H.cur && H.actions[H.cur]) a.crossFadeFrom(H.actions[H.cur], .18, false); a.play(); H.cur = name; H.curTs = ts;
  }
  const _q = () => new T.Quaternion(), _v = () => new T.Vector3();
  function boneTurn(H, bone, axisLocalToRoot, angle){
    if (!bone || !angle) return; const rq = _q(); H.root.getWorldQuaternion(rq); const axis = axisLocalToRoot.clone().applyQuaternion(rq).normalize();
    const pq = _q(); bone.parent.getWorldQuaternion(pq); const dq = _q().setFromAxisAngle(axis, angle); const ld = pq.clone().invert().multiply(dq).multiply(pq); bone.quaternion.premultiply(ld);
  }
  let AX = null, AZ = null;
  function glbAnimate(H, dt){
    if (!AX){ AX = new T.Vector3(1,0,0); AZ = new T.Vector3(0,0,1); }
    H.t += dt; let s = H.state;
    if (s==="celebrate"){ const c = H.celeb || "arms"; s = c==="slide" ? "celeb-slide" : c==="fist" ? "celeb-fist" : "celeb-dance"; }
    const clip = s==="celeb-slide" ? (H.t < .8 ? "Slide_Start" : "Slide_Loop") : s==="celeb-fist" ? "Yes" : s==="celeb-dance" ? "Dance_Loop" : s==="jump" && H.t > 1.2 ? "Idle_FoldArms_Loop" : CLIP[s] || "Idle_Loop";
    glbPlay(H, clip, !!ONCE[s] || clip==="Slide_Start", s==="run" ? 1.35 : 1);
    H.mixer.update(dt);
    H.inner.position.y = 0; H.root.rotation.z = 0; H.root.rotation.x = 0;
    if (s==="celeb-slide"){ const k = Math.min(1, H.t/1.1); H.root.position.z += dt*Math.max(0, 6*(1-k))*(H.slideDir||1); }
    H.model.updateMatrixWorld(true);
    const B = H.bones;
    if (s==="kick" || s==="volley"){
      const k = clamp01(H.t/(H.kickDur||.55)), leg = H.foot==="L" ? "l" : "r";
      const swing = k < .55 ? -(k/.55)*1.1 : -1.1 + (k-.55)/.45*2.6, knee = k < .55 ? 1.4*k/.55 : Math.max(0, 1.4 - (k-.55)*5);
      boneTurn(H, B["thigh_"+leg], AX, -swing*(s==="volley"?.9:1)); boneTurn(H, B["calf_"+leg], AX, knee);
      boneTurn(H, B.upperarm_l, AZ, .5); boneTurn(H, B.upperarm_r, AZ, -.5);
      if (s==="volley") H.root.rotation.z = (H.foot==="L"?1:-1)*.45*Math.sin(Math.min(1,k)*Math.PI);
      if (H.t > (H.kickDur||.55) + .6) H.state = "idle";
    } else if (s==="ready"){
      boneTurn(H, B.thigh_l, AX, -.55); boneTurn(H, B.thigh_r, AX, -.55); boneTurn(H, B.calf_l, AX, 1); boneTurn(H, B.calf_r, AX, 1); boneTurn(H, B.spine_02, AX, .3);
      boneTurn(H, B.upperarm_l, AZ, .7); boneTurn(H, B.upperarm_r, AZ, -.7); H.inner.position.y = -.14;
    } else if (s==="dive"){
      const d = H.dive, k = clamp01(H.t/d.dur), e = 1 - Math.pow(1-k, 2.2), arc = Math.sin(Math.min(1,k*1.15)*Math.PI);
      H.root.position.x = d.x0 + (d.x1 - d.x0)*e; H.root.position.z = d.z0 + (d.z1 - d.z0)*e;
      H.inner.position.y = d.h*arc*.55 - .1; H.root.rotation.z = -d.dir*Math.min(1.45, 1.45*e)*(d.h>1.3 ? .9 : 1.05);
      boneTurn(H, B.upperarm_l, AZ, 2.6); boneTurn(H, B.upperarm_r, AZ, -2.6); boneTurn(H, B.thigh_l, AX, -.4*d.dir); boneTurn(H, B.calf_r, AX, .6);
    } else if (s==="juggle"){ boneTurn(H, B.thigh_r, AX, H.lift ? -.95*H.lift : 0); boneTurn(H, B.calf_r, AX, H.lift ? .7*H.lift : 0); if (H.lift) H.lift = Math.max(0, H.lift - dt*6); }
    else if (s==="header"){ const k = clamp01(H.t/.6); boneTurn(H, B.spine_02, AX, k<.5 ? -.5*k*2 : -.5 + (k-.5)*2.2); if (k>=1 && H.t > 1.4) H.state = "idle"; }
    else if (s==="slide"){ H.inner.position.y = 0; }
    H.root.rotation.y = H.face;
  }
  /* ---------- commentary ---------- */
  const LINES = {
    goal:["And it's in! What a finish!","Oh, that is sensational!","He's buried it!","Top corner! The keeper had no chance!","Cool as you like.","The net bulges and this place erupts!"],
    save:["Brilliant save!","Denied by the keeper!","Great hands. Kept out.","He's got down well to that."],
    post:["Off the woodwork!","Oh, it's rattled the post!","Agonisingly close. Off the frame."],
    wide:["Just wide.","That's drifted past the post.","Over the bar. He'll want that one back.","Not enough on it."],
    blocked:["Blocked!","Charged down!","Straight into the wall."],
    assist:["What a ball! And he's finished it!","The pass was perfect, the finish matched it."],
    tackle:["Superb tackle!","Timed to perfection.","Won it cleanly."],
    beaten:["He's skinned him!","Lovely feet!","Gone past him like he wasn't there."]
  };
  function line(kind, spec){ const l = LINES[kind] || [""]; let t = pick3(l); if (spec && spec.surname && kind==="goal" && Math.random()<.5) t = `${spec.surname}! ` + t; return t; }
  let commT = 0;
  function say(text){ if (!text || !ui) return; ui.comm.textContent = text; ui.comm.classList.add("on"); clearTimeout(commT); commT = setTimeout(()=>ui.comm.classList.remove("on"), 3200);
    if (voice && TTS) try{ TTS.speak(text, {voice:"rounded", rate:1.15}).catch(()=>{}); }catch(e){} }
  function setTTS(t){ TTS = t; if (ui && ui.vbtn){ ui.vbtn.hidden = !t; ui.vbtn.dataset.on = voice ? "1" : "0"; } }
  /* ---------- public API ---------- */
  const KINDS = {shot:shotGame, pass:passGame, dribble:dribbleGame, tackle:tackleGame, save:saveGame, juggle:juggleGame, targets:targetsGame};
  // intro card → mini-game → result. Returns the mini-game result, or {aborted:true}.
  async function play(spec){
    await open(spec.theme || {});
    return new Promise(async res=>{
      finishFn = res;
      if (spec.intro !== false){ ui.title.textContent = spec.title || ""; hudScore(spec.score || "");
        const i = await card(`<div class="g3-kick">${esc3(spec.kicker || "")}</div><h3>${esc3(spec.title || "Your moment")}</h3><p>${spec.intro || esc3(spec.tipText || "")}</p>`, ["Play it", ...(spec.skippable ? ["Sim it"] : [])]);
        if (i===1){ finishFn = null; res({simmed:true}); return; } }
      ensureAudio(); if (audio && audio.ctx.state==="suspended") audio.ctx.resume();
      const fn = KINDS[spec.kind] || shotGame; const r = await fn(spec);
      if (finishFn===res){ finishFn = null; res(r); }
    });
  }
  async function playReel(reel){ await open({c1:reel.home.c1, c2:reel.home.c2, awayC1:reel.away.c1}); ensureAudio(); if (audio && audio.ctx.state==="suspended") audio.ctx.resume();
    return new Promise(async res=>{ finishFn = res; const r = await highlights(reel); if (finishFn===res){ finishFn = null; res(r); } }); }
  function esc3(s){ return String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  return {play, playReel, open, close, card, banner, say, setTTS, line, isOpen:()=>ui && !ui.el.hidden, preload:()=>loadThree().catch(()=>{}), _debug:()=>({W, BF, game, camera, GLB, T})};
})();
