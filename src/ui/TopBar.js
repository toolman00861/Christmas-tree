export class TopBar {
  constructor({ store, onToggleMusic, onToggleMode }) {
    this.store = store;
    this.stageGreeting = document.getElementById('stage-greeting');
    this.stageSubtitle = document.getElementById('stage-subtitle');
    this.btnMusicToggle = document.getElementById('btn-music-toggle');
    this.btnModeToggle = document.getElementById('btn-mode-toggle');
    this.modeLabel = document.getElementById('mode-label');

    this.btnMusicToggle?.addEventListener('click', () => onToggleMusic?.());
    this.btnModeToggle?.addEventListener('click', () => onToggleMode?.());

    this._bindInlineEdit(this.stageGreeting, 'greeting', 'Merry Christmas');
    this._bindInlineEdit(this.stageSubtitle, 'subtitle', '');

    this.store.on('change:greeting', () => this.renderGreeting());
    this.store.on('change:subtitle', () => this.renderGreeting());
    this.store.on('change:mode', () => this.renderMode());

    this.renderGreeting();
    this.renderMode();
  }

  _bindInlineEdit(el, stateKey, fallback) {
    if (!el) return;
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        el.blur();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        el.textContent = this.store.get(stateKey) || fallback;
        el.blur();
      }
    });

    el.addEventListener('input', () => {
      let text = (el.textContent || '').replace(/\r?\n/g, ' ');
      if (text.length > 28) {
        text = text.slice(0, 28);
        el.textContent = text;
      }
      this.store.set({ [stateKey]: text });
    });

    el.addEventListener('blur', () => {
      const trimmed = (el.textContent || '').replace(/\r?\n/g, ' ').trim().slice(0, 28);
      const next = trimmed || fallback;
      this.store.set({ [stateKey]: next });
      this.renderGreeting();
    });
  }

  renderGreeting() {
    const g = (this.store.get('greeting') || '').trim();
    const s = (this.store.get('subtitle') || '').trim();

    if (this.stageGreeting && document.activeElement !== this.stageGreeting) {
      this.stageGreeting.textContent = g || 'Merry Christmas';
    }
    if (this.stageSubtitle && document.activeElement !== this.stageSubtitle) {
      this.stageSubtitle.textContent = s;
      this.stageSubtitle.hidden = s.length === 0;
    }
  }

  renderMode() {
    const isNebula = this.store.get('mode') === 'nebula';
    if (this.btnModeToggle) {
      this.btnModeToggle.classList.toggle('is-active', isNebula);
      this.btnModeToggle.setAttribute('aria-pressed', String(isNebula));
      const label = isNebula ? '聚合成树' : '星云散开';
      this.btnModeToggle.setAttribute('aria-label', label);
      this.btnModeToggle.title = label;
    }
  }

  setMusicPlaying(playing) {
    this.btnMusicToggle?.classList.toggle('is-playing', playing);
  }
}
