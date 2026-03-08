(() => {
  // grid can be rectangular: width and height
  let GRID_W = 256;
  let GRID_H = 256;
  const ANGLE_BINS = 256;
  const ANGLE_STEP = (Math.PI * 2) / ANGLE_BINS;
  let wrapEdges = true;

  const canvas = document.getElementById('sim');
  // prefer WebGL2 for GPU workloads
  const gl = canvas.getContext('webgl2', { antialias: false });
  let ctx = null;
  if (!gl) {
    ctx = canvas.getContext('2d');
    console.warn('WebGL2 not available — falling back to CPU renderer');
  }
  const sidebar = document.getElementById('sidebar');
  const container = document.getElementById('container');
  const popSettingsBtn = document.getElementById('popSettingsBtn');
  const ipsVal = document.getElementById('ipsVal');

  const resRange = document.getElementById('resolutionRange');
  const resNumber = document.getElementById('resolutionNumber');
  const resVal = document.getElementById('resVal');
  const wrapEl = document.getElementById('wrap');
  const agentsLog = document.getElementById('agentsLog');
  const agentsNumber = document.getElementById('agentsNumber');
  const presetEl = document.getElementById('preset');
  const applyPresetBtn = document.getElementById('applyPreset');
  const itersPerFrameEl = document.getElementById('itersPerFrame');
  const iterVal = document.getElementById('iterVal');
  const readbackRateEl = document.getElementById('readbackRate');
  const readbackVal = document.getElementById('readbackVal');
  const canvasSizeVal = document.getElementById('canvasSizeVal');

  // controls
  const speedEl = document.getElementById('speed');
  const speedVal = document.getElementById('speedVal');
  const agentsVal = document.getElementById('agentsVal');
  const depositEl = document.getElementById('deposit');
  const depositVal = document.getElementById('depositVal');
  const evapEl = document.getElementById('evap');
  const evapVal = document.getElementById('evapVal');
  const blurEl = document.getElementById('blur');
  const blurVal = document.getElementById('blurVal');
  const spreadEl = document.getElementById('spread');
  const spreadVal = document.getElementById('spreadVal');
  const senseEl = document.getElementById('sense');
  const senseVal = document.getElementById('senseVal');
  const pherColorEl = document.getElementById('pherColor');
  const bgColorEl = document.getElementById('bgColor');

  document.getElementById('fullscreen').addEventListener('click', () => {
    container.requestFullscreen?.();
  });
  const toggleSidebar = document.getElementById('toggleSidebar');
  toggleSidebar.addEventListener('click', () => {
    document.body.classList.toggle('hiddenSidebar');
    toggleSidebar.textContent = document.body.classList.contains('hiddenSidebar') ? 'Show Controls' : 'Hide Controls';
  });
  document.getElementById('reset').addEventListener('click', reset);

  // grid data (allocated via setGridSize)
  let pher = null;
  let pherTemp = null;

  // WebGL resources
  let glSupported = !!gl;
  let pherTexA = null, pherTexB = null;
  let fboA = null, fboB = null;
  let quadProgram = null, depositProgram = null, renderProgram = null;
  let agentPosBuffer = null;
  let agentVAO = null;
  let glTexInfo = null;
  let glReadBuffer = null;
  // fullscreen quad reuse
  let fullscreenBuf = null;
  let fullscreenQuadVAO = null;
  let fullscreenRenderVAO = null;

  // agents
  let agents = [];
  // virtualization for very large agent counts
  const MAX_REAL_AGENTS = 20000; // cap of actual JS agent objects for performance
  let virtualAgentCount = 0; // requested agent count
  let agentWeight = 1; // how many virtual agents each real agent represents

  function idx(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (wrapEdges) {
      const xm = ((xi % GRID_W) + GRID_W) % GRID_W;
      const ym = ((yi % GRID_H) + GRID_H) % GRID_H;
      return ym * GRID_W + xm;
    } else {
      if (xi < 0 || xi >= GRID_W || yi < 0 || yi >= GRID_H) return -1;
      return yi * GRID_W + xi;
    }
  }

  // color state (normalized 0..1)
  let pherColor = [1.0, 0.8, 0.4];
  let bgColor = [0.0, 0.0, 0.0];

  function hexToRgbNormalized(hex) {
    if (!hex || hex[0] !== '#') return [0,0,0];
    const v = parseInt(hex.slice(1), 16);
    const r = (v >> 16) & 255; const g = (v >> 8) & 255; const b = v & 255;
    return [r/255, g/255, b/255];
  }

  function updateColorsFromInputs() {
    if (pherColorEl) pherColor = hexToRgbNormalized(pherColorEl.value || '#ffc966');
    if (bgColorEl) bgColor = hexToRgbNormalized(bgColorEl.value || '#000000');
    // apply background color to page
    document.body.style.background = `rgb(${Math.floor(bgColor[0]*255)}, ${Math.floor(bgColor[1]*255)}, ${Math.floor(bgColor[2]*255)})`;
  }

  // bind color inputs
  if (pherColorEl || bgColorEl) {
    updateColorsFromInputs();
    pherColorEl?.addEventListener('input', ()=>{ updateColorsFromInputs(); });
    bgColorEl?.addEventListener('input', ()=>{ updateColorsFromInputs(); });
  }

  // Settings popup management
  let settingsWin = null;
  let settingsMonitor = null;

  function collectSettingsState() {
    const state = {};
    const els = sidebar.querySelectorAll('input[id], select[id], textarea[id]');
    els.forEach(el => {
      if (el.type === 'checkbox') state[el.id] = el.checked;
      else state[el.id] = el.value;
    });
    return state;
  }

  function sendSettingsStateToPopup() {
    if (!settingsWin || settingsWin.closed) return;
    const state = collectSettingsState();
    try { settingsWin.postMessage({ type: 'init-settings', state }, '*'); } catch(e) {}
  }

  function openSettingsPopup() {
    if (settingsWin && !settingsWin.closed) { settingsWin.focus(); return; }
    // build popup HTML using the sidebar markup
    const sidebarHtml = sidebar.outerHTML;
    // ensure CSS path is absolute relative to current page so popup can load it
    const base = window.location.href.substring(0, window.location.href.lastIndexOf('/') + 1);
    const cssHref = base + 'styles.css';
    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Settings</title><link rel="stylesheet" href="${cssHref}"></head><body style="margin:0">${sidebarHtml}
    <script>
    (function(){
      const controls = document.getElementById('sidebar');
      // map input ids to their display span ids (some inputs share a single display)
      const labelMap = {
        speed: 'speedVal', deposit: 'depositVal', evap: 'evapVal', blur: 'blurVal', spread: 'spreadVal', sense: 'senseVal',
        itersPerFrame: 'iterVal', readbackRate: 'readbackVal', agentsLog: 'agentsVal', agentsNumber: 'agentsVal',
        resolutionRange: 'resVal', resolutionNumber: 'resVal'
      };
      function updateLocalLabel(id, v){
        try{
          const lid = labelMap[id] || (id + 'Val');
          const span = document.getElementById(lid);
          if(span) span.textContent = (typeof v === 'boolean') ? (v ? 'On' : 'Off') : v;
        }catch(e){}
      }
      function relay(e){
        const t = e.target; if(!t || !t.id) return;
        const value = (t.type==='checkbox') ? t.checked : t.value;
        // update local label immediately for UI feedback
        updateLocalLabel(t.id, value);
        // forward change to opener
        try{ window.opener.postMessage({ type: 'setting-change', id: t.id, value }, '*'); } catch(e){}
      }
      // attach listeners to inputs in popup so labels update locally and changes are sent to opener
      controls.querySelectorAll('input[id],select[id],textarea[id]').forEach(el=>el.addEventListener('input', relay));
      // forward clicks on control buttons (Reset etc.) to opener
      const resetBtn = controls.querySelector('#reset');
      if (resetBtn) resetBtn.addEventListener('click', ()=>{ try{ window.opener.postMessage({ type:'command', cmd:'reset' }, '*'); } catch(e){} });
      // helper for agents log <-> number mapping (match main window behavior)
      function logToNum(v) { const t = v/1000; return Math.max(1, Math.round(Math.pow(10, 8 * t))); }
      function numToLog(n) { const t = Math.log10(Math.max(1,n)) / 8; return Math.round(Math.min(1000, Math.max(0, t*1000))); }
      // synchronize agents slider and numeric input locally and notify opener
      const popupAgentsLog = controls.querySelector('#agentsLog');
      const popupAgentsNum = controls.querySelector('#agentsNumber');
      if (popupAgentsLog && popupAgentsNum) {
        popupAgentsLog.addEventListener('input', (e)=>{
          const n = logToNum(parseInt(e.target.value,10));
          popupAgentsNum.value = n;
          updateLocalLabel('agentsLog', e.target.value);
          updateLocalLabel('agentsNumber', n);
          try{ window.opener.postMessage({ type: 'setting-change', id: 'agentsNumber', value: n }, '*'); } catch(e){}
        });
        popupAgentsNum.addEventListener('change', (e)=>{
          const v = Math.max(1, Math.min(100000000, parseInt(e.target.value,10) || 1));
          popupAgentsNum.value = v;
          const logv = numToLog(v);
          popupAgentsLog.value = logv;
          updateLocalLabel('agentsNumber', v);
          updateLocalLabel('agentsLog', logv);
          try{ window.opener.postMessage({ type: 'setting-change', id: 'agentsLog', value: logv }, '*'); } catch(e){}
        });
      }
      // synchronize resolution range/number in popup
      const popupResRange = controls.querySelector('#resolutionRange');
      const popupResNum = controls.querySelector('#resolutionNumber');
      if (popupResRange && popupResNum) {
        popupResRange.addEventListener('input', (e)=>{
          popupResNum.value = e.target.value;
          updateLocalLabel('resolutionRange', e.target.value);
          updateLocalLabel('resolutionNumber', e.target.value);
          try{ window.opener.postMessage({ type: 'setting-change', id: 'resolutionNumber', value: e.target.value }, '*'); } catch(e){}
        });
        popupResNum.addEventListener('change', (e)=>{
          const v = Math.max(32, Math.min(8192, Math.round(parseInt(e.target.value,10) || 256)));
          popupResNum.value = v;
          popupResRange.value = v;
          updateLocalLabel('resolutionRange', v);
          updateLocalLabel('resolutionNumber', v);
          try{ window.opener.postMessage({ type: 'setting-change', id: 'resolutionRange', value: v }, '*'); } catch(e){}
        });
      }
      // handle messages from opener: initial state or remote changes
      window.addEventListener('message', (ev)=>{
        if(!ev.data) return;
        if(ev.data.type === 'init-settings'){
          const data = ev.data.state;
          Object.keys(data).forEach(id=>{
            const el = controls.querySelector('#'+id);
            if(el){ if(el.type==='checkbox') el.checked = data[id]; else el.value = data[id]; }
            updateLocalLabel(id, data[id]);
          });
        } else if(ev.data.type === 'setting-change'){
          const id = ev.data.id; const value = ev.data.value;
          const el = controls.querySelector('#'+id);
          if(el){ if(el.type==='checkbox') el.checked = !!value; else el.value = value; }
          updateLocalLabel(id, value);
        }
      });
      window.addEventListener('beforeunload', ()=>{ try{ window.opener.postMessage({ type: 'settings-closed' }, '*'); } catch(e){} });
    })()
    <\/script></body></html>`;
    // allow resizing and scrollbars; initial size will be adjusted to fit content
    settingsWin = window.open('', 'PheromoneSettings', 'width=420,height=800,resizable=yes,scrollbars=yes');
    settingsWin.document.open(); settingsWin.document.write(html); settingsWin.document.close();
    // hide sidebar in main window
    sidebar.style.display = 'none';
    // update layout immediately
    try{ resize(); } catch(e){}
    // and again shortly to allow CSS/layout to settle
    setTimeout(()=>{ try{ resize(); } catch(e){} }, 80);
    // update pop button to indicate it will pop back in
    if (popSettingsBtn) popSettingsBtn.textContent = 'Pop In Settings';
    // send initial state after a short delay to allow popup to initialize
    setTimeout(sendSettingsStateToPopup, 200);
    // monitor popup close
    settingsMonitor = setInterval(()=>{ if(!settingsWin || settingsWin.closed){ closeSettingsPopup(); } }, 500);
    // attempt to resize popup to fit its contents (small delay to allow layout)
    setTimeout(()=>{
      try {
        const doc = settingsWin.document.documentElement || settingsWin.document.body;
        const w = Math.max(420, doc.scrollWidth + 24);
        const h = Math.max(300, doc.scrollHeight + 64);
        settingsWin.resizeTo(w, h);
      } catch(e) { /* ignore cross-window issues */ }
    }, 300);
  }

  function closeSettingsPopup() {
    if (settingsMonitor) { clearInterval(settingsMonitor); settingsMonitor = null; }
    if (settingsWin && !settingsWin.closed) { try{ settingsWin.close(); } catch(e){} }
    settingsWin = null;
    sidebar.style.display = '';
    // restore pop button text
    if (popSettingsBtn) popSettingsBtn.textContent = 'Pop Out Settings';
    // restore simulation grid to the UI resolution when returning from popup
    try{
      const n = Math.max(32, Math.min(8192, Math.round(parseInt(resRange.value,10) || 256)));
      setGridSize(n, { preserve: true, method: 'scale' });
      resize();
    } catch(e){}
  }

  if (popSettingsBtn) popSettingsBtn.addEventListener('click', ()=>{ if (settingsWin && !settingsWin.closed) closeSettingsPopup(); else openSettingsPopup(); });

  // Listen to messages from popup
  window.addEventListener('message', (ev)=>{
    if (!ev.data) return;
    if (ev.data.type === 'setting-change') {
      const id = ev.data.id; const value = ev.data.value;
      const el = document.getElementById(id);
      if (el) {
        if (el.type === 'checkbox') el.checked = !!value; else el.value = value;
        // dispatch input event so app bindings respond
        el.dispatchEvent(new Event('input', { bubbles:true }));
        el.dispatchEvent(new Event('change', { bubbles:true }));
      }
    } else if (ev.data.type === 'settings-closed') {
      closeSettingsPopup();
    } else if (ev.data.type === 'command') {
      if (ev.data.cmd === 'reset') {
        try { reset(); } catch(e) {}
      }
    }
  });

  // Forward local UI changes to popup when open
  sidebar.addEventListener('input', (e)=>{ if (!settingsWin || settingsWin.closed) return; const t=e.target; if(!t.id) return; try{ settingsWin.postMessage({ type:'setting-change', id:t.id, value: t.type==='checkbox'? t.checked : t.value }, '*'); } catch(e){} });

  function getVal(x, y) {
    // Bilinear sample from pheromone grid to avoid quantization artifacts at small sensing distances
    if (!pher) return 0;
    const fx = x; const fy = y;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const sx = fx - x0;
    const sy = fy - y0;
    // helper to get value at integer cell with wrap/clamp
    const sample = (ix, iy) => {
      const id = idx(ix, iy);
      return id === -1 ? 0 : pher[id];
    };
    const v00 = sample(x0, y0);
    const v10 = sample(x0 + 1, y0);
    const v01 = sample(x0, y0 + 1);
    const v11 = sample(x0 + 1, y0 + 1);
    const v0 = v00 * (1 - sx) + v10 * sx;
    const v1 = v01 * (1 - sx) + v11 * sx;
    return v0 * (1 - sy) + v1 * sy;
  }

  function setVal(x, y, v) {
    const id = idx(x, y);
    if (id !== -1) pher[id] = v;
  }

  function reset() {
    if (pher) pher.fill(0);
    agents = [];
    const requested = parseInt(agentsNumber.value, 10) || 0;
      spawnAgents(requested, { preserve: false });
    if (glSupported && gl) {
      // clear GPU textures
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
      gl.viewport(0,0,GRID_W,GRID_H);
      gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
      gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  function spawnAgents(n, opts = { preserve: true }) {
    virtualAgentCount = Math.max(0, Math.floor(n));
    // determine number of real agents to create for simulation
    const realTarget = Math.min(virtualAgentCount, MAX_REAL_AGENTS);
    agentWeight = realTarget > 0 ? virtualAgentCount / realTarget : 1;
    const curr = agents.length;
    if (realTarget > curr) {
      for (let i = 0; i < realTarget - curr; i++) {
        agents.push({ x: Math.random() * GRID_W, y: Math.random() * GRID_H, dir: Math.floor(Math.random() * ANGLE_BINS) });
      }
    } else if (realTarget < curr) {
      agents.length = realTarget;
    }
    // apply current preset to initialize positions/headings unless preserving existing agents
    if (!(opts && opts.preserve)) applyPreset(presetEl ? presetEl.value : 'random');
  }

  function angleToBin(angleRad) {
    const v = (angleRad % (Math.PI*2) + Math.PI*2) % (Math.PI*2);
    return Math.floor(v / ANGLE_STEP) % ANGLE_BINS;
  }

  function chooseDirTowards(x, y, tx, ty) {
    // continuous angle
    const ang = Math.atan2(ty - y, tx - x);
    const norm = ((ang % (Math.PI*2) + Math.PI*2) % (Math.PI*2));
    let base = Math.round(norm / ANGLE_STEP) % ANGLE_BINS;
    // evaluate base and neighbors to find best reducing distance
    let best = base;
    let bestDist = Infinity;
    const stepDist = 1.0; // one movement step magnitude for test
    for (let dOff of [0, -1, 1, -2, 2]) {
      const dir = (base + dOff + ANGLE_BINS) % ANGLE_BINS;
      const a = dir * ANGLE_STEP;
      const nx = x + Math.cos(a) * stepDist;
      const ny = y + Math.sin(a) * stepDist;
      const dx = tx - nx;
      const dy = ty - ny;
      const dist = dx*dx + dy*dy;
      if (dist < bestDist) { bestDist = dist; best = dir; }
    }
    return best;
  }

  function applyPreset(name) {
    if (!agents || agents.length === 0) return;
    // clear existing pheromones when applying a new preset
    clearPheromones();
    const cx = GRID_W / 2;
    const cy = GRID_H / 2;
    if (name === 'random') {
      for (let i = 0; i < agents.length; i++) {
        agents[i].x = Math.random() * GRID_W;
        agents[i].y = Math.random() * GRID_H;
        agents[i].dir = Math.floor(Math.random() * ANGLE_BINS);
      }
    } else if (name === 'disc') {
      const minDim = Math.min(GRID_W, GRID_H);
      const R = Math.min(minDim/2 - 2, minDim/4);
      for (let i = 0; i < agents.length; i++) {
        const t = Math.random() * Math.PI * 2;
        const r = R * Math.sqrt(Math.random());
        const x = cx + Math.cos(t) * r;
        const y = cy + Math.sin(t) * r;
        agents[i].x = x; agents[i].y = y;
        // heading toward center (choose best quantized direction)
        agents[i].dir = chooseDirTowards(x, y, cx, cy);
      }
    } else if (name === 'ring') {
      const minDim = Math.min(GRID_W, GRID_H);
      const R = Math.min(minDim/2 - 2, minDim/3);
      for (let i = 0; i < agents.length; i++) {
        const t = (i / agents.length) * Math.PI * 2 + (Math.random()-0.5)*0.02;
        const x = cx + Math.cos(t) * R;
        const y = cy + Math.sin(t) * R;
        agents[i].x = x; agents[i].y = y;
        // clockwise heading (t - pi/2)
        agents[i].dir = angleToBin(t - Math.PI/2);
      }
    } else if (name === 'grid') {
      const cols = Math.ceil(Math.sqrt(agents.length));
      const spacing = Math.max(2, Math.floor(Math.min(GRID_W, GRID_H) / (cols + 1)));
      let idxA = 0;
      for (let r = 1; r <= cols; r++) {
        for (let c = 1; c <= cols; c++) {
          if (idxA >= agents.length) break;
          agents[idxA].x = c * spacing;
          agents[idxA].y = r * spacing;
          agents[idxA].dir = Math.floor(Math.random() * ANGLE_BINS);
          idxA++;
        }
      }
    } else if (name === 'center') {
      for (let i = 0; i < agents.length; i++) {
        agents[i].x = cx + (Math.random()-0.5)*1e-3;
        agents[i].y = cy + (Math.random()-0.5)*1e-3;
        agents[i].dir = Math.floor(Math.random() * ANGLE_BINS);
      }
    }
  }

  function clearPheromones() {
    if (pher) pher.fill(0);
    if (pherTemp) pherTemp.fill(0);
    if (glSupported && gl) {
      try {
        if (fboA) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
          gl.viewport(0,0,GRID_W,GRID_H);
          gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);
        }
        if (fboB) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
          gl.viewport(0,0,GRID_W,GRID_H);
          gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (glReadBuffer) {
          if (glReadBuffer.fill) glReadBuffer.fill(0);
          else for (let i=0;i<glReadBuffer.length;i++) glReadBuffer[i]=0;
        }
      } catch (e) {
        console.warn('Failed to clear GPU pheromones:', e);
      }
    }
  }

  // UI binding
  function bindUI() {
    const binds = [
      [speedEl, speedVal, v => parseFloat(v).toFixed(2)],
      [depositEl, depositVal, v => parseFloat(v).toFixed(2)],
      [evapEl, evapVal, v => parseFloat(v).toFixed(3)],
      [blurEl, blurVal, v => parseFloat(v).toFixed(2)],
      [spreadEl, spreadVal, v => v],
      [senseEl, senseVal, v => v]
    ];
    binds.forEach(([el, label, fmt]) => {
      const update = () => { label.textContent = fmt(el.value); };
      el.addEventListener('input', update);
      update();
    });

    // agents UI: use logarithmic slider + numeric input
    const logEl = document.getElementById('agentsLog');
    const numEl = document.getElementById('agentsNumber');
    function logToNum(v) { // map 0..1000 -> 1..1e8 (approx)
      const t = v/1000; // 0..1
      // exponential between 1 and 1e8
      return Math.max(1, Math.round(Math.pow(10, 8 * t)));
    }
    function numToLog(n) {
      const t = Math.log10(Math.max(1,n)) / 8;
      return Math.round(Math.min(1000, Math.max(0, t*1000)));
    }
    logEl.addEventListener('input', () => {
      const n = logToNum(parseInt(logEl.value,10));
      numEl.value = n;
      agentsVal.textContent = n;
      // preserve existing agents by default
      spawnAgents(n, { preserve: true });
    });
    numEl.addEventListener('change', ()=>{
      const n = Math.max(1, Math.min(100000000, parseInt(numEl.value,10) || 1));
      numEl.value = n;
      logEl.value = numToLog(n);
      agentsVal.textContent = n;
      // preserve existing agents by default
      spawnAgents(n, { preserve: true });
    });
    // init values
    const initN = parseInt(numEl.value,10) || 800;
    logEl.value = numToLog(initN);
    agentsVal.textContent = initN;
    spawnAgents(initN, { preserve: true });
  }

  bindUI();

  // iteration controls
  function bindIterationUI() {
    const updateIter = () => { iterVal.textContent = itersPerFrameEl.value; };
    const updateRead = () => { readbackVal.textContent = readbackRateEl.value; };
    itersPerFrameEl.addEventListener('input', updateIter); updateIter();
    readbackRateEl.addEventListener('input', updateRead); updateRead();
  }
  bindIterationUI();

  if (applyPresetBtn) applyPresetBtn.addEventListener('click', ()=> applyPreset(presetEl.value));
  const pauseBtn = document.getElementById('pauseBtn');
  const stepBtn = document.getElementById('stepBtn');
  if (pauseBtn) {
    pauseBtn.addEventListener('click', ()=>{
      running = !running;
      pauseBtn.textContent = running ? 'Pause' : 'Resume';
      if (running) requestAnimationFrame(step);
    });
  }
  if (stepBtn) {
    stepBtn.addEventListener('click', ()=>{
      if (running) { running = false; if (pauseBtn) pauseBtn.textContent = 'Resume'; }
      frameTick(); // single step
    });
  }

  // --- WebGL setup ---
  function createShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function createProgram(gl, vs, fs) {
    const p = gl.createProgram();
    const vsS = createShader(gl, gl.VERTEX_SHADER, vs);
    const fsS = createShader(gl, gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, vsS); gl.attachShader(p, fsS);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function initGLResources() {
    if (!gl) return;
    // detect extensions and choose a compatible texture format
    const extColorFloat = gl.getExtension('EXT_color_buffer_float');
    const extFloatBlend = gl.getExtension('EXT_float_blend') || gl.getExtension('EXT_float_blend_webgl');
    let useFloat = false;
    if (extColorFloat && extFloatBlend) {
      useFloat = true; // safe to use RGBA32F with blending
    }
    // fallback to 8-bit if float blending not supported
    const texInfo = useFloat ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, normalized: false } : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, normalized: true };
    glTexInfo = texInfo;
    function makeTex() {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      // allocate storage
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, texInfo.internal, GRID_W, GRID_H, 0, texInfo.format, texInfo.type, null);
      } catch (e) {
        console.warn('texImage2D failed for chosen format, falling back to UNSIGNED_BYTE', e);
        // fallback to UNSIGNED_BYTE
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, GRID_W, GRID_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        texInfo.internal = gl.RGBA8; texInfo.format = gl.RGBA; texInfo.type = gl.UNSIGNED_BYTE; texInfo.normalized = true;
      }
      return t;
    }

    pherTexA = makeTex(); pherTexB = makeTex();
    fboA = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fboA); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pherTexA, 0);
    fboB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fboB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pherTexB, 0);
    const statusA = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (statusA !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('Framebuffer A incomplete after init:', statusA);
      // cleanup and disable GL path
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      glSupported = false;
      return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // prepare readback buffer for CPU-side sensing
    if (glTexInfo.type === gl.FLOAT) glReadBuffer = new Float32Array(GRID_W * GRID_H * 4);
    else glReadBuffer = new Uint8Array(GRID_W * GRID_H * 4);

    // quad program for diffusion/evap
    const quadVS = `#version 300 es
    precision highp float; in vec2 a_pos; out vec2 v_uv; void main(){ v_uv = a_pos*0.5+0.5; gl_Position = vec4(a_pos,0.0,1.0); }`;
    const quadFS = `#version 300 es
    precision highp float; in vec2 v_uv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uBlur; uniform float uEvap; out vec4 outColor; void main(){
      vec2 uv = v_uv;
      // sample 3x3 neighborhood for more isotropic diffusion
      float c = texture(uTex, uv).r;
      float l = texture(uTex, uv - vec2(uTexel.x,0)).r;
      float r = texture(uTex, uv + vec2(uTexel.x,0)).r;
      float u = texture(uTex, uv - vec2(0,uTexel.y)).r;
      float d = texture(uTex, uv + vec2(0,uTexel.y)).r;
      float ul = texture(uTex, uv - uTexel).r;
      float ur = texture(uTex, uv + vec2(uTexel.x,-uTexel.y)).r;
      float dl = texture(uTex, uv + vec2(-uTexel.x,uTexel.y)).r;
      float dr = texture(uTex, uv + uTexel).r;
      float avg = (c + l + r + u + d + ul + ur + dl + dr) / 9.0;
      float val = mix(c, avg, uBlur);
      val *= (1.0 - uEvap);
      outColor = vec4(val, 0.0, 0.0, 1.0);
    }`;
    quadProgram = createProgram(gl, quadVS, quadFS);

    // deposit program: draw instanced points; writes deposit in red channel
    const depVS = `#version 300 es
    precision highp float; in vec2 a_agent; uniform vec2 uGrid; uniform float uPointSize; void main(){
      vec2 pos = (a_agent / uGrid) * 2.0 - 1.0; gl_Position = vec4(pos,0.0,1.0); gl_PointSize = uPointSize; }
    `;
    const depFS = `#version 300 es
    precision highp float; uniform float uDeposit; out vec4 outColor; void main(){ outColor = vec4(uDeposit,0.0,0.0,1.0); }`;
    depositProgram = createProgram(gl, depVS, depFS);

    // render program: map pheromone texture to color
    const rendVS = `#version 300 es
    precision highp float; in vec2 a_pos; out vec2 v_uv; void main(){ v_uv = a_pos*0.5+0.5; gl_Position = vec4(a_pos,0.0,1.0); }`;
    const rendFS = `#version 300 es
    precision highp float; in vec2 v_uv; uniform sampler2D uTex; uniform vec3 uPherColor; uniform vec3 uBgColor; out vec4 outColor; void main(){ float v = texture(uTex, v_uv).r; float intensity = clamp(log(1.0+v)/log(11.0), 0.0, 1.0); vec3 col = mix(uBgColor, uPherColor, intensity); outColor = vec4(col,1.0); }`;
    renderProgram = createProgram(gl, rendVS, rendFS);

    // setup fullscreen quad buffer (shared) and per-program VAOs
    fullscreenBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fullscreenBuf);
    const quadVerts = new Float32Array([-1,-1, 1,-1, -1,1, 1,1]); gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    // VAO for quadProgram
    fullscreenQuadVAO = gl.createVertexArray(); gl.bindVertexArray(fullscreenQuadVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, fullscreenBuf);
    const posLocQuad = gl.getAttribLocation(quadProgram, 'a_pos');
    if (posLocQuad >= 0) { gl.enableVertexAttribArray(posLocQuad); gl.vertexAttribPointer(posLocQuad, 2, gl.FLOAT, false, 0, 0); }
    gl.bindVertexArray(null);
    // VAO for renderProgram
    fullscreenRenderVAO = gl.createVertexArray(); gl.bindVertexArray(fullscreenRenderVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, fullscreenBuf);
    const posLocRend = gl.getAttribLocation(renderProgram, 'a_pos');
    if (posLocRend >= 0) { gl.enableVertexAttribArray(posLocRend); gl.vertexAttribPointer(posLocRend, 2, gl.FLOAT, false, 0, 0); }
    gl.bindVertexArray(null);

    // agent buffer
    agentPosBuffer = gl.createBuffer();
    agentVAO = gl.createVertexArray(); gl.bindVertexArray(agentVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, agentPosBuffer);
    const aLoc = gl.getAttribLocation(depositProgram, 'a_agent');
    gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc,2,gl.FLOAT,false,0,0);
    gl.vertexAttribDivisor(aLoc, 0); // per-vertex
    gl.bindVertexArray(null);

    // fullscreen VAOs prepared for rendering passes
  }

  if (glSupported) initGLResources();

  // FPS / IPS tracking
  let lastFrameTime = null;
  let fpsEMA = 60.0;
  const fpsAlpha = 0.12; // EMA smoothing
  const popIterScale = 4; // multiplier for iterations/frame when popped out to better utilize GPU

  function resamplePher(oldPher, oldW, oldH, newW, newH, method) {
    const out = new Float32Array(newW * newH);
    if (!oldPher || oldW <= 0 || oldH <= 0) return out;
    if (method === 'preserve-pad') {
      const offX = Math.floor((newW - oldW) / 2);
      const offY = Math.floor((newH - oldH) / 2);
      for (let y = 0; y < oldH; y++) {
        for (let x = 0; x < oldW; x++) {
          const v = oldPher[y * oldW + x];
          const nx = x + offX;
          const ny = y + offY;
          if (nx >= 0 && nx < newW && ny >= 0 && ny < newH) out[ny * newW + nx] = v;
        }
      }
      return out;
    }
    // default: nearest-neighbor scaling
    const sx = oldW / newW;
    const sy = oldH / newH;
    for (let y = 0; y < newH; y++) {
      const oy = Math.min(oldH - 1, Math.floor(y * sy));
      for (let x = 0; x < newW; x++) {
        const ox = Math.min(oldW - 1, Math.floor(x * sx));
        out[y * newW + x] = oldPher[oy * oldW + ox];
      }
    }
    return out;
  }

  function uploadPherToTextures() {
    if (!gl || !glSupported || !pher) return;
    // prepare typed buffer matching texture type (RGBA channels)
    const n = GRID_W * GRID_H;
    if (glTexInfo && glTexInfo.type === gl.FLOAT) {
      const buf = new Float32Array(n * 4);
      for (let i = 0, p = 0; i < n; i++, p += 4) { buf[p] = pher[i]; buf[p+1] = 0; buf[p+2] = 0; buf[p+3] = 1; }
      gl.bindTexture(gl.TEXTURE_2D, pherTexA); gl.texImage2D(gl.TEXTURE_2D, 0, glTexInfo.internal, GRID_W, GRID_H, 0, glTexInfo.format, glTexInfo.type, buf);
      gl.bindTexture(gl.TEXTURE_2D, pherTexB); gl.texImage2D(gl.TEXTURE_2D, 0, glTexInfo.internal, GRID_W, GRID_H, 0, glTexInfo.format, glTexInfo.type, buf);
    } else {
      const buf = new Uint8Array(n * 4);
      for (let i = 0, p = 0; i < n; i++, p += 4) { const v = Math.max(0, Math.min(1, pher[i] || 0)); const b = Math.round(v * 255); buf[p] = b; buf[p+1] = 0; buf[p+2] = 0; buf[p+3] = 255; }
      gl.bindTexture(gl.TEXTURE_2D, pherTexA); gl.texImage2D(gl.TEXTURE_2D, 0, glTexInfo.internal, GRID_W, GRID_H, 0, glTexInfo.format, glTexInfo.type, buf);
      gl.bindTexture(gl.TEXTURE_2D, pherTexB); gl.texImage2D(gl.TEXTURE_2D, 0, glTexInfo.internal, GRID_W, GRID_H, 0, glTexInfo.format, glTexInfo.type, buf);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // baseN is a scalar 'resolution' from UI; compute GRID_W/GRID_H from current canvas aspect
  function setGridSize(baseN, opts = { preserve: false, method: 'preserve-pad' }) {
    const oldW = GRID_W, oldH = GRID_H;
    const oldPher = pher;
    // compute aspect of the display area
    const wrapRect = document.getElementById('canvasWrap').getBoundingClientRect();
    const aspect = Math.max(1e-6, wrapRect.width / wrapRect.height);
    // decide which dimension uses baseN: we use baseN for the smaller dimension and scale the other by aspect
    let newW, newH;
    if (aspect >= 1) {
      // wide: baseN is height
      newH = Math.max(32, Math.round(baseN));
      newW = Math.max(32, Math.round(baseN * aspect));
    } else {
      // tall: baseN is width
      newW = Math.max(32, Math.round(baseN));
      newH = Math.max(32, Math.round(baseN / aspect));
    }
    GRID_W = newW; GRID_H = newH;
    canvas.width = GRID_W;
    canvas.height = GRID_H;
    // prepare new arrays
    let newPher = new Float32Array(GRID_W * GRID_H);
    let newPherTemp = new Float32Array(GRID_W * GRID_H);
    // handle preserve modes
    if (opts && opts.preserve && oldPher && oldW > 0 && oldH > 0) {
      const method = opts.method || 'preserve-pad';
      newPher = resamplePher(oldPher, oldW, oldH, GRID_W, GRID_H, method);
      // adjust agents coordinates consistently
      if (agents && agents.length) {
        if (method === 'preserve-pad') {
          const offX = Math.floor((GRID_W - oldW) / 2);
          const offY = Math.floor((GRID_H - oldH) / 2);
          for (let i = 0; i < agents.length; i++) { agents[i].x += offX; agents[i].y += offY; }
        } else { // scale
          const fx = GRID_W / oldW; const fy = GRID_H / oldH;
          for (let i = 0; i < agents.length; i++) { agents[i].x *= fx; agents[i].y *= fy; }
        }
      }
    }
    pher = newPher;
    pherTemp = newPherTemp;
    resize();
    if (glSupported) {
      initGLResources();
      // if preserving, upload existing pher into textures
      if (opts && opts.preserve) uploadPherToTextures();
      // ensure render program receives current color uniforms
      if (renderProgram) {
        gl.useProgram(renderProgram);
        const locPher = gl.getUniformLocation(renderProgram, 'uPherColor');
        const locBg = gl.getUniformLocation(renderProgram, 'uBgColor');
        if (locPher) gl.uniform3f(locPher, pherColor[0], pherColor[1], pherColor[2]);
        if (locBg) gl.uniform3f(locBg, bgColor[0], bgColor[1], bgColor[2]);
        gl.useProgram(null);
      }
    }
    // only reset if not preserving
    if (!(opts && opts.preserve)) reset();
    updateCanvasSizeDisplay();
  }

  // Set grid to explicit pixel dimensions (used when popped-out/fullscreen)
  function setGridDimensions(newW, newH, opts = { preserve: false, method: 'preserve-pad' }) {
    const oldW = GRID_W, oldH = GRID_H;
    const oldPher = pher;
    GRID_W = Math.max(32, Math.round(newW));
    GRID_H = Math.max(32, Math.round(newH));
    // set backing store size
    canvas.width = GRID_W;
    canvas.height = GRID_H;
    let newPher = new Float32Array(GRID_W * GRID_H);
    let newPherTemp = new Float32Array(GRID_W * GRID_H);
    if (opts && opts.preserve && oldPher && oldW > 0 && oldH > 0) {
      const method = opts.method || 'preserve-pad';
      newPher = resamplePher(oldPher, oldW, oldH, GRID_W, GRID_H, method);
      if (agents && agents.length) {
        if (method === 'preserve-pad') {
          const offX = Math.floor((GRID_W - oldW) / 2);
          const offY = Math.floor((GRID_H - oldH) / 2);
          for (let i = 0; i < agents.length; i++) { agents[i].x += offX; agents[i].y += offY; }
        } else {
          const fx = GRID_W / oldW; const fy = GRID_H / oldH;
          for (let i = 0; i < agents.length; i++) { agents[i].x *= fx; agents[i].y *= fy; }
        }
      }
    }
    pher = newPher; pherTemp = newPherTemp;
    if (glSupported) {
      initGLResources();
      if (opts && opts.preserve) uploadPherToTextures();
      if (renderProgram) {
        gl.useProgram(renderProgram);
        const locPher = gl.getUniformLocation(renderProgram, 'uPherColor');
        const locBg = gl.getUniformLocation(renderProgram, 'uBgColor');
        if (locPher) gl.uniform3f(locPher, pherColor[0], pherColor[1], pherColor[2]);
        if (locBg) gl.uniform3f(locBg, bgColor[0], bgColor[1], bgColor[2]);
        gl.useProgram(null);
      }
    }
    if (!(opts && opts.preserve)) reset();
    updateCanvasSizeDisplay();
  }
  // resolution and wrap handlers
  function updateResolutionFromRange() {
    const n = Math.max(32, Math.min(8192, Math.round(parseInt(resRange.value, 10))));
    resNumber.value = n;
    resVal.textContent = n;
    // always preserve and scale contents when changing resolution
    setGridSize(n, { preserve: true, method: 'scale' });
  }
  function updateResolutionFromNumber() {
    const n = Math.max(32, Math.min(8192, Math.round(parseInt(resNumber.value, 10) || 256)));
    resRange.value = n;
    resVal.textContent = n;
    // always preserve and scale contents when changing resolution
    setGridSize(n, { preserve: true, method: 'scale' });
  }
  resRange.addEventListener('input', updateResolutionFromRange);
  resNumber.addEventListener('change', updateResolutionFromNumber);
  resVal.textContent = resRange.value;
  wrapEl.addEventListener('change', () => {
    wrapEdges = wrapEl.checked;
  });

  // canvas sizing: render at GRID resolution and scale to fit
  function resize() {
    canvas.width = GRID_W;
    canvas.height = GRID_H;
    // scale display size to available canvasWrap
    const sidebarShown = !(sidebar.style.display === 'none' || document.body.classList.contains('hiddenSidebar'));
    const sidebarWidth = sidebarShown ? (sidebar.offsetWidth || 320) : 0;
    const maxWidth = Math.max(200, window.innerWidth - sidebarWidth - 24);
    const availHeight = Math.max(200, window.innerHeight - 24);
    const canvasWrap = document.getElementById('canvasWrap');
    if (!sidebarShown) {
      // popped-out state: let canvas fill the wrapper completely (no padding)
      if (canvasWrap) canvasWrap.style.padding = '0px';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.maxWidth = '100%';
      canvas.style.maxHeight = '100%';
      canvas.style.margin = '0';
      document.body.classList.add('poppedOut');
      // set internal simulation resolution to match available display pixels
      try {
        const rect = canvasWrap.getBoundingClientRect();
        const pxW = Math.max(32, Math.floor(rect.width * (window.devicePixelRatio || 1)));
        const pxH = Math.max(32, Math.floor(rect.height * (window.devicePixelRatio || 1)));
        if (pxW !== GRID_W || pxH !== GRID_H) {
          setGridDimensions(pxW, pxH, { preserve: true, method: 'scale' });
        }
      } catch (e) { /* ignore measurement errors */ }
    } else {
      // regular behavior: small padding and preserve canvas aspect (don't force square)
      if (canvasWrap) canvasWrap.style.padding = '10px';
      // compute available area for the canvas
      const rect = canvasWrap ? canvasWrap.getBoundingClientRect() : { width: maxWidth, height: availHeight };
      const innerW = Math.min(rect.width, maxWidth);
      const innerH = Math.min(rect.height, availHeight);
      const aspect = GRID_W / GRID_H;
      // fit canvas to available area while preserving aspect ratio
      let targetW = innerW;
      let targetH = Math.round(targetW / aspect);
      if (targetH > innerH) {
        targetH = innerH;
        targetW = Math.round(targetH * aspect);
      }
      canvas.style.width = Math.max(1, Math.floor(targetW)) + 'px';
      canvas.style.height = Math.max(1, Math.floor(targetH)) + 'px';
      canvas.style.margin = '';
      document.body.classList.remove('poppedOut');
    }
    updateCanvasSizeDisplay();
  }
  window.addEventListener('resize', resize);
  resize();

  // helper: shortest angular difference
  function angDiff(a, b) {
    const TWO_PI = Math.PI * 2;
    let d = b - a;
    d = ((d + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
    return d;
  }

  let running = true;

  // IPS tracking
  let iterCounter = 0;
  let ipsLastTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

  function frameTick(timestamp) {
    // Readback control: only read back from GPU every N frames to save time.
    if (glSupported && glReadBuffer) {
      // readbackRateEl controls frequency
      if (typeof frameTick._frameCount === 'undefined') frameTick._frameCount = 0;
      frameTick._frameCount += 1;
      const readFreq = parseInt(readbackRateEl.value, 10) || 1;
      if (frameTick._frameCount % readFreq === 0) {
        try {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
          gl.readPixels(0, 0, GRID_W, GRID_H, gl.RGBA, glTexInfo.type, glReadBuffer);
          if (glTexInfo.type === gl.FLOAT) {
            for (let i = 0, p = 0; i < pher.length; i++, p += 4) pher[i] = glReadBuffer[p];
          } else {
            for (let i = 0, p = 0; i < pher.length; i++, p += 4) pher[i] = glReadBuffer[p] / 255.0;
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        } catch (e) {
          console.warn('readPixels failed, disabling GPU path', e);
          glSupported = false;
        }
      }
    }
    const speed = parseFloat(speedEl.value);
    const deposit = parseFloat(depositEl.value);
    const evap = parseFloat(evapEl.value);
    const blur = parseFloat(blurEl.value);
    const spread = parseInt(spreadEl.value, 10);
    const sense = parseInt(senseEl.value, 10);

    // run multiple simulation iterations per frame to increase throughput
    const baseSteps = Math.max(1, parseInt(itersPerFrameEl.value, 10) || 1);
    const poppedNow = document.body.classList.contains('poppedOut') || (sidebar.style.display === 'none');
    const maxEffectiveSteps = 128;
    const effectiveSteps = Math.min(maxEffectiveSteps, baseSteps * (poppedNow ? popIterScale : 1));
    for (let s = 0; s < effectiveSteps; s++) {
      // agents act: deposit, sense, steer, move
      for (let a = 0; a < agents.length; a++) {
        const agent = agents[a];
        const cx = Math.floor(agent.x);
        const cy = Math.floor(agent.y);
        const centerIdx = idx(cx, cy);
        if (centerIdx !== -1) pher[centerIdx] = Math.min(1e9, pher[centerIdx] + deposit * agentWeight);

        // look around within heading spread and pick best pheromone ahead
        // sample offsets in symmetric order to avoid directional bias
        let bestVal = -Infinity;
        let bestDir = agent.dir;
        if (spread === 0) {
          const dirIdx = agent.dir;
          const ang = dirIdx * ANGLE_STEP;
          const sx = agent.x + Math.cos(ang) * sense;
          const sy = agent.y + Math.sin(ang) * sense;
          bestVal = getVal(sx, sy);
          bestDir = dirIdx;
        } else {
          for (let k = 0; k <= spread; k++) {
            const offs = k === 0 ? [0] : [-k, k];
            for (let o = 0; o < offs.length; o++) {
              const offset = offs[o];
              const dirIdx = (agent.dir + offset + ANGLE_BINS) % ANGLE_BINS;
              const ang = dirIdx * ANGLE_STEP;
              const sx = agent.x + Math.cos(ang) * sense;
              const sy = agent.y + Math.sin(ang) * sense;
              const val = getVal(sx, sy);
              if (val > bestVal) { bestVal = val; bestDir = dirIdx; }
            }
          }
        }

        const curAng = agent.dir * ANGLE_STEP;
        const targetAng = bestDir * ANGLE_STEP;
        const d = angDiff(curAng, targetAng);
        const newAng = curAng + d * 0.5;
        agent.dir = Math.round(((newAng / ANGLE_STEP) + ANGLE_BINS) % ANGLE_BINS);

        // move
        const moveAng = agent.dir * ANGLE_STEP;
        let nx = agent.x + Math.cos(moveAng) * speed;
        let ny = agent.y + Math.sin(moveAng) * speed;
        if (wrapEdges) {
          nx = (nx % GRID_W + GRID_W) % GRID_W;
          ny = (ny % GRID_H + GRID_H) % GRID_H;
        } else {
          // Reflect agent heading off boundaries to avoid sticking.
          // Use geometric reflection: reflect angle across the normal of the hit wall.
          let bounced = false;
          const epsilon = 0.5;
          let ang = agent.dir * ANGLE_STEP;
          // left/right walls -> reflect horizontally
          if (nx < 0) {
            nx = Math.max(epsilon, nx);
            ang = Math.PI - ang;
            bounced = true;
          } else if (nx >= GRID_W) {
            nx = GRID_W - 1 - epsilon;
            ang = Math.PI - ang;
            bounced = true;
          }
          // top/bottom walls -> reflect vertically
          if (ny < 0) {
            ny = Math.max(epsilon, ny);
            ang = -ang;
            bounced = true;
          } else if (ny >= GRID_H) {
            ny = GRID_H - 1 - epsilon;
            ang = -ang;
            bounced = true;
          }
          if (bounced) {
            // small random jitter to break alignment that can cause re-sticking
            ang += (Math.random() - 0.5) * ANGLE_STEP * Math.min(8, Math.max(1, spread || 1));
            const normAng = (ang % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
            agent.dir = Math.floor(normAng / ANGLE_STEP) % ANGLE_BINS;
          }
        }
        agent.x = nx; agent.y = ny;
      }

      // After agents deposit locally to CPU pher array, if we're using GPU, we will upload deposits in the later GPU pass.
    }
    // update iteration counter (iterations performed this frame)
    iterCounter += effectiveSteps;
    // per-frame FPS estimation (EMA)
    try {
      const nowFrame = (typeof timestamp !== 'undefined' && timestamp) ? timestamp : ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
      if (lastFrameTime !== null) {
        const dtFrame = Math.max(1, nowFrame - lastFrameTime);
        const sampleFPS = 1000 / dtFrame;
        fpsEMA = fpsEMA * (1 - fpsAlpha) + sampleFPS * fpsAlpha;
      }
      lastFrameTime = nowFrame;
    } catch (e) {}
    // update IPS (sim iterations/sec) every 500ms & show EMA FPS
    if (ipsVal) {
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const dt = now - ipsLastTime;
      if (dt >= 500) {
        const simIPS = (iterCounter / (dt / 1000));
        ipsVal.textContent = simIPS.toFixed(1) + ' / ' + fpsEMA.toFixed(1);
        ipsLastTime = now;
        iterCounter = 0;
      }
    }
    // GPU-assisted deposition and grid update if supported
    if (glSupported) {
      // upload agent positions to GPU buffer
      const posData = new Float32Array(agents.length * 2);
      for (let i = 0; i < agents.length; i++) { posData[i*2] = agents[i].x; posData[i*2+1] = agents[i].y; }
      gl.bindBuffer(gl.ARRAY_BUFFER, agentPosBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, posData, gl.DYNAMIC_DRAW);

      // 1) deposit: draw agents as points into pherTexA with additive blending
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
      gl.viewport(0,0,GRID_W,GRID_H);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(depositProgram);
      const uGrid = gl.getUniformLocation(depositProgram, 'uGrid');
      const uPointSize = gl.getUniformLocation(depositProgram, 'uPointSize');
      const uDeposit = gl.getUniformLocation(depositProgram, 'uDeposit');
      if (uGrid) gl.uniform2f(uGrid, GRID_W, GRID_H);
      gl.uniform1f(uPointSize, 1.0);
      gl.uniform1f(uDeposit, deposit * agentWeight);
      gl.bindVertexArray(agentVAO);
      gl.drawArrays(gl.POINTS, 0, agents.length);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);

      // 2) diffusion+evap: ping-pong once (A->B)
      gl.useProgram(quadProgram);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
      gl.viewport(0,0,GRID_W,GRID_H);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pherTexA);
      const locTex = gl.getUniformLocation(quadProgram, 'uTex');
      const locTexel = gl.getUniformLocation(quadProgram, 'uTexel');
      const locBlur = gl.getUniformLocation(quadProgram, 'uBlur');
      const locEvap = gl.getUniformLocation(quadProgram, 'uEvap');
      gl.uniform1i(locTex, 0);
      gl.uniform2f(locTexel, 1.0/GRID_W, 1.0/GRID_H);
      gl.uniform1f(locBlur, blur);
      gl.uniform1f(locEvap, evap);
      // draw full-screen quad using pre-created VAO
      gl.bindVertexArray(fullscreenQuadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);

      // swap textures (pherTexB now has updated grid)
      let t = pherTexA; pherTexA = pherTexB; pherTexB = t;
      let fb = fboA; fboA = fboB; fboB = fb;

      // 3) render pherTexA to canvas
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0,0,canvas.width, canvas.height);
      gl.useProgram(renderProgram);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pherTexA);
      const loc = gl.getUniformLocation(renderProgram, 'uTex'); if (loc) gl.uniform1i(loc,0);
      const locPher = gl.getUniformLocation(renderProgram, 'uPherColor');
      const locBg = gl.getUniformLocation(renderProgram, 'uBgColor');
      if (locPher) gl.uniform3f(locPher, pherColor[0], pherColor[1], pherColor[2]);
      if (locBg) gl.uniform3f(locBg, bgColor[0], bgColor[1], bgColor[2]);
      // draw quad using pre-created VAO
      gl.bindVertexArray(fullscreenRenderVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);

    } else {
      // CPU fallback: evaporation, diffusion, render as before
      for (let i = 0; i < pher.length; i++) pher[i] *= (1 - evap);
      for (let y = 0; y < GRID_H; y++) {
        for (let x = 0; x < GRID_W; x++) {
          const c = getVal(x, y);
          // include diagonals for a 3x3 kernel to reduce directional bias
          const sum = c
            + getVal(x-1,y) + getVal(x+1,y) + getVal(x,y-1) + getVal(x,y+1)
            + getVal(x-1,y-1) + getVal(x+1,y-1) + getVal(x-1,y+1) + getVal(x+1,y+1);
          const avg = sum / 9;
          pherTemp[y * GRID_W + x] = c * (1 - blur) + avg * blur;
        }
      }
      const swap = pher; pher = pherTemp; pherTemp = swap;
      render();
    }

    // overlay removed — nothing to draw here

  }

  function step(timestamp) {
    frameTick(timestamp);
    if (running) requestAnimationFrame(step);
  }


  function render() {
    const img = ctx.createImageData(GRID_W, GRID_H);
    const data = img.data;
    // render pheromones as grayscale heat
    for (let i = 0, p = 0; i < pher.length; i++, p += 4) {
      const v = pher[i];
      // nonlinear mapping for visibility
      const intensity = Math.min(1, Math.log1p(v) / Math.log1p(10));
      // mix background and pheromone color
      const r = Math.round((bgColor[0] * (1 - intensity) + pherColor[0] * intensity) * 255);
      const g = Math.round((bgColor[1] * (1 - intensity) + pherColor[1] * intensity) * 255);
      const b = Math.round((bgColor[2] * (1 - intensity) + pherColor[2] * intensity) * 255);
      data[p] = r; data[p+1] = g; data[p+2] = b; data[p+3] = 255;
    }

    // draw agents on top by setting pixels
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const x = Math.max(0, Math.min(GRID_W-1, Math.floor(a.x)));
      const y = Math.max(0, Math.min(GRID_H-1, Math.floor(a.y)));
      const p = (x + y * GRID_W) * 4;
      data[p] = 255; data[p+1] = 255; data[p+2] = 255; data[p+3] = 255;
    }

    ctx.putImageData(img, 0, 0);
    // update canvas size display after rendering
    updateCanvasSizeDisplay();
  }

  function drawOverlay() {
    if (!overlayCtx) return;
    if (!(debugOverlayEl && debugOverlayEl.checked)) {
      overlayCtx.clearRect(0,0,overlay.width, overlay.height);
      return;
    }
    overlayCtx.clearRect(0,0,overlay.width, overlay.height);
    overlayCtx.lineWidth = 1.5;
    const cx = GRID_W/2, cy = GRID_H/2;
    const maxDraw = Math.min(200, agents.length);
    const scaleX = overlay.width / GRID_W;
    const scaleY = overlay.height / GRID_H;
    // draw a random sample of agents (avoid always drawing the first ones)
    const seen = new Set();
    const maxAttempts = Math.max(agents.length * 2, maxDraw * 4);
    let drawn = 0;
    let attempts = 0;
    while (drawn < maxDraw && attempts < maxAttempts) {
      attempts++;
      const idx = Math.floor(Math.random() * agents.length);
      if (seen.has(idx)) continue;
      seen.add(idx);
      const a = agents[idx];
      const sx = a.x * scaleX;
      const sy = a.y * scaleY;
      // desired continuous towards center
      const angDesired = Math.atan2(cy - a.y, cx - a.x);
      const dxD = Math.cos(angDesired) * 12;
      const dyD = Math.sin(angDesired) * 12;
      overlayCtx.strokeStyle = 'rgba(0,200,0,0.9)';
      overlayCtx.beginPath(); overlayCtx.moveTo(sx, sy); overlayCtx.lineTo(sx + dxD*scaleX, sy + dyD*scaleY); overlayCtx.stroke();
      // chosen (quantized) direction
      const angChosen = a.dir * ANGLE_STEP;
      const dxC = Math.cos(angChosen) * 12;
      const dyC = Math.sin(angChosen) * 12;
      overlayCtx.strokeStyle = 'rgba(200,0,0,0.9)';
      overlayCtx.beginPath(); overlayCtx.moveTo(sx, sy); overlayCtx.lineTo(sx + dxC*scaleX, sy + dyC*scaleY); overlayCtx.stroke();
      drawn++;
    }
  }

  function updateCanvasSizeDisplay() {
    try {
      if (!canvasSizeVal) return;
      const disp = canvas.getBoundingClientRect();
      const dispW = Math.max(0, Math.round(disp.width));
      const dispH = Math.max(0, Math.round(disp.height));
      const backW = canvas.width || GRID_W;
      const backH = canvas.height || GRID_H;
      canvasSizeVal.textContent = `${backW}×${backH} (display ${dispW}×${dispH})`;
    } catch (e) { /* ignore */ }
  }
  // initialize: allocate buffers and reset via setGridSize
  setGridSize(parseInt(resRange.value,10) || 256);
  // Back button handler: stop simulation, close popups, then navigate back
  const backBtn = document.getElementById('backBtn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      running = false;
      try { if (settingsMonitor) { clearInterval(settingsMonitor); settingsMonitor = null; } } catch(_) {}
      try { if (settingsWin && !settingsWin.closed) settingsWin.close(); } catch(_) {}
      // navigate back to main app list
      window.location.href = '../../index.html';
    });
  }

  requestAnimationFrame(step);
})();
