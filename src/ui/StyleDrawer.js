import { THEME_LIST, QUALITY_LIST } from '../data/themes.js';

export class StyleDrawer {
  constructor({ store, onThemeChange, onQualityChange }) {
    this.store = store;
    this.onThemeChange = onThemeChange;
    this.onQualityChange = onQualityChange;

    this.themeGrid = document.getElementById('theme-grid');
    this.qualityGrid = document.getElementById('quality-grid');
    this.inputGreeting = document.getElementById('input-greeting');
    this.inputSubtitle = document.getElementById('input-subtitle');

    this._renderThemes();
    this._renderQuality();
    this._bindInputs();

    this.store.on('change:themeId', () => this._syncActiveTheme());
    this.store.on('change:quality', () => this._syncActiveQuality());
    this.store.on('change:greeting', (val) => {
      if (this.inputGreeting && document.activeElement !== this.inputGreeting) {
        this.inputGreeting.value = val || '';
      }
    });
    this.store.on('change:subtitle', (val) => {
      if (this.inputSubtitle && document.activeElement !== this.inputSubtitle) {
        this.inputSubtitle.value = val || '';
      }
    });
  }

  _renderThemes() {
    if (!this.themeGrid) return;
    this.themeGrid.innerHTML = '';
    const activeId = this.store.get('themeId');

    THEME_LIST.forEach((theme) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `theme-card${theme.id === activeId ? ' is-active' : ''}`;
      btn.dataset.theme = theme.id;

      const swatch = document.createElement('span');
      swatch.className = 'theme-swatch';
      swatch.setAttribute('aria-hidden', 'true');
      swatch.style.background = theme.swatch;

      const title = document.createElement('strong');
      title.textContent = theme.label;

      btn.appendChild(swatch);
      btn.appendChild(title);

      btn.addEventListener('click', () => {
        this.store.set({ themeId: theme.id });
        this.onThemeChange?.(theme.id);
      });

      this.themeGrid.appendChild(btn);
    });
  }

  _renderQuality() {
    if (!this.qualityGrid) return;
    this.qualityGrid.innerHTML = '';
    const activeQuality = this.store.get('quality');

    QUALITY_LIST.forEach((q) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `quality-pill${q.id === activeQuality ? ' is-active' : ''}`;
      btn.dataset.quality = q.id;
      btn.textContent = q.label;
      btn.addEventListener('click', () => {
        this.store.set({ quality: q.id });
        this.onQualityChange?.(q.id);
      });
      this.qualityGrid.appendChild(btn);
    });
  }

  _bindInputs() {
    if (this.inputGreeting) {
      this.inputGreeting.value = this.store.get('greeting') || '';
      this.inputGreeting.addEventListener('input', () => {
        this.store.set({ greeting: this.inputGreeting.value });
      });
    }
    if (this.inputSubtitle) {
      this.inputSubtitle.value = this.store.get('subtitle') || '';
      this.inputSubtitle.addEventListener('input', () => {
        this.store.set({ subtitle: this.inputSubtitle.value });
      });
    }
  }

  _syncActiveTheme() {
    const id = this.store.get('themeId');
    this.themeGrid?.querySelectorAll('.theme-card').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.theme === id);
    });
  }

  _syncActiveQuality() {
    const q = this.store.get('quality');
    this.qualityGrid?.querySelectorAll('.quality-pill').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.quality === q);
    });
  }
}
