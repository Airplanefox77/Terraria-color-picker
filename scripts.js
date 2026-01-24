/* ==========================================================================
   scripts.js — Polished interaction layer
   - One-time welcome overlay per page load (no persistent storage)
   - Gradient editor: add/drag/remove stops, color popover edits
   - Accessibility: keyboard + visible focus states
   - Persistence for gradient & text via localStorage
   - Defensive DOM guards and modular structure
   ========================================================================== */

(() => {
  'use strict';

  // LocalStorage key (for gradient state only — welcome is shown per page load)
  const LS_KEY = 'vg.terraria.gradient.v3';

  /* -------------------------
     Tiny helpers
     ------------------------- */
  const $ = (sel, root = document) => (root || document).querySelector(sel);
  const $$ = (sel, root = document) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const debounce = (fn, wait = 180) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
  };

  function ensureHex(h) {
    if (!h) return '#000000';
    h = String(h).trim();
    if (!h.startsWith('#')) h = '#' + h;
    const body = h.slice(1);
    if (body.length === 3) h = '#' + body.split('').map(ch => ch + ch).join('');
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

  /* -------------------------
     App
     ------------------------- */
  class GradientApp {
    constructor(rootEl) {
      this.root = rootEl;
      // DOM refs (defensive)
      this.barEl = $('#bar', this.root);
      this.barGradientEl = $('#bar-gradient', this.root) || null;
      this.stopDotsEl = $('#stop-dots', this.root);
      this.stopsListEl = $('#stops-list', this.root);
      this.addStopBtn = $('#add-stop-btn', this.root);
      this.rainbowBtn = $('#rainbow-btn', this.root);
      this.resetBtn = $('#reset-btn', this.root);
      this.textInput = $('#text-input', this.root);
      this.outputEl = $('#output', this.root);
      this.previewEl = $('#preview', this.root);
      this.copyBtn = $('#copy-btn', this.root);
      this.copyHtmlBtn = $('#preview-copy', this.root);
      this.downloadBtn = $('#download-btn', this.root);
      this.selectAllBtn = $('#select-all', this.root);
      this.hexCountEl = $('#hex-count', this.root);
      this.modeEl = $('#mode', this.root);
      this.includeSpacesEl = $('#include-spaces', this.root);

      // welcome overlay elements
      this.welcomeOverlay = $('#welcome-overlay');
      this.welcomeCard = $('#welcome-card');
      this.welcomeBackdrop = $('#welcome-backdrop');
      this.welcomeMin = $('#welcome-min');
      this.welcomeExpanded = $('#welcome-expanded');
      this.welcomeToggle = $('#welcome-toggle');
      this.welcomeCloseBtn = $('#welcome-close');
      this.welcomeDoneBtn = $('#welcome-done');

      // state
      this.stops = [];
      this.openPopover = null;
      this.draggingId = null;

      // performance helpers
      this.debouncedSave = debounce(this.saveState.bind(this), 220);

      // init
      this._bindEventsEarly();
      this.loadState();
      if (this.stops.length === 0) this.resetTwo();
      this.updateAll();
      this._finishInit();
    }

    /* -------------------------
       Persistence (gradient + settings)
       ------------------------- */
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

    /* -------------------------
       Gradient math & CSS
       ------------------------- */
    gradientCss() {
      if (!this.stops || this.stops.length === 0) return 'linear-gradient(90deg,#000,#000)';
      this.stops.sort((a, b) => a.pos - b.pos);
      const parts = this.stops.map(s => `${ensureHex(s.color)} ${Math.round(s.pos * 100)}%`);
      return `linear-gradient(90deg, ${parts.join(', ')})`;
    }

    sampleAt(t) {
      if (!this.stops || this.stops.length === 0) return '000000';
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

    /* -------------------------
       UI render
       ------------------------- */
    renderUI() {
      // bar background
      if (this.barGradientEl) {
        this.barGradientEl.style.background = this.gradientCss();
      } else if (this.barEl) {
        this.barEl.style.background = this.gradientCss();
      }

      // dots
      if (!this.stopDotsEl) this.stopDotsEl = $('#stop-dots', this.root);
      if (!this.stopDotsEl || !this.stopsListEl) return;

      // remove existing nodes for a simple re-render
      this.stopDotsEl.innerHTML = '';
      this.stops.forEach(s => {
        const dot = document.createElement('button');
        dot.className = 'stop-dot';
        dot.dataset.id = s.id;
        dot.style.left = (s.pos * 100) + '%';
        dot.style.background = ensureHex(s.color);
        dot.setAttribute('title', `${ensureHex(s.color)} — ${Math.round(s.pos * 100)}%`);
        dot.setAttribute('aria-label', `Color stop ${ensureHex(s.color)} at ${Math.round(s.pos * 100)} percent`);
        dot.setAttribute('tabindex', '0');
        dot.addEventListener('keydown', e => this.onDotKey(e));
        this.stopDotsEl.appendChild(dot);
      });

      // stops list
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

          // swatch
          const sw = document.createElement('button');
          sw.className = 'color-swatch';
          sw.style.background = ensureHex(s.color);
          sw.title = 'Click to edit color';
          sw.addEventListener('click', ev => { ev.stopPropagation(); this.openColorPopover(s, sw); });

          // slider
          const slider = document.createElement('input');
          slider.type = 'range'; slider.min = 0; slider.max = 100; slider.value = Math.round(s.pos * 100);
          slider.addEventListener('input', () => {
            s.pos = parseInt(slider.value) / 100;
            tiny.textContent = `${slider.value}%`;
            this.updateAll();
          });

          const tiny = document.createElement('div');
          tiny.className = 'tiny muted';
          tiny.textContent = `${Math.round(s.pos * 100)}%`;

          // actions
          const actions = document.createElement('div');
          actions.style.display = 'flex'; actions.style.gap = '8px';

          const leftBtn = document.createElement('button'); leftBtn.className = 'btn'; leftBtn.textContent = '◀';
          leftBtn.addEventListener('click', () => { s.pos = clamp(s.pos - 0.05, 0, 1); this.updateAll(); });

          const rightBtn = document.createElement('button'); rightBtn.className = 'btn'; rightBtn.textContent = '▶';
          rightBtn.addEventListener('click', () => { s.pos = clamp(s.pos + 0.05, 0, 1); this.updateAll(); });

          const rm = document.createElement('button'); rm.className = 'btn ghost'; rm.textContent = 'Remove';
          rm.addEventListener('click', () => {
            if (this.openPopover && this.openPopover.stopId === s.id) this.closePopover();
            this.stops = this.stops.filter(x => x.id !== s.id);
            this.updateAll();
          });

          actions.appendChild(leftBtn); actions.appendChild(rightBtn); actions.appendChild(rm);

          row.appendChild(sw);
          row.appendChild(slider);
          row.appendChild(tiny);
          row.appendChild(actions);
          this.stopsListEl.appendChild(row);
        });
      }

      // attach dot dragging handlers
      this.attachDotDrag();
    }

    /* -------------------------
       Build Terraria output & preview
       ------------------------- */
    buildTerrariaString(text) {
      if (!text) return '';
      const chars = Array.from(text);
      const includeSpaces = this.includeSpacesEl ? this.includeSpacesEl.checked : true;
      const visibleChars = includeSpaces ? chars.length : chars.filter(c => c !== ' ').length;

      let indices = [];
      if (visibleChars <= 1) {
        indices = chars.map(() => 0);
      } else {
        let count = 0;
        for (let i = 0; i < chars.length; i++) {
          if (chars[i] === ' ' && !includeSpaces) indices.push(null);
          else {
            const t = count / (visibleChars - 1);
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

    /* -------------------------
       Update pipeline
       ------------------------- */
    updateAll() {
      this.renderUI();

      const text = this.textInput ? (this.textInput.value || '') : '';
      const terrStr = this.buildTerrariaString(text);
      if (this.outputEl) this.outputEl.value = terrStr;

      if (this.previewEl) {
        this.previewEl.innerHTML = terrStr.replace(/\[c\/([A-Fa-f0-9]{6}):([\s\S])\]/g, (m, hex, ch) => {
          const safe = ch === ' ' ? '&nbsp;' : (ch === '<' ? '&lt;' : (ch === '>' ? '&gt;' : (ch === '&' ? '&amp;' : ch)));
          return `<span style="color:#${hex};">${safe}</span>`;
        });
      }

      if (this.hexCountEl) this.hexCountEl.textContent = `${Array.from(text).length} chars • ${this.stops.length} stops`;

      // persist (debounced)
      this.debouncedSave();
    }

    /* -------------------------
       Presets & convenience
       ------------------------- */
    addStop(pos = 0.5, color = '#FFFFFF') {
      this.stops.push({ id: cryptoId(), color: ensureHex(color), pos: clamp(pos, 0, 1) });
      this.updateAll();
    }

    rainbowPreset() {
      const pieces = [
        ['#FF0000', 0.0],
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

    /* -------------------------
       Clipboard, download, helpers
       ------------------------- */
    async copyText(t, btn) {
      try {
        await navigator.clipboard.writeText(t);
        this.flashButton(btn || this.copyBtn, 'Copied!');
      } catch (e) {
        const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
        this.flashButton(btn || this.copyBtn, 'Copied!');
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

    /* -------------------------
       Popover color editor
       ------------------------- */
    closePopover() {
      if (!this.openPopover) return;
      if (this.openPopover.cleanup) this.openPopover.cleanup();
      if (this.openPopover.el && this.openPopover.el.parentNode) this.openPopover.el.parentNode.removeChild(this.openPopover.el);
      this.openPopover = null;
    }

    openColorPopover(stopObj, anchorEl) {
      if (!stopObj || !anchorEl) return;
      if (this.openPopover && this.openPopover.stopId === stopObj.id) return; // already open for same stop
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

      // position
      const rect = anchorEl.getBoundingClientRect();
      const px = clamp(rect.left + rect.width / 2 - 170, 8, window.innerWidth - 348);
      const py = clamp(rect.bottom + 8, 8, window.innerHeight - 140);
      pop.style.left = `${px}px`; pop.style.top = `${py}px`;

      const native = pop.querySelector('#pop-color-native');
      const rRange = pop.querySelector('#pop-r');
      const gRange = pop.querySelector('#pop-g');
      const bRange = pop.querySelector('#pop-b');
      const hexIn = pop.querySelector('#pop-hex');
      const randBtn = pop.querySelector('#pop-random');
      const resetBtn = pop.querySelector('#pop-reset');
      const closeBtn = pop.querySelector('#pop-close');

      function setFromHex(hex) {
        const fixed = ensureHex(hex);
        stopObj.color = fixed;
        const rgb = hexToRgb(fixed);
        rRange.value = rgb.r; gRange.value = rgb.g; bRange.value = rgb.b;
        hexIn.value = fixed.toUpperCase();
        native.value = fixed;
        this.updateAll();
      }
      // bind with correct this
      const boundSetFromHex = setFromHex.bind(this);
      function setFromRgb(r, g, b) {
        const h = '#' + rgbToHex({ r: parseInt(r), g: parseInt(g), b: parseInt(b) });
        boundSetFromHex(h);
      }

      // init values
      const cur = hexToRgb(stopObj.color);
      rRange.value = cur.r; gRange.value = cur.g; bRange.value = cur.b;
      hexIn.value = ensureHex(stopObj.color).toUpperCase();
      native.value = ensureHex(stopObj.color);

      // listeners
      const onNative = (e) => boundSetFromHex(e.target.value);
      const onR = () => setFromRgb(rRange.value, gRange.value, bRange.value);
      const onG = () => setFromRgb(rRange.value, gRange.value, bRange.value);
      const onB = () => setFromRgb(rRange.value, gRange.value, bRange.value);
      const onHexChange = (e) => {
        let v = e.target.value.trim();
        if (!v.startsWith('#')) v = '#' + v;
        if (/^#([A-Fa-f0-9]{6})$/.test(v)) boundSetFromHex(v);
        else e.target.value = ensureHex(stopObj.color).toUpperCase();
      };

      native.addEventListener('input', onNative);
      rRange.addEventListener('input', onR);
      gRange.addEventListener('input', onG);
      bRange.addEventListener('input', onB);
      hexIn.addEventListener('change', onHexChange);

      randBtn.addEventListener('click', () => boundSetFromHex('#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')));
      resetBtn.addEventListener('click', () => boundSetFromHex('#FFFFFF'));
      closeBtn.addEventListener('click', (ev) => { ev.stopPropagation(); this.closePopover(); });

      const onDocPointer = (ev) => {
        if (!pop.contains(ev.target) && ev.target !== anchorEl) this.closePopover();
      };
      document.addEventListener('pointerdown', onDocPointer);

      this.openPopover = {
        stopId: stopObj.id,
        el: pop,
        cleanup: () => document.removeEventListener('pointerdown', onDocPointer)
      };
    }

    /* -------------------------
       Dot dragging (pointer/mouse/touch)
       ------------------------- */
    attachDotDrag() {
      if (!this.stopDotsEl) return;
      // fresh query of dots
      const dots = $$('.stop-dot', this.stopDotsEl);
      dots.forEach(dot => {
        // clear existing handlers to prevent duplicates
        dot.onpointerdown = null;
        dot.addEventListener('pointerdown', (ev) => {
          ev.preventDefault();
          const id = ev.currentTarget.dataset.id;
          this.draggingId = id;

          const onMove = (e) => {
            if (!this.draggingId) return;
            if (!this.barEl) return;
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

    /* -------------------------
       Welcome overlay flow (per page load)
       - small card (click) -> expanded (shows what's new) -> dismiss
       - when overlay visible: background should be inert (aria-hidden on app)
       ------------------------- */
    showWelcome() {
      if (!this.welcomeOverlay || !this.welcomeCard) return;
      // ensure visible
      this.welcomeOverlay.classList.remove('hidden');
      this.welcomeOverlay.setAttribute('aria-hidden', 'false');
      if (this.root) this.root.setAttribute('aria-hidden', 'true'); // mark main as inert to assistive tech
      // start in collapsed state
      this.welcomeCard.classList.remove('expanded');
      if (this.welcomeMin) this.welcomeMin.setAttribute('aria-hidden', 'false');
      if (this.welcomeExpanded) this.welcomeExpanded.setAttribute('aria-hidden', 'true');

      // collapse -> expand on click of card
      const onCardClick = (ev) => {
        if (this.welcomeCard.classList.contains('expanded')) return;
        ev.stopPropagation();
        this.welcomeCard.classList.add('expanded');
        if (this.welcomeMin) this.welcomeMin.setAttribute('aria-hidden', 'true');
        if (this.welcomeExpanded) this.welcomeExpanded.setAttribute('aria-hidden', 'false');
        // award focus to close button
        setTimeout(() => {
          this.welcomeCloseBtn?.focus();
        }, 160);
      };
      // allow clicking the small min card to expand
      this.welcomeCard.addEventListener('click', onCardClick, { once: true });

      // close handlers: backdrop click, close button, done
      const closeFlow = () => {
        if (!this.welcomeOverlay) return;
        this.welcomeOverlay.classList.add('hidden');
        this.welcomeOverlay.setAttribute('aria-hidden', 'true');
        if (this.root) this.root.setAttribute('aria-hidden', 'false');
        // remove event listeners attached below
        this.welcomeBackdrop?.removeEventListener('click', onBackdropClick);
        this.welcomeCloseBtn?.removeEventListener('click', onCloseClick);
        this.welcomeDoneBtn?.removeEventListener('click', onDoneClick);
      };

      const onBackdropClick = () => {
        // if it's in expanded state we dismiss; if not expanded, expand first
        if (this.welcomeCard.classList.contains('expanded')) closeFlow();
        else {
          this.welcomeCard.dispatchEvent(new MouseEvent('click'));
          // then close on next backdrop click
        }
      };
      const onCloseClick = (ev) => { ev.stopPropagation(); closeFlow(); };
      const onDoneClick = (ev) => { ev.stopPropagation(); closeFlow(); };

      this.welcomeBackdrop?.addEventListener('click', onBackdropClick);
      this.welcomeCloseBtn?.addEventListener('click', onCloseClick);
      this.welcomeDoneBtn?.addEventListener('click', onDoneClick);

      // also wire the top-right "Welcome" toggle to focus the card (open collapsed)
      this.welcomeToggle?.addEventListener('click', (e) => {
        e.preventDefault();
        if (this.welcomeOverlay.classList.contains('hidden')) {
          this.showWelcome(); // show again if hidden
        } else {
          this.welcomeCard?.focus();
        }
      });
    }

    /* -------------------------
       Early event binding (non-dependent elements)
       ------------------------- */
    _bindEventsEarly() {
      // nothing heavy here; just keep placeholder if needed
      // attach copy via keyboard in the text input (Ctrl/Cmd+C)
      document.addEventListener('keydown', (e) => {
        // if user presses escape and welcome overlay visible, dismiss overlay
        if (e.key === 'Escape') {
          if (this.welcomeOverlay && this.welcomeOverlay.getAttribute('aria-hidden') === 'false') {
            // close quickly
            this.welcomeOverlay.classList.add('hidden');
            this.welcomeOverlay.setAttribute('aria-hidden', 'true');
            if (this.root) this.root.setAttribute('aria-hidden', 'false');
          } else {
            // if popover open, close it
            this.closePopover();
          }
        }
      });
    }

    /* -------------------------
       Wire all UI events (main)
       ------------------------- */
    _finishInit() {
      // controls
      this.addStopBtn?.addEventListener('click', () => this.addStop(0.5, '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')));
      this.rainbowBtn?.addEventListener('click', () => this.rainbowPreset());
      this.resetBtn?.addEventListener('click', () => this.resetTwo());
      this.textInput?.addEventListener('input', () => this.updateAll());
      this.modeEl?.addEventListener('change', () => this.updateAll());
      this.includeSpacesEl?.addEventListener('change', () => this.updateAll());

      // copy/download/select
      this.copyBtn?.addEventListener('click', () => this.copyText(this.outputEl.value));
      this.copyHtmlBtn?.addEventListener('click', () => this.copyPreviewHtml());
      this.downloadBtn?.addEventListener('click', () => this.downloadTxt());
      this.selectAllBtn?.addEventListener('click', () => this.selectAllOutput());

      // bar click -> add stop
      this.barEl?.addEventListener('click', (ev) => {
        const rect = this.barEl.getBoundingClientRect();
        const x = clamp(ev.clientX - rect.left, 0, rect.width);
        const pos = clamp(x / rect.width, 0, 1);
        this.addStop(pos, '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'));
      });

      // keyboard from bar (Enter/Space adds in center)
      this.barEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.addStop(0.5, '#FFFFFF');
        }
      });

      // welcome flow: show immediately on load
      if (this.welcomeOverlay && this.welcomeCard) {
        // initially visible (per page load)
        this.showWelcome();
      }

      // window resize repositions the popover if open (simple close)
      window.addEventListener('resize', () => { if (this.openPopover) this.closePopover(); });

      // initial render
      this.updateAll();

      // expose minimal helpers for debugging in console
      window.__VG_APP__ = {
        addStop: (p, c) => this.addStop(p, c),
        resetTwo: () => this.resetTwo(),
        rainbowPreset: () => this.rainbowPreset(),
        getState: () => ({ stops: this.stops, text: this.textInput?.value || '' })
      };
    }
  }

  // initialize on DOM ready
  function boot() {
    const root = document.getElementById('app') || document.body;
    new GradientApp(root);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

