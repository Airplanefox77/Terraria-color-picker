/* Terraria Gradient Maker - polished for responsiveness & reliability
   - Fixed dragging logic (per-stop dragging, pointer handling)
   - Persistent color popover that stays while you tweak
   - Cleaned up and made hex handling consistent (uppercase #RRGGBB)
   - Kept UI minimal & usable
*/

const barEl = document.getElementById('bar');
const stopDotsEl = document.getElementById('stop-dots');
const stopsListEl = document.getElementById('stops-list');
const addStopBtn = document.getElementById('add-stop-btn');
const rainbowBtn = document.getElementById('rainbow-btn');
const resetBtn = document.getElementById('reset-btn');
const textInput = document.getElementById('text-input');
const outputEl = document.getElementById('output');
const previewEl = document.getElementById('preview');
const copyBtn = document.getElementById('copy-btn');
const colorSpacesCheckbox = document.getElementById('color-spaces');
const copyHtmlBtn = document.getElementById('preview-copy');
const downloadBtn = document.getElementById('download-btn');
const selectAllBtn = document.getElementById('select-all');
const hexCountEl = document.getElementById('hex-count');
const modeEl = document.getElementById('mode');

if(!barEl || !stopDotsEl || !stopsListEl){
  console.error('Essential DOM nodes missing - make sure index.html contains expected ids.');
}

// internal state
let stops = [];
let openPopoverRef = null;
let draggingStopId = null;

// helpers
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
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

// gradient sampling
function sampleAt(t){
  if(stops.length === 0) return '#000000'.slice(1).toUpperCase();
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

// UI rendering
function renderUI(){
  // bar background
  barEl.style.background = gradientCss();

  // dots
  stopDotsEl.innerHTML = '';
  stops.forEach(s=>{
    const dot = document.createElement('div');
    dot.className = 'stop-dot';
    dot.dataset.id = s.id;
    dot.style.left = (s.pos*100)+'%';
    dot.style.background = ensureHex(s.color);
    dot.title = `Color ${ensureHex(s.color)} • ${Math.round(s.pos*100)}%`;
    stopDotsEl.appendChild(dot);
  });

  // stops list
  stopsListEl.innerHTML = '';
  if(stops.length === 0){
    stopsListEl.innerHTML = '<div class="muted">No color stops yet. Click "Add" or use Rainbow preset.</div>';
    return;
  }

  stops.forEach((s, idx)=>{
    const row = document.createElement('div'); row.className = 'stop-row';

    // swatch button
    const swatch = document.createElement('button');
    swatch.className = 'color-swatch';
    swatch.style.background = ensureHex(s.color);
    swatch.title = 'Click to edit color';
    swatch.addEventListener('click', (ev)=> { ev.stopPropagation(); openColorPopover(s, swatch); });

    // hidden native color fallback
    const native = document.createElement('input');
    native.type = 'color';
    native.className = 'hidden-color';
    native.value = ensureHex(s.color);
    native.style.display = 'none';
    native.addEventListener('input', e => { s.color = ensureHex(e.target.value); updateAll(); });

    // slider
    const slider = document.createElement('input');
    slider.type = 'range'; slider.min = 0; slider.max = 100; slider.value = Math.round(s.pos*100);
    slider.addEventListener('input', e => { s.pos = parseInt(e.target.value)/100; updateAll(); });

    // tiny label
    const tiny = document.createElement('div'); tiny.className = 'tiny'; tiny.textContent = `${Math.round(s.pos*100)}%`;

    // remove
    const rm = document.createElement('button'); rm.className = 'btn'; rm.textContent = 'Remove';
    rm.addEventListener('click', ()=>{
      if(openPopoverRef && openPopoverRef.stopId === s.id) closeOpenPopover();
      stops = stops.filter(x=>x.id !== s.id);
      updateAll();
    });

    // quick move
    const leftBtn = document.createElement('button'); leftBtn.className = 'btn'; leftBtn.textContent = '◀';
    leftBtn.addEventListener('click', ()=> { s.pos = clamp(s.pos - 0.05, 0, 1); updateAll(); });
    const rightBtn = document.createElement('button'); rightBtn.className = 'btn'; rightBtn.textContent = '▶';
    rightBtn.addEventListener('click', ()=> { s.pos = clamp(s.pos + 0.05, 0, 1); updateAll(); });

    const leftControls = document.createElement('div'); leftControls.className = 'stop-controls';
    leftControls.appendChild(swatch); leftControls.appendChild(slider); leftControls.appendChild(native);

    const actions = document.createElement('div'); actions.className = 'stop-actions';
    actions.appendChild(leftBtn); actions.appendChild(rightBtn); actions.appendChild(rm);

    row.appendChild(leftControls);
    row.appendChild(tiny);
    row.appendChild(actions);
    stopsListEl.appendChild(row);

    slider.addEventListener('input', ()=> tiny.textContent = `${slider.value}%`);
  });

  // attach dot pointer handlers after DOM creation
  attachDotHandlers();
}

// id helper
function cryptoId(){ return Math.random().toString(36).slice(2,9); }

// Build Terraria string
function buildTerrariaString(text){
  if(!text) return '';
  const chars = Array.from(text);
  const includeSpaces = colorSpacesCheckbox.checked;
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

// Update previews & outputs
function updateAll(){
  renderUI();
  const text = textInput.value || '';
  const terrStr = buildTerrariaString(text);
  outputEl.value = terrStr;
  previewEl.innerHTML = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
    const safe = ch === ' ' ? '&nbsp;' : (ch==='<'? '&lt;' : (ch==='>'? '&gt;' : (ch==='&' ? '&amp;' : ch)));
    return `<span style="color:#${hex};">${safe}</span>`;
  });
  hexCountEl.textContent = `${Array.from(text).length} chars • ${stops.length} stops`;
}

// Add stop
function addStop(pos=0.5, color='#FFFFFF'){
  stops.push({ id: cryptoId(), color: ensureHex(color), pos: clamp(pos,0,1) });
  updateAll();
}

// presets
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

// clipboard helpers
async function copyText(t, feedbackBtn){
  try {
    await navigator.clipboard.writeText(t);
    flashButton(feedbackBtn || copyBtn, 'Copied!');
  } catch(e){
    // fallback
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
  const text = textInput.value || '';
  const terrStr = buildTerrariaString(text);
  const html = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
    const safe = ch === ' ' ? '&nbsp;' : (ch==='<'? '&lt;' : (ch==='>'? '&gt;' : (ch==='&' ? '&amp;' : ch)));
    return `<span style="color:#${hex};">${safe}</span>`;
  });
  copyText(html, copyHtmlBtn);
}
function downloadTxt(){
  const blob = new Blob([outputEl.value], {type:'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'terraria-gradient.txt';
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
function selectAllOutput(){
  outputEl.focus(); outputEl.select();
}

// events
addStopBtn.addEventListener('click', ()=> addStop(0.5, '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0')));
rainbowBtn.addEventListener('click', rainbowPreset);
resetBtn.addEventListener('click', resetTwo);
textInput.addEventListener('input', updateAll);
colorSpacesCheckbox.addEventListener('change', updateAll);
modeEl.addEventListener('change', updateAll);
copyBtn.addEventListener('click', ()=> copyText(outputEl.value));
copyHtmlBtn.addEventListener('click', copyPreviewHtml);
downloadBtn.addEventListener('click', downloadTxt);
selectAllBtn.addEventListener('click', selectAllOutput);

// bar click to add stop
barEl.addEventListener('click', (ev)=>{
  const rect = barEl.getBoundingClientRect();
  const x = clamp(ev.clientX - rect.left, 0, rect.width);
  const pos = clamp(x / rect.width, 0, 1);
  addStop(pos, '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0'));
});

// keyboard: Ctrl+C while focus on text -> copy output
textInput.addEventListener('keydown', (e)=>{
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c'){
    copyText(outputEl.value);
  }
});

// -----------------------
// Color popover logic
// -----------------------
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
  pop.className = 'color-popover';
  pop.innerHTML = `
    <div style="font-weight:700;margin-bottom:6px">Edit color</div>
    <div class="row">
      <input type="color" id="pop-color-native" value="${ensureHex(stopObj.color)}" style="width:100%;height:36px;border-radius:8px;border:none;cursor:pointer" />
    </div>
    <div class="row"><label style="width:28px">R</label><input type="range" id="pop-r" min="0" max="255" value="0" /></div>
    <div class="row"><label style="width:28px">G</label><input type="range" id="pop-g" min="0" max="255" value="0" /></div>
    <div class="row"><label style="width:28px">B</label><input type="range" id="pop-b" min="0" max="255" value="0" /></div>
    <div class="row"><input type="text" id="pop-hex" maxlength="7" /></div>
    <div class="row pop-actions" style="margin-top:8px">
      <div style="display:flex;gap:8px;align-items:center">
        <button class="btn" id="pop-random">Random</button>
        <button class="btn" id="pop-reset">Reset</button>
      </div>
      <div>
        <button class="btn" id="pop-close">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(pop);

  // position popover under anchor (centered)
  const rect = anchorEl.getBoundingClientRect();
  const px = clamp(rect.left + rect.width/2 - 130, 8, window.innerWidth - 268);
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

// attach handlers for dot dragging (per dot)
function attachDotHandlers(){
  // remove previous listeners by cloning the container node
  const newStopDots = stopDotsEl.cloneNode(true);
  stopDotsEl.parentNode.replaceChild(newStopDots, stopDotsEl);
  // reassign
  const container = document.getElementById('stop-dots');
  container.addEventListener('pointerdown', (ev) => {
    const dot = ev.target.closest('.stop-dot');
    if(!dot) return;
    ev.preventDefault();
    const id = dot.dataset.id;
    draggingStopId = id;

    // add move/up on document for robust movement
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
  }, { passive: true });
}

// Initial setup
resetTwo();
updateAll();
