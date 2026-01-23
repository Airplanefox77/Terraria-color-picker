/*
  Terraria Gradient Maker
  - Multi-stop gradient editor
  - Exports per-character tags like: [c/FF00AA:A][c/00FF11:B]...
  - Author: ChatGPT (generated for Vortex)
  - Custom persistent color popover added so color editing won't disappear while you tweak.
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
const modeEl = document.getElementById('mode');
const colorSpacesCheckbox = document.getElementById('color-spaces');
const copyHtmlBtn = document.getElementById('preview-copy');
const downloadBtn = document.getElementById('download-btn');
const selectAllBtn = document.getElementById('select-all');
const hexCountEl = document.getElementById('hex-count');

// Stop structure: {id, color:'#RRGGBB', pos:0..1}
let stops = [];
let openPopoverRef = null; // tracks currently open popover DOM + close handler

// Utility functions
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function hexToRgb(hex){
  hex = (hex||'').replace('#','');
  if(hex.length===3) hex = hex.split('').map(ch=>ch+ch).join('');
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
  return rgbToHex({
    r: lerp(A.r, B.r, t),
    g: lerp(A.g, B.g, t),
    b: lerp(A.b, B.b, t)
  });
}

// Given a normalized position 0..1, sample the gradient defined by stops
function sampleAt(t){
  if(stops.length===0) return '000000';
  if(stops.length===1) return stops[0].color.replace('#','').toUpperCase();
  // ensure stops sorted
  stops.sort((a,b)=>a.pos-b.pos);
  if(t <= stops[0].pos) return stops[0].color.replace('#','').toUpperCase();
  if(t >= stops[stops.length-1].pos) return stops[stops.length-1].color.replace('#','').toUpperCase();
  // find segment
  for(let i=0;i<stops.length-1;i++){
    const a = stops[i], b = stops[i+1];
    if(t >= a.pos && t <= b.pos){
      const local = (t - a.pos) / (b.pos - a.pos);
      return interpColor(a.color, b.color, local);
    }
  }
  return stops[stops.length-1].color.replace('#','').toUpperCase();
}

// Build CSS linear-gradient from stops
function gradientCss(){
  if(stops.length===0) return 'linear-gradient(90deg,#000,#000)';
  stops.sort((a,b)=>a.pos-b.pos);
  const parts = stops.map(s => `${s.color} ${Math.round(s.pos*100)}%`);
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

// UI: render gradient bar & stops list
function renderUI(){
  // bar
  barEl.style.background = gradientCss();

  // dots
  stopDotsEl.innerHTML = '';
  stops.forEach(s=>{
    const dot = document.createElement('div');
    dot.className = 'stop-dot';
    dot.style.left = (s.pos*100)+'%';
    dot.style.background = s.color;
    stopDotsEl.appendChild(dot);
  });

  // stops list
  stopsListEl.innerHTML = '';
  stops.forEach((s, idx) => {
    const row = document.createElement('div');
    row.className = 'stop-row';
    // color SWATCH (opens persistent popover)
    const swatch = document.createElement('button');
    swatch.className = 'color-swatch';
    swatch.style.background = s.color;
    swatch.title = 'Click to edit color';
    swatch.addEventListener('click', (ev)=>{
      ev.stopPropagation();
      openColorPopover(s, swatch);
    });

    // hidden native color fallback (not shown)
    const nativeColor = document.createElement('input');
    nativeColor.type = 'color';
    nativeColor.className = 'hidden-color';
    nativeColor.value = s.color;
    nativeColor.addEventListener('input', (e)=>{
      s.color = e.target.value;
      updateAll();
    });

    // position slider
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = 0; slider.max = 100; slider.value = Math.round(s.pos*100);
    slider.addEventListener('input', (e)=>{
      s.pos = parseInt(e.target.value)/100;
      updateAll();
    });

    // pos label
    const tiny = document.createElement('div');
    tiny.className = 'tiny';
    tiny.textContent = `${Math.round(s.pos*100)}%`;

    // remove button
    const rm = document.createElement('button');
    rm.className = 'btn';
    rm.textContent = 'Remove';
    rm.addEventListener('click', ()=>{
      // if popover open for this stop, close it
      if(openPopoverRef && openPopoverRef.stopId === s.id) closeOpenPopover();
      stops = stops.filter(x=>x.id!==s.id);
      updateAll();
    });

    // move left/right quick
    const left = document.createElement('button');
    left.className = 'btn';
    left.textContent = '◀';
    left.addEventListener('click', ()=>{
      s.pos = clamp(s.pos - 0.05, 0, 1);
      updateAll();
    });

    const right = document.createElement('button');
    right.className = 'btn';
    right.textContent = '▶';
    right.addEventListener('click', ()=>{
      s.pos = clamp(s.pos + 0.05, 0, 1);
      updateAll();
    });

    // assemble
    const leftControls = document.createElement('div');
    leftControls.className = 'stop-controls';
    leftControls.style.flex = '1';
    leftControls.appendChild(swatch);
    leftControls.appendChild(slider);
    leftControls.appendChild(nativeColor);

    const actions = document.createElement('div');
    actions.className = 'stop-actions';
    actions.appendChild(left);
    actions.appendChild(right);
    actions.appendChild(rm);

    row.appendChild(leftControls);
    row.appendChild(tiny);
    row.appendChild(actions);

    stopsListEl.appendChild(row);

    // update tiny on slider input (so label shows)
    slider.addEventListener('input', ()=> tiny.textContent = `${slider.value}%`);
  });

  // if no stops, offer button hint
  if(stops.length===0){
    stopsListEl.innerHTML = '<div class="muted">No color stops yet. Click "Add stop" or use Rainbow preset.</div>';
  }
}

// Default sample gradient
function defaultStops(){
  stops = [
    { id: cryptoId(), color:'#FF0000', pos:0.0 },
    { id: cryptoId(), color:'#FFFF00', pos:0.25 },
    { id: cryptoId(), color:'#00FF00', pos:0.5 },
    { id: cryptoId(), color:'#00FFFF', pos:0.75 },
    { id: cryptoId(), color:'#8000FF', pos:1.0 }
  ];
}

// Utility id generator
function cryptoId(){ return Math.random().toString(36).slice(2,9); }

// Map text to Terraria string
function buildTerrariaString(text){
  if(!text) return '';
  const chars = Array.from(text); // preserves Unicode proper splitting
  const includeSpaces = colorSpacesCheckbox.checked;
  const visibleCharsCount = includeSpaces ? chars.length : chars.filter(c=>c!==' ').length;

  // If we want to treat each char as a position along 0..1
  let indices = [];
  if(visibleCharsCount <= 1){
    indices = chars.map(()=>0);
  } else {
    // For each character we need a progress value based on how many previous colored chars exist
    let countSoFar = 0;
    for(let i=0;i<chars.length;i++){
      if(chars[i] === ' ' && !includeSpaces){
        indices.push(null);
      } else {
        const t = countSoFar / (visibleCharsCount - 1);
        indices.push(t);
        countSoFar++;
      }
    }
  }

  // Now construct string
  let out = '';
  for(let i=0;i<chars.length;i++){
    const ch = chars[i];
    if(indices[i] === null){
      // spaces that are left uncolored - use plain space as-is
      out += ch;
    } else {
      const t = indices[i] ?? 0;
      const hex = sampleAt(t);
      // need to escape ']' or weird chars? Terraria accepts characters; keep raw
      out += `[c/${hex}:${ch}]`;
    }
  }
  return out;
}

// Update preview and output
function updateAll(){
  renderUI();

  const text = textInput.value || '';
  const terrStr = buildTerrariaString(text);
  outputEl.value = terrStr;
  // build a HTML preview: replace tags with span styled
  previewEl.innerHTML = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
    // escape special HTML in ch
    const safe = ch === ' ' ? '&nbsp;' : (ch==='<'? '&lt;' : (ch==='>'? '&gt;' : (ch==='&' ? '&amp;' : ch)));
    return `<span style="color:#${hex};">${safe}</span>`;
  });
  hexCountEl.textContent = `${Array.from(text).length} chars • ${stops.length} stops`;
}

// Add a stop at position with color
function addStop(pos=0.5, color='#FFFFFF'){
  stops.push({ id: cryptoId(), color, pos:clamp(pos,0,1) });
  updateAll();
}

// Rainbow preset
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
  stops = pieces.map(p=>({id:cryptoId(),color:p[0],pos:p[1]}));
  updateAll();
}

// Reset to simple 2-stop
function resetTwo(){
  stops = [
    {id:cryptoId(), color:'#55CDFC', pos:0},
    {id:cryptoId(), color:'#FF69B4', pos:1}
  ];
  updateAll();
}

// Copy to clipboard helpers
async function copyText(t){
  try{
    await navigator.clipboard.writeText(t);
    flashButton(copyBtn, 'Copied!');
  }catch(e){
    // fallback
    const ta = document.createElement('textarea');
    ta.value = t; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
    flashButton(copyBtn, 'Copied!');
  }
}
function flashButton(el, text){
  const original = el.textContent;
  el.textContent = text;
  setTimeout(()=> el.textContent = original, 1400);
}

// Copy HTML preview (for web use)
function copyPreviewHtml(){
  // Build simple HTML: span with colored characters
  const text = textInput.value || '';
  const terrStr = buildTerrariaString(text);
  const html = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
    const safe = ch === ' ' ? '&nbsp;' : (ch==='<'? '&lt;' : (ch==='>'? '&gt;' : (ch==='&' ? '&amp;' : ch)));
    return `<span style="color:#${hex};">${safe}</span>`;
  });
  copyText(html);
  flashButton(copyHtmlBtn, 'Copied HTML');
}

// Download text file
function downloadTxt(){
  const blob = new Blob([outputEl.value], {type:'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'terraria-gradient.txt';
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// Select all in output
function selectAllOutput(){
  outputEl.focus(); outputEl.select();
}

// Initialize events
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

// Quick initializer
resetTwo();

// Allow clicking the bar to add a stop at clicked position
barEl.addEventListener('click', (ev)=>{
  const rect = barEl.getBoundingClientRect();
  const x = ev.clientX - rect.left;
  const pos = clamp(x / rect.width, 0, 1);
  addStop(pos, '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0'));
});

// Dragging support for the stop dots (allow repositioning by dragging the dots)
let dragging = null;
stopDotsEl.addEventListener('pointerdown', (ev)=>{
  const target = ev.target;
  if(!target.classList.contains('stop-dot')) return;
  dragging = target;
  target.setPointerCapture(ev.pointerId);
  ev.preventDefault();
});
stopDotsEl.addEventListener('pointermove', (ev)=>{
  if(!dragging) return;
  const rect = barEl.getBoundingClientRect();
  const x = clamp(ev.clientX - rect.left, 0, rect.width);
  const pct = x / rect.width;
  // find which stop corresponds (match by left pos)
  // approximate by nearest stop by pos
  let nearest = null; let best = 1;
  stops.forEach(s=>{
    const d = Math.abs(s.pos - parseFloat(dragging.style.left)/100);
    if(d < best){ best = d; nearest = s; }
  });
  if(nearest){
    nearest.pos = pct;
    updateAll();
  }
});
stopDotsEl.addEventListener('pointerup', (ev)=>{
  if(!dragging) return;
  dragging.releasePointerCapture(ev.pointerId);
  dragging = null;
});

// keyboard: Ctrl+C while focus on text -> copy output
textInput.addEventListener('keydown', (e)=>{
  if(e.ctrlKey && e.key.toLowerCase() === 'c'){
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
  // If another popover is open, close it first
  if(openPopoverRef && openPopoverRef.stopId === stopObj.id) {
    // already open for this stop -> keep it
    return;
  }
  closeOpenPopover();

  // Build popover DOM
  const pop = document.createElement('div');
  pop.className = 'color-popover';
  pop.innerHTML = `
    <div style="font-weight:700;margin-bottom:6px">Edit color</div>
    <div class="row">
      <input type="color" id="pop-color-native" value="${stopObj.color}" style="width:100%;height:36px;border-radius:8px;border:none;cursor:pointer" />
    </div>
    <div class="row"><label style="width:28px">R</label><input type="range" id="pop-r" min="0" max="255" value="0" /></div>
    <div class="row"><label style="width:28px">G</label><input type="range" id="pop-g" min="0" max="255" value="0" /></div>
    <div class="row"><label style="width:28px">B</label><input type="range" id="pop-b" min="0" max="255" value="0" /></div>
    <div class="row"><input type="text" id="pop-hex" maxlength="7" /></div>
    <div class="pop-actions">
      <div style="display:flex;gap:8px;align-items:center">
        <button class="btn" id="pop-random">Random</button>
        <button class="btn" id="pop-reset">Reset</button>
      </div>
      <div>
        <button class="close-btn" id="pop-close">Close</button>
      </div>
    </div>
  `;

  document.body.appendChild(pop);

  // position popover under anchorEl
  const rect = anchorEl.getBoundingClientRect();
  const px = Math.min(window.innerWidth - 280, rect.left); // keep onscreen
  const py = rect.bottom + 8;
  pop.style.left = `${px}px`;
  pop.style.top = `${py}px`;

  // populate controls with current color
  const native = pop.querySelector('#pop-color-native');
  const rRange = pop.querySelector('#pop-r');
  const gRange = pop.querySelector('#pop-g');
  const bRange = pop.querySelector('#pop-b');
  const hexIn = pop.querySelector('#pop-hex');
  const randBtn = pop.querySelector('#pop-random');
  const resetBtn = pop.querySelector('#pop-reset');
  const closeBtn = pop.querySelector('#pop-close');

  function setFromHex(hex){
    stopObj.color = (hex[0]==='#' ? hex : '#'+hex);
    const rgb = hexToRgb(stopObj.color);
    rRange.value = rgb.r; gRange.value = rgb.g; bRange.value = rgb.b;
    hexIn.value = stopObj.color.toUpperCase();
    native.value = stopObj.color;
    updateAll();
  }
  function setFromRgb(r,g,b){
    const h = '#'+rgbToHex({r:parseInt(r),g:parseInt(g),b:parseInt(b)});
    setFromHex(h);
  }

  // initialize
  const curRgb = hexToRgb(stopObj.color);
  rRange.value = curRgb.r; gRange.value = curRgb.g; bRange.value = curRgb.b;
  hexIn.value = stopObj.color.toUpperCase();
  native.value = stopObj.color;

  // handlers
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
      // invalid, reset to current
      e.target.value = stopObj.color.toUpperCase();
    }
  });

  randBtn.addEventListener('click', ()=>{
    const h = '#'+Math.floor(Math.random()*16777215).toString(16).padStart(6,'0');
    setFromHex(h);
  });
  resetBtn.addEventListener('click', ()=>{
    setFromHex('#FFFFFF');
  });

  closeBtn.addEventListener('click', (e)=> {
    e.stopPropagation();
    closeOpenPopover();
  });

  // close when clicking outside popover
  function onDocPointerDown(ev){
    if(!pop.contains(ev.target) && ev.target !== anchorEl){
      closeOpenPopover();
    }
  }
  document.addEventListener('pointerdown', onDocPointerDown);

  // store ref so we can clean up when closing or when deleting stop
  openPopoverRef = {
    stopId: stopObj.id,
    el: pop,
    cleanup: () => document.removeEventListener('pointerdown', onDocPointerDown)
  };
}

// If user navigates or re-renders and a popover existed, we keep it unless explicitly closed.
// (renderUI replaces rows but popover is appended to body so it remains active)

// Initial render
updateAll();
