/* Modernized app script
   - Robust initialization
   - LocalStorage persistence for stops & settings
   - Accessible keyboard support for stops
   - Click-to-toggle welcome/whats-new panel with animation
   - More defensive DOM guards and clean modular structure
*/

(() => {
  const LS_KEY = 'vg.terraria.gradient.v1';

  // tiny helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function ensureHex(h){
    if(!h) return '#000000';
    h = (''+h).trim();
    if(!h.startsWith('#')) h = '#'+h;
    const body = h.slice(1);
    if(body.length === 3) h = '#' + body.split('').map(x => x+x).join('');
    return h.toUpperCase();
  }
  function hexToRgb(hex){
    hex = ensureHex(hex).replace('#','');
    const r = parseInt(hex.slice(0,2),16);
    const g = parseInt(hex.slice(2,4),16);
    const b = parseInt(hex.slice(4,6),16);
    return {r,g,b};
  }
  function rgbToHex({r,g,b}){
    return [r,g,b].map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,'0')).join('').toUpperCase();
  }
  function lerp(a,b,t){ return a + (b-a)*t; }
  function interpColor(hexA, hexB, t){
    const A = hexToRgb(hexA);
    const B = hexToRgb(hexB);
    const r = lerp(A.r, B.r, t);
    const g = lerp(A.g, B.g, t);
    const b = lerp(A.b, B.b, t);
    return '#'+rgbToHex({r,g,b});
  }

  // app
  function createApp() {
    // DOM refs
    const barEl = $('#bar');
    let stopDotsEl = $('#stop-dots');
    const stopsListEl = $('#stops-list');
    const addStopBtn = $('#add-stop-btn');
    const rainbowBtn = $('#rainbow-btn');
    const resetBtn = $('#reset-btn');
    const textInput = $('#text-input');
    const outputEl = $('#output');
    const previewEl = $('#preview');
    const copyBtn = $('#copy-btn');
    const colorSpacesCheckbox = $('#color-spaces'); // optional
    const copyHtmlBtn = $('#preview-copy');
    const downloadBtn = $('#download-btn');
    const selectAllBtn = $('#select-all');
    const hexCountEl = $('#hex-count');
    const modeEl = $('#mode');

    // welcome panel
    const welcomeToggle = $('#welcome-toggle');
    const welcomePanel = $('#welcome-panel');
    const welcomeClose = $('#welcome-close');
    const whatsNew = $('#whats-new');

    // state
    let stops = [];
    let openPopoverRef = null;
    let draggingStopId = null;

    // persistence
    function saveState(){
      try {
        const payload = { stops, text: textInput ? textInput.value : '', mode: modeEl ? modeEl.value : 'linear' };
        localStorage.setItem(LS_KEY, JSON.stringify(payload));
      } catch(e){}
    }
    function loadState(){
      try {
        const raw = localStorage.getItem(LS_KEY);
        if(!raw) return;
        const obj = JSON.parse(raw);
        if(obj && obj.stops) stops = obj.stops.map(s => ({ id: s.id || cryptoId(), color: ensureHex(s.color), pos: clamp(s.pos,0,1) }));
        if(textInput && typeof obj.text === 'string') textInput.value = obj.text;
        if(modeEl && obj.mode) modeEl.value = obj.mode;
      } catch(e){}
    }

    // id helper
    function cryptoId(){ return Math.random().toString(36).slice(2,9); }

    // gradient sampling
    function sampleAt(t){
      if(stops.length === 0) return '000000';
      if(stops.length === 1) return ensureHex(stops[0].color).slice(1).toUpperCase();
      stops.sort((a,b) => a.pos - b.pos);
      if(t <= stops[0].pos) return ensureHex(stops[0].color).slice(1).toUpperCase();
      if(t >= stops[stops.length-1].pos) return ensureHex(stops[stops.length-1].color).slice(1).toUpperCase();
      for(let i=0;i<stops.length-1;i++){
        const a = stops[i], b = stops[i+1];
        if(t >= a.pos && t <= b.pos){
          const local = (t - a.pos) / (b.pos - a.pos || 1);
          return interpColor(a.color, b.color, local).replace('#','').toUpperCase();
        }
      }
      return ensureHex(stops[stops.length-1].color).slice(1).toUpperCase();
    }

    function gradientCss(){
      if(stops.length===0) return 'linear-gradient(90deg,#000,#000)';
      stops.sort((a,b)=>a.pos-b.pos);
      const parts = stops.map(s => `${ensureHex(s.color)} ${Math.round(s.pos*100)}%`);
      return `linear-gradient(90deg, ${parts.join(', ')})`;
    }

    // render UI
    function renderUI(){
      if(barEl) barEl.style.background = gradientCss();

      if(!stopDotsEl) stopDotsEl = $('#stop-dots');
      if(!stopDotsEl || !stopsListEl) return;

      // stops on bar
      stopDotsEl.innerHTML = '';
      stops.forEach(s=>{
        const dot = document.createElement('button');
        dot.className = 'stop-dot';
        dot.dataset.id = s.id;
        dot.style.left = (s.pos*100)+'%';
        dot.style.background = ensureHex(s.color);
        dot.setAttribute('title', `Color ${ensureHex(s.color)} • ${Math.round(s.pos*100)}%`);
        dot.setAttribute('aria-label', `Color stop ${ensureHex(s.color)} at ${Math.round(s.pos*100)} percent`);
        dot.setAttribute('tabindex','0');
        dot.addEventListener('keydown', stopDotKeyHandler);
        stopDotsEl.appendChild(dot);
      });

      // stops list
      stopsListEl.innerHTML = '';
      if(stops.length === 0){
        stopsListEl.innerHTML = '<div class="muted">No color stops yet. Click "Add" or use Rainbow preset.</div>';
      } else {
        stops.forEach(s=>{
          const row = document.createElement('div');
          row.className = 'stop-row';

          const swatch = document.createElement('button');
          swatch.className = 'color-swatch';
          swatch.style.background = ensureHex(s.color);
          swatch.title = 'Click to edit color';
          swatch.addEventListener('click', (ev)=> { ev.stopPropagation(); openColorPopover(s, swatch); });

          const slider = document.createElement('input');
          slider.type = 'range';
          slider.min = 0; slider.max = 100; slider.value = Math.round(s.pos*100);
          slider.addEventListener('input', (e)=> { s.pos = parseInt(e.target.value)/100; updateAll(); });

          const tiny = document.createElement('div');
          tiny.className = 'tiny';
          tiny.textContent = `${Math.round(s.pos*100)}%`;

          const actions = document.createElement('div');
          actions.style.display = 'flex';
          actions.style.gap = '8px';

          const leftBtn = document.createElement('button'); leftBtn.className = 'btn'; leftBtn.textContent = '◀';
          leftBtn.addEventListener('click', ()=> { s.pos = clamp(s.pos - 0.05, 0, 1); updateAll(); });

          const rightBtn = document.createElement('button'); rightBtn.className = 'btn'; rightBtn.textContent = '▶';
          rightBtn.addEventListener('click', ()=> { s.pos = clamp(s.pos + 0.05, 0, 1); updateAll(); });

          const rm = document.createElement('button'); rm.className = 'btn ghost'; rm.textContent = 'Remove';
          rm.addEventListener('click', ()=> {
            if(openPopoverRef && openPopoverRef.stopId === s.id) closeOpenPopover();
            stops = stops.filter(x=>x.id !== s.id);
            updateAll();
          });

          actions.appendChild(leftBtn);
          actions.appendChild(rightBtn);
          actions.appendChild(rm);

          row.appendChild(swatch);
          row.appendChild(slider);
          row.appendChild(tiny);
          row.appendChild(actions);
          stopsListEl.appendChild(row);

          slider.addEventListener('input', ()=> tiny.textContent = `${slider.value}%`);
        });
      }

      attachDotHandlers();
    }

    // Build Terraria string
    function buildTerrariaString(text){
      if(!text) return '';
      const chars = Array.from(text);
      const includeSpaces = colorSpacesCheckbox ? colorSpacesCheckbox.checked : true;
      const visibleCharsCount = includeSpaces ? chars.length : chars.filter(c=>c!==' ').length;

      let indices = [];
      if(visibleCharsCount <= 1){
        indices = chars.map(()=>0);
      } else {
        let countSoFar = 0;
        for(let i=0;i<chars.length;i++){
          if(chars[i] === ' ' && !includeSpaces) indices.push(null);
          else {
            const t = countSoFar / (visibleCharsCount - 1);
            indices.push(t);
            countSoFar++;
          }
        }
      }

      let out = '';
      for(let i=0;i<chars.length;i++){
        const ch = chars[i];
        if(indices[i] === null){
          out += ch;
        } else {
          const t = indices[i] ?? 0;
          const hex = sampleAt(t);
          out += `[c/${hex}:${ch}]`;
        }
      }
      return out;
    }

    // update
    function updateAll(){
      renderUI();
      const text = textInput ? (textInput.value || '') : '';
      const terrStr = buildTerrariaString(text);
      if(outputEl) outputEl.value = terrStr;
      if(previewEl) previewEl.innerHTML = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
        const safe = ch === ' ' ? '&nbsp;' : (ch==='<'? '&lt;' : (ch==='>'? '&gt;' : (ch==='&' ? '&amp;' : ch)));
        return `<span style="color:#${hex};">${safe}</span>`;
      });
      if(hexCountEl) hexCountEl.textContent = `${Array.from(text).length} chars • ${stops.length} stops`;
      saveState();
    }

    // add / presets
    function addStop(pos=0.5, color='#FFFFFF'){
      stops.push({ id: cryptoId(), color: ensureHex(color), pos: clamp(pos,0,1) });
      updateAll();
    }
    function rainbowPreset(){
      const pieces = [
        ['#FF0000',0.0],
        ['#FF7F00',0.15],
        ['#FFFF00',0.33],
        ['#00FF00',0.5],
        ['#00FFFF',0.67],
        ['#0000FF',0.82],
        ['#8000FF',1.0],
      ];
      stops = pieces.map(p => ({ id: cryptoId(), color: ensureHex(p[0]), pos: p[1] }));
      updateAll();
    }
    function resetTwo(){
      stops = [
        { id: cryptoId(), color:'#55CDFC', pos:0 },
        { id: cryptoId(), color:'#FF69B4', pos:1 }
      ];
      updateAll();
    }

    // clipboard / download
    async function copyText(t, feedbackBtn){
      try {
        await navigator.clipboard.writeText(t);
        flashButton(feedbackBtn || copyBtn, 'Copied!');
      } catch(e){
        const ta = document.createElement('textarea');
        ta.value = t; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
        flashButton(feedbackBtn || copyBtn, 'Copied!');
      }
    }
    function flashButton(el, text){
      if(!el) return;
      const original = el.textContent;
      el.textContent = text;
      setTimeout(()=> el.textContent = original, 1200);
    }
    function copyPreviewHtml(){
      const text = textInput ? (textInput.value || '') : '';
      const terrStr = buildTerrariaString(text);
      const html = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
        const safe = ch === ' ' ? '&nbsp;' : (ch==='<'? '&lt;' : (ch==='>'? '&gt;' : (ch==='&' ? '&amp;' : ch)));
        return `<span style="color:#${hex};">${safe}</span>`;
      });
      copyText(html, copyHtmlBtn);
    }
    function downloadTxt(){
      if(!outputEl) return;
      const blob = new Blob([outputEl.value], {type:'text/plain;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'terraria-gradient.txt';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    }
    function selectAllOutput(){
      if(!outputEl) return;
      outputEl.focus(); outputEl.select();
    }

    // popover logic
    function closeOpenPopover(){
      if(!openPopoverRef) return;
      if(openPopoverRef.cleanup) openPopoverRef.cleanup();
      if(openPopoverRef.el && openPopoverRef.el.parentNode) openPopoverRef.el.parentNode.removeChild(openPopoverRef.el);
      openPopoverRef = null;
    }
    function openColorPopover(stopObj, anchorEl){
      if(openPopoverRef && openPopoverRef.stopId === stopObj.id) return;
      closeOpenPopover();

      const pop = document.createElement('div');
      pop.className = 'color-popover card';
      pop.style.position = 'absolute';
      pop.style.zIndex = 9999;
      pop.innerHTML = `
        <div style="font-weight:700;margin-bottom:6px">Edit color</div>
        <div class="row"><input type="color" id="pop-color-native" value="${ensureHex(stopObj.color)}" style="width:100%;height:36px;border-radius:8px;border:none;cursor:pointer" /></div>
        <div class="row"><label style="width:28px">R</label><input type="range" id="pop-r" min="0" max="255" value="0" /></div>
        <div class="row"><label style="width:28px">G</label><input type="range" id="pop-g" min="0" max="255" value="0" /></div>
        <div class="row"><label style="width:28px">B</label><input type="range" id="pop-b" min="0" max="255" value="0" /></div>
        <div class="row"><input type="text" id="pop-hex" maxlength="7" /></div>
        <div class="row" style="margin-top:8px;justify-content:space-between">
          <div style="display:flex;gap:8px">
            <button class="btn" id="pop-random">Random</button>
            <button class="btn" id="pop-reset">Reset</button>
          </div>
          <div><button class="btn" id="pop-close">Close</button></div>
        </div>
      `;
      document.body.appendChild(pop);

      // position
      const rect = anchorEl.getBoundingClientRect();
      const px = clamp(rect.left + rect.width/2 - 150, 8, window.innerWidth - 308);
      const py = rect.bottom + 8;
      pop.style.left = `${px}px`;
      pop.style.top = `${py}px`;

      const native = pop.querySelector('#pop-color-native');
      const rRange = pop.querySelector('#pop-r');
      const gRange = pop.querySelector('#pop-g');
      const bRange = pop.querySelector('#pop-b');
      const hexIn = pop.querySelector('#pop-hex');
      const randBtn = pop.querySelector('#pop-random');
      const resetBtn = pop.querySelector('#pop-reset');
      const closeBtn = pop.querySelector('#pop-close');

      function setFromHex(hex){
        const fixed = ensureHex(hex);
        stopObj.color = fixed;
        const rgb = hexToRgb(fixed);
        rRange.value = rgb.r; gRange.value = rgb.g; bRange.value = rgb.b;
        hexIn.value = fixed.toUpperCase();
        native.value = fixed;
        updateAll();
      }
      function setFromRgb(r,g,b){
        const h = '#'+rgbToHex({r:parseInt(r), g:parseInt(g), b:parseInt(b)});
        setFromHex(h);
      }

      const curRgb = hexToRgb(stopObj.color);
      rRange.value = curRgb.r; gRange.value = curRgb.g; bRange.value = curRgb.b;
      hexIn.value = ensureHex(stopObj.color).toUpperCase();
      native.value = ensureHex(stopObj.color);

      native.addEventListener('input', (e)=> setFromHex(e.target.value));
      rRange.addEventListener('input', ()=> setFromRgb(rRange.value, gRange.value, bRange.value));
      gRange.addEventListener('input', ()=> setFromRgb(rRange.value, gRange.value, bRange.value));
      bRange.addEventListener('input', ()=> setFromRgb(rRange.value, gRange.value, bRange.value));
      hexIn.addEventListener('change', (e)=>{
        let v = e.target.value.trim();
        if(!v.startsWith('#')) v = '#'+v;
        if(/^#([A-Fa-f0-9]{6})$/.test(v)){
          setFromHex(v);
        } else {
          e.target.value = ensureHex(stopObj.color).toUpperCase();
        }
      });

      randBtn.addEventListener('click', ()=> {
        const h = '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0');
        setFromHex(h);
      });
      resetBtn.addEventListener('click', ()=> setFromHex('#FFFFFF'));
      closeBtn.addEventListener('click', (e)=> { e.stopPropagation(); closeOpenPopover(); });

      function onDocPointerDown(ev){
        if(!pop.contains(ev.target) && ev.target !== anchorEl){
          closeOpenPopover();
        }
      }
      document.addEventListener('pointerdown', onDocPointerDown);

      openPopoverRef = {
        stopId: stopObj.id,
        el: pop,
        cleanup: () => document.removeEventListener('pointerdown', onDocPointerDown)
      };
    }

    // attach dot handlers
    function attachDotHandlers(){
      if(!stopDotsEl) stopDotsEl = $('#stop-dots');
      if(!stopDotsEl) return;
      const parent = stopDotsEl.parentNode;
      if(!parent) return;
      const newStopDots = stopDotsEl.cloneNode(true);
      parent.replaceChild(newStopDots, stopDotsEl);
      stopDotsEl = $('#stop-dots');

      const container = stopDotsEl;
      container.addEventListener('pointerdown', (ev) => {
        const dot = ev.target.closest && ev.target.closest('.stop-dot');
        if(!dot) return;
        ev.preventDefault();
        const id = dot.dataset.id;
        draggingStopId = id;

        function onMove(e){
          if(!draggingStopId) return;
          const rect = barEl.getBoundingClientRect();
          const x = clamp(e.clientX - rect.left, 0, rect.width);
          const pct = clamp(x / rect.width, 0, 1);
          const s = stops.find(st => st.id === draggingStopId);
          if(s){ s.pos = pct; updateAll(); }
        }
        function onUp(e){
          draggingStopId = null;
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
        }
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    }

    // keyboard handler for stop dots
    function stopDotKeyHandler(e){
      const dot = e.currentTarget;
      const id = dot.dataset.id;
      const s = stops.find(x => x.id === id);
      if(!s) return;
      switch(e.key){
        case 'Enter':
        case ' ':
          e.preventDefault();
          openColorPopover(s, dot);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          s.pos = clamp(s.pos - 0.02, 0, 1);
          updateAll();
          break;
        case 'ArrowRight':
          e.preventDefault();
          s.pos = clamp(s.pos + 0.02, 0, 1);
          updateAll();
          break;
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          stops = stops.filter(x=>x.id !== s.id);
          updateAll();
          break;
      }
    }

    // welcome logic
    function toggleWelcome(force){
      if(!welcomePanel || !welcomeToggle) return;
      const isOpen = welcomePanel.getAttribute('aria-hidden') === 'false';
      const next = typeof force === 'boolean' ? !force ? false : true : !isOpen;
      welcomePanel.setAttribute('aria-hidden', String(!next));
      welcomeToggle.setAttribute('aria-expanded', String(next));
      if(whatsNew) whatsNew.setAttribute('aria-hidden', String(!next));
    }

    // events
    if(addStopBtn) addStopBtn.addEventListener('click', ()=> addStop(0.5, '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0')));
    if(rainbowBtn) rainbowBtn.addEventListener('click', rainbowPreset);
    if(resetBtn) resetBtn.addEventListener('click', resetTwo);
    if(textInput) textInput.addEventListener('input', updateAll);
    if(modeEl) modeEl.addEventListener('change', updateAll);
    if(copyBtn) copyBtn.addEventListener('click', ()=> copyText(outputEl.value));
    if(copyHtmlBtn) copyHtmlBtn.addEventListener('click', copyPreviewHtml);
    if(downloadBtn) downloadBtn.addEventListener('click', downloadTxt);
    if(selectAllBtn) selectAllBtn.addEventListener('click', selectAllOutput);

    if(welcomeToggle) welcomeToggle.addEventListener('click', ()=> toggleWelcome());
    if(welcomeClose) welcomeClose.addEventListener('click', ()=> toggleWelcome(false));
    if(welcomePanel) welcomePanel.addEventListener('click', ()=> toggleWelcome());

    // keyboard shortcuts
    if(textInput) textInput.addEventListener('keydown', (e)=>{
      if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c'){
        copyText(outputEl.value);
      }
    });

    // bar click to add stop
    if(barEl) barEl.addEventListener('click', (ev)=>{
      const rect = barEl.getBoundingClientRect();
      const x = clamp(ev.clientX - rect.left, 0, rect.width);
      const pos = clamp(x / rect.width, 0, 1);
      addStop(pos, '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0'));
    });

    // load & init
    loadState();
    if(stops.length === 0) resetTwo();
    updateAll();

    // expose small console helpers
    window.__VG_APP__ = {
      updateAll, addStop, resetTwo, rainbowPreset, getState: () => ({stops, text: textInput ? textInput.value : ''})
    };
  }

  // init on DOM ready
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', createApp);
  } else {
    createApp();
  }
})();
