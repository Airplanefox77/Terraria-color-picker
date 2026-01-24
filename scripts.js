/* === scripts.js ===
   Modern, modular, accessible app script
   Save as `scripts.js`
*/
(() => {
  'use strict';

  const LS_KEY = 'vg.terraria.gradient.v2';

  /* ---------- tiny utils ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const debounce = (fn, t = 150) => {
    let id;
    return (...args) => { clearTimeout(id); id = setTimeout(() => fn(...args), t); };
  };

  function ensureHex(h) {
    if (!h) return '#000000';
    h = String(h).trim();
    if (!h.startsWith('#')) h = '#' + h;
    const body = h.slice(1);
    if (body.length === 3) h = '#' + body.split('').map(x => x + x).join('');
    return h.toUpperCase();
  }
  function hexToRgb(hex) {
    hex = ensureHex(hex).replace('#', '');
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return { r, g, b };
  }
  function rgbToHex({ r, g, b }) {
    return [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function interpColor(hexA, hexB, t) {
    const A = hexToRgb(hexA), B = hexToRgb(hexB);
    const r = lerp(A.r, B.r, t), g = lerp(A.g, B.g, t), b = lerp(A.b, B.b, t);
    return '#' + rgbToHex({ r, g, b });
  }

  function cryptoId() { return Math.random().toString(36).slice(2, 9); }

  /* ---------- main app ---------- */
  class GradientApp {
    constructor(root = document) {
      this.root = root;
      // DOM refs
      this.barEl = $('#bar', root);
      this.stopDotsEl = $('#stop-dots', root);
      this.stopsListEl = $('#stops-list', root);
      this.addStopBtn = $('#add-stop-btn', root);
      this.rainbowBtn = $('#rainbow-btn', root);
      this.resetBtn = $('#reset-btn', root);
      this.textInput = $('#text-input', root);
      this.outputEl = $('#output', root);
      this.previewEl = $('#preview', root);
      this.copyBtn = $('#copy-btn', root);
      this.copyHtmlBtn = $('#preview-copy', root);
      this.downloadBtn = $('#download-btn', root);
      this.selectAllBtn = $('#select-all', root);
      this.hexCountEl = $('#hex-count', root);
      this.modeEl = $('#mode', root);
      this.includeSpacesEl = $('#include-spaces', root);

      // welcome
      this.welcomeToggle = $('#welcome-toggle', root);
      this.welcomePanel = $('#welcome-panel', root);
      this.welcomeClose = $('#welcome-close', root);
      this.whatsNewToggle = $('#whats-new-toggle', root);
      this.whatsNew = $('#whats-new', root);
      this.dontShowBtn = $('#dont-show', root);

      // state
      this.stops = [];
      this.openPopover = null;
      this.draggingId = null;

      // bind methods
      this.updateAll = this.updateAll.bind(this);
      this.debouncedSave = debounce(this.saveState.bind(this), 220);

      this.init();
    }

    /* ---------- storage ---------- */
    saveState() {
      try {
        const payload = {
          stops: this.stops.map(s => ({ id: s.id, color: s.color, pos: s.pos })),
          text: this.textInput?.value || '',
          mode: this.modeEl?.value || 'linear',
          includeSpaces: this.includeSpacesEl?.checked ?? true
        };
        localStorage.setItem(LS_KEY, JSON.stringify(payload));
      } catch (e) { /* ignore */ }
    }

    loadState() {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (!raw) return;
        const obj = JSON.parse(raw);
        if (obj && Array.isArray(obj.stops)) {
          this.stops = obj.stops.map(s => ({ id: s.id || cryptoId(), color: ensureHex(s.color), pos: clamp(s.pos, 0, 1) }));
        }
        if (this.textInput && typeof obj.text === 'string') this.textInput.value = obj.text;
        if (this.modeEl && obj.mode) this.modeEl.value = obj.mode;
        if (this.includeSpacesEl && typeof obj.includeSpaces === 'boolean') this.includeSpacesEl.checked = obj.includeSpaces;
      } catch (e) { /* ignore malformed */ }
    }

    /* ---------- gradient math ---------- */
    gradientCss() {
      if (this.stops.length === 0) return 'linear-gradient(90deg,#000,#000)';
      this.stops.sort((a, b) => a.pos - b.pos);
      const parts = this.stops.map(s => `${ensureHex(s.color)} ${Math.round(s.pos * 100)}%`);
      return `linear-gradient(90deg, ${parts.join(', ')})`;
    }

    sampleAt(t) {
      if (this.stops.length === 0) return '000000';
      if (this.stops.length === 1) return ensureHex(this.stops[0].color).slice(1).toUpperCase();
      this.stops.sort((a, b) => a.pos - b.pos);
      if (t <= this.stops[0].pos) return ensureHex(this.stops[0].color).slice(1).toUpperCase();
      if (t >= this.stops[this.stops.length - 1].pos) return ensureHex(this.stops[this.stops.length - 1].color).slice(1).toUpperCase();
      for (let i = 0; i < this.stops.length - 1; i++) {
        const a = this.stops[i], b = this.stops[i + 1];
        if (t >= a.pos && t <= b.pos) {
          const local = (t - a.pos) / (b.pos - a.pos || 1);
          return interpColor(a.color, b.color, local).replace('#', '').toUpperCase();
        }
      }
      return ensureHex(this.stops[this.stops.length - 1].color).slice(1).toUpperCase();
    }

    /* ---------- UI render ---------- */
    renderUI() {
      if (this.barEl) this.barEl.style.background = this.gradientCss();

      // dots
      if (!this.stopDotsEl) this.stopDotsEl = $('#stop-dots', this.root);
      if (!this.stopsListEl) this.stopsListEl = $('#stops-list', this.root);

      this.stopDotsEl.innerHTML = '';
      this.stops.forEach(s => {
        const dot = document.createElement('button');
        dot.className = 'stop-dot';
        dot.dataset.id = s.id;
        dot.style.left = (s.pos * 100) + '%';
        dot.style.background = ensureHex(s.color);
        dot.setAttribute('title', `Color ${ensureHex(s.color)} • ${Math.round(s.pos * 100)}%`);
        dot.setAttribute('aria-label', `Color stop ${ensureHex(s.color)} at ${Math.round(s.pos * 100)} percent`);
        dot.setAttribute('tabindex', '0');
        dot.addEventListener('keydown', (e) => this.onDotKey(e));
        this.stopDotsEl.appendChild(dot);
      });

      // list rows
      this.stopsListEl.innerHTML = '';
      if (this.stops.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'muted';
        empty.textContent = 'No color stops yet. Click "Add" or use Rainbow preset.';
        this.stopsListEl.appendChild(empty);
      } else {
        this.stops.forEach(s => {
          const row = document.createElement('div');
          row.className = 'stop-row';

          const swatch = document.createElement('button');
          swatch.className = 'color-swatch';
          swatch.title = 'Click to edit color';
          swatch.style.background = ensureHex(s.color);
          swatch.addEventListener('click', (ev) => { ev.stopPropagation(); this.openColorPopover(s, swatch); });

          const slider = document.createElement('input');
          slider.type = 'range'; slider.min = 0; slider.max = 100; slider.value = Math.round(s.pos * 100);
          slider.addEventListener('input', () => { s.pos = parseInt(slider.value) / 100; tiny.textContent = `${slider.value}%`; this.updateAll(); });

          const tiny = document.createElement('div');
          tiny.className = 'tiny muted';
          tiny.style.minWidth = '48px';
          tiny.textContent = `${Math.round(s.pos * 100)}%`;

          const actions = document.createElement('div');
          actions.style.display = 'flex'; actions.style.gap = '8px';

          const leftBtn = document.createElement('button'); leftBtn.className = 'btn'; leftBtn.textContent = '◀';
          leftBtn.addEventListener('click', () => { s.pos = clamp(s.pos - 0.05, 0, 1); this.updateAll(); });

          const rightBtn = document.createElement('button'); rightBtn.className = 'btn'; rightBtn.textContent = '▶';
          rightBtn.addEventListener('click', () => { s.pos = clamp(s.pos + 0.05, 0, 1); this.updateAll(); });

          const rm = document.createElement('button'); rm.className = 'btn ghost'; rm.textContent = 'Remove';
          rm.addEventListener('click', () => {
            if (this.openPopover && this.openPopover.stopId === s.id) this.closePopover();
            this.stops = this.stops.filter(x => x.id !== s.id); this.updateAll();
          });

          actions.appendChild(leftBtn);
          actions.appendChild(rightBtn);
          actions.appendChild(rm);

          row.appendChild(swatch);
          row.appendChild(slider);
          row.appendChild(tiny);
          row.appendChild(actions);
          this.stopsListEl.appendChild(row);
        });
      }

      // wire up drag handlers after creating dots
      this.attachDotDrag();
    }

    /* ---------- terraria string build ---------- */
    buildTerrariaString(text) {
      if (!text) return '';
      const chars = Array.from(text);
      const includeSpaces = this.includeSpacesEl ? this.includeSpacesEl.checked : true;
      const visible = includeSpaces ? chars.length : chars.filter(c => c !== ' ').length;

      let indices = [];
      if (visible <= 1) {
        indices = chars.map(() => 0);
      } else {
        let count = 0;
        for (let i = 0; i < chars.length; i++) {
          if (chars[i] === ' ' && !includeSpaces) indices.push(null);
          else {
            const t = count / (visible - 1);
            indices.push(t);
            count++;
          }
        }
      }

      let out = '';
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (indices[i] === null) out += ch;
        else {
          const t = indices[i] ?? 0;
          const hex = this.sampleAt(t);
          out += `[c/${hex}:${ch}]`;
        }
      }
      return out;
    }

    /* ---------- updates ---------- */
    updateAll() {
      // render UI pieces
      this.renderUI();

      const text = this.textInput ? (this.textInput.value || '') : '';
      const terrStr = this.buildTerrariaString(text);

      if (this.outputEl) this.outputEl.value = terrStr;
      if (this.previewEl) {
        // convert to HTML spans for preview
        this.previewEl.innerHTML = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
          const safe = ch === ' ' ? '&nbsp;' : (ch === '<' ? '&lt;' : (ch === '>' ? '&gt;' : (ch === '&' ? '&amp;' : ch)));
          return `<span style="color:#${hex};">${safe}</span>`;
        });
      }
      if (this.hexCountEl) this.hexCountEl.textContent = `${Array.from(text).length} chars • ${this.stops.length} stops`;

      this.debouncedSave();
    }

    /* ---------- add / presets ---------- */
    addStop(pos = 0.5, color = '#FFFFFF') {
      this.stops.push({ id: cryptoId(), color: ensureHex(color), pos: clamp(pos, 0, 1) });
      this.updateAll();
    }

    rainbowPreset() {
      const pieces = [
        ['#FF0000', 0.00],
        ['#FF7F00', 0.15],
        ['#FFFF00', 0.33],
        ['#00FF00', 0.5],
        ['#00FFFF', 0.67],
        ['#0000FF', 0.82],
        ['#8000FF', 1.0],
      ];
      this.stops = pieces.map(p => ({ id: cryptoId(), color: ensureHex(p[0]), pos: p[1] }));
      this.updateAll();
    }

    resetTwo() {
      this.stops = [
        { id: cryptoId(), color: '#111111', pos: 0 },
        { id: cryptoId(), color: '#FFFFFF', pos: 1 }
      ];
      this.updateAll();
    }

    /* ---------- clipboard / download ---------- */
    async copyText(t, flashBtn) {
      try {
        await navigator.clipboard.writeText(t);
        this.flashButton(flashBtn || this.copyBtn, 'Copied!');
      } catch (e) {
        // fallback
        const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
        this.flashButton(flashBtn || this.copyBtn, 'Copied!');
      }
    }
    flashButton(el, text) {
      if (!el) return;
      const original = el.textContent;
      el.textContent = text;
      setTimeout(() => el.textContent = original, 1100);
    }
    copyPreviewHtml() {
      const text = this.textInput ? (this.textInput.value || '') : '';
      const terrStr = this.buildTerrariaString(text);
      const html = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
        const safe = ch === ' ' ? '&nbsp;' : (ch === '<' ? '&lt;' : (ch === '>' ? '&gt;' : (ch === '&' ? '&amp;' : ch)));
        return `<span style="color:#${hex};">${safe}</span>`;
      });
      this.copyText(html, this.copyHtmlBtn);
    }
    downloadTxt() {
      if (!this.outputEl) return;
      const blob = new Blob([this.outputEl.value], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'terraria-gradient.txt';
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }
    selectAllOutput() {
      if (!this.outputEl) return;
      this.outputEl.focus(); this.outputEl.select();
    }

    /* ---------- popover ---------- */
    closePopover() {
      if (!this.openPopover) return;
      if (this.openPopover.cleanup) this.openPopover.cleanup();
      if (this.openPopover.el && this.openPopover.el.parentNode) this.openPopover.el.parentNode.removeChild(this.openPopover.el);
      this.openPopover = null;
    }

    openColorPopover(stopObj, anchorEl) {
      if (this.openPopover && this.openPopover.stopId === stopObj.id) return;
      this.closePopover();

      const pop = document.createElement('div');
      pop.className = 'color-popover card';
      pop.innerHTML = `
        <div style="font-weight:700;margin-bottom:6px">Edit color</div>
        <div class="row"><input type="color" id="pop-color-native" value="${ensureHex(stopObj.color)}" /></div>
        <div class="row"><label style="width:36px">R</label><input type="range" id="pop-r" min="0" max="255" value="0" /></div>
        <div class="row"><label style="width:36px">G</label><input type="range" id="pop-g" min="0" max="255" value="0" /></div>
        <div class="row"><label style="width:36px">B</label><input type="range" id="pop-b" min="0" max="255" value="0" /></div>
        <div class="row"><input type="text" id="pop-hex" maxlength="7" style="flex:1;padding:8px;border-radius:8px;border:1px solid rgba(0,0,0,0.06)" /></div>
        <div class="row" style="margin-top:8px;justify-content:space-between">
          <div style="display:flex;gap:8px">
            <button class="btn" id="pop-random">Random</button>
            <button class="btn" id="pop-reset">Reset</button>
          </div>
          <div><button class="btn" id="pop-close">Close</button></div>
        </div>
      `;
      document.body.appendChild(pop);

      // position near anchor
      const rect = anchorEl.getBoundingClientRect();
      const px = clamp(rect.left + rect.width / 2 - 160, 8, window.innerWidth - 328);
      const py = clamp(rect.bottom + 8, 8, window.innerHeight - 120);
      pop.style.left = `${px}px`; pop.style.top = `${py}px`;

      // refs
      const native = pop.querySelector('#pop-color-native');
      const rRange = pop.querySelector('#pop-r');
      const gRange = pop.querySelector('#pop-g');
      const bRange = pop.querySelector('#pop-b');
      const hexIn = pop.querySelector('#pop-hex');
      const randBtn = pop.querySelector('#pop-random');
      const resetBtn = pop.querySelector('#pop-reset');
      const closeBtn = pop.querySelector('#pop-close');

      // sync functions
      const setFromHex = (hex) => {
        const fixed = ensureHex(hex);
        stopObj.color = fixed;
        const rgb = hexToRgb(fixed);
        rRange.value = rgb.r; gRange.value = rgb.g; bRange.value = rgb.b;
        hexIn.value = fixed.toUpperCase();
        native.value = fixed;
        this.updateAll();
      };
      const setFromRgb = (r, g, b) => {
        const h = '#' + rgbToHex({ r: parseInt(r), g: parseInt(g), b: parseInt(b) });
        setFromHex(h);
      };

      // initialize
      const current = hexToRgb(stopObj.color);
      rRange.value = current.r; gRange.value = current.g; bRange.value = current.b;
      hexIn.value = ensureHex(stopObj.color).toUpperCase();
      native.value = ensureHex(stopObj.color);

      // events
      native.addEventListener('input', (e) => setFromHex(e.target.value));
      rRange.addEventListener('input', () => setFromRgb(rRange.value, gRange.value, bRange.value));
      gRange.addEventListener('input', () => setFromRgb(rRange.value, gRange.value, bRange.value));
      bRange.addEventListener('input', () => setFromRgb(rRange.value, gRange.value, bRange.value));
      hexIn.addEventListener('change', (e) => {
        let v = e.target.value.trim();
        if (!v.startsWith('#')) v = '#' + v;
        if (/^#([A-Fa-f0-9]{6})$/.test(v)) setFromHex(v);
        else e.target.value = ensureHex(stopObj.color).toUpperCase();
      });
      randBtn.addEventListener('click', () => setFromHex('#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')));
      resetBtn.addEventListener('click', () => setFromHex('#FFFFFF'));
      closeBtn.addEventListener('click', (ev) => { ev.stopPropagation(); this.closePopover(); });

      const onDocPointerDown = (ev) => {
        if (!pop.contains(ev.target) && ev.target !== anchorEl) this.closePopover();
      };
      document.addEventListener('pointerdown', onDocPointerDown);

      this.openPopover = {
        stopId: stopObj.id,
        el: pop,
        cleanup: () => document.removeEventListener('pointerdown', onDocPointerDown)
      };
    }

    /* ---------- dot drag ---------- */
    attachDotDrag() {
      // detach and reattach fresh container listener to avoid duplicate handlers
      if (!this.stopDotsEl) this.stopDotsEl = $('#stop-dots', this.root);
      if (!this.stopDotsEl) return;

      this.stopDotsEl.querySelectorAll('.stop-dot').forEach(dot => {
        // remove any previous pointer handlers
        dot.onpointerdown = null;
        dot.addEventListener('pointerdown', (ev) => {
          const id = ev.currentTarget.dataset.id;
          this.draggingId = id;
          ev.preventDefault();

          const onMove = (e) => {
            if (!this.draggingId) return;
            const rect = this.barEl.getBoundingClientRect();
            const x = clamp(e.clientX - rect.left, 0, rect.width);
            const pct = clamp(x / rect.width, 0, 1);
            const s = this.stops.find(st => st.id === this.draggingId);
            if (s) { s.pos = pct; this.updateAll(); }
          };
          const onUp = () => {
            this.draggingId = null;
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
          };
          document.addEventListener('pointermove', onMove);
          document.addEventListener('pointerup', onUp);
        });
      });
    }

    onDotKey(e) {
      const dot = e.currentTarget;
      const id = dot.dataset.id;
      const s = this.stops.find(x => x.id === id);
      if (!s) return;
      switch (e.key) {
        case 'Enter':
        case ' ':
          e.preventDefault();
          this.openColorPopover(s, dot);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          s.pos = clamp(s.pos - 0.02, 0, 1); this.updateAll();
          break;
        case 'ArrowRight':
          e.preventDefault();
          s.pos = clamp(s.pos + 0.02, 0, 1); this.updateAll();
          break;
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          this.stops = this.stops.filter(x => x.id !== s.id); this.updateAll();
          break;
      }
    }

    /* ---------- welcome logic ---------- */
    toggleWelcome(force) {
      if (!this.welcomePanel || !this.welcomeToggle) return;
      const isOpen = this.welcomePanel.getAttribute('aria-hidden') === 'false';
      const next = (typeof force === 'boolean') ? force : !isOpen;
      this.welcomePanel.setAttribute('aria-hidden', String(!next));
      this.welcomeToggle.setAttribute('aria-expanded', String(next));
      if (this.whatsNew) this.whatsNew.setAttribute('aria-hidden', String(!next));
    }

    /* ---------- events wiring ---------- */
    wireEvents() {
      // controls
      this.addStopBtn?.addEventListener('click', () => this.addStop(0.5, '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')));
      this.rainbowBtn?.addEventListener('click', () => this.rainbowPreset());
      this.resetBtn?.addEventListener('click', () => this.resetTwo());
      this.textInput?.addEventListener('input', () => this.updateAll());
      this.modeEl?.addEventListener('change', () => this.updateAll());

      // clipboard / download
      this.copyBtn?.addEventListener('click', () => this.copyText(this.outputEl.value));
      this.copyHtmlBtn?.addEventListener('click', () => this.copyPreviewHtml());
      this.downloadBtn?.addEventListener('click', () => this.downloadTxt());
      this.selectAllBtn?.addEventListener('click', () => this.selectAllOutput());

      // bar click to add stop
      this.barEl?.addEventListener('click', (ev) => {
        const rect = this.barEl.getBoundingClientRect();
        const x = clamp(ev.clientX - rect.left, 0, rect.width);
        const pos = clamp(x / rect.width, 0, 1);
        this.addStop(pos, '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'));
      });

      // welcome handlers
      this.welcomeToggle?.addEventListener('click', () => this.toggleWelcome());
      this.welcomeClose?.addEventListener('click', (e) => { e.stopPropagation(); this.toggleWelcome(false); });
      this.whatsNewToggle?.addEventListener('click', (e) => {
        e.stopPropagation();
        const now = this.whatsNew.getAttribute('aria-hidden') === 'false';
        this.whatsNew.setAttribute('aria-hidden', String(now));
        // if closed, hide the entire welcome card on click (as requested)
        if (now) this.toggleWelcome(false);
      });
      this.dontShowBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleWelcome(false);
        // dismiss for session by setting a flag
        sessionStorage.setItem(LS_KEY + '.dismissed', '1');
      });

      // keyboard shortcut: copy with Ctrl/Cmd+C when focus is in text input
      this.textInput?.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
          this.copyText(this.outputEl.value);
        }
      });

      // window resize should reposition popover if open
      window.addEventListener('resize', () => {
        if (this.openPopover) this.closePopover();
      });

      // accessibility: space on bar toggles nothing but keep focus visible
      this.barEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          // add stop in center if user presses Enter/Space
          const rect = this.barEl.getBoundingClientRect();
          const pos = 0.5;
          this.addStop(pos, '#FFFFFF');
        }
      });
    }

    /* ---------- initialization ---------- */
    init() {
      this.loadState();
      if (this.stops.length === 0) this.resetTwo();
      this.wireEvents();

      // if welcome dismissed this session, keep hidden
      const dismissed = sessionStorage.getItem(LS_KEY + '.dismissed');
      if (!dismissed) this.toggleWelcome(false); else this.welcomePanel?.setAttribute('aria-hidden', 'true');

      this.updateAll();

      // expose small helpers for debugging
      window.__VG_APP__ = {
        addStop: (p, c) => this.addStop(p, c),
        resetTwo: () => this.resetTwo(),
        rainbowPreset: () => this.rainbowPreset(),
        getState: () => ({ stops: this.stops, text: this.textInput?.value })
      };
    }
  }

  // start
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new GradientApp(document.getElementById('app')));
  } else {
    new GradientApp(document.getElementById('app'));
  }
})();
