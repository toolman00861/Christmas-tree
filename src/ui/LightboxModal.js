/**
 * Floating 3D Polaroid Focus HUD controller (replaces old 2D modal).
 * While a 3D Polaroid flies in front of the camera, this compact glass bar
 * floats below it for live handwriting edits, ink/foil color toggle, prev/next
 * cycling, and unhooking/deleting the card.
 */
export class LightboxModal {
  constructor({ store, onFocusChanged, onPhotoCaptionUpdated, onDeletePhoto }) {
    this.store = store;
    this.onFocusChanged = onFocusChanged;
    this.onPhotoCaptionUpdated = onPhotoCaptionUpdated;
    this.onDeletePhoto = onDeletePhoto;

    this.hud = document.getElementById('photo-focus-hud');
    this.btnPrev = document.getElementById('btn-focus-prev');
    this.btnNext = document.getElementById('btn-focus-next');
    this.btnClose = document.getElementById('btn-focus-close');
    this.noteInput = document.getElementById('focus-note-input');
    this.colorBlack = document.getElementById('focus-color-black');
    this.colorGold = document.getElementById('focus-color-gold');
    this.btnDelete = document.getElementById('btn-focus-delete');

    this._bindEvents();
    this.store.on('change:photos', () => this._syncNavVisibility());
  }

  _bindEvents() {
    this.btnClose?.addEventListener('click', () => this.close());
    this.btnPrev?.addEventListener('click', () => this.step(-1));
    this.btnNext?.addEventListener('click', () => this.step(1));

    this.noteInput?.addEventListener('input', () => {
      const photo = this._getActivePhoto();
      if (!photo) return;
      photo.note = this.noteInput.value;
      this.onPhotoCaptionUpdated?.(photo);
    });

    this.noteInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.noteInput.blur();
      }
    });

    [this.colorBlack, this.colorGold].forEach((btn) => {
      btn?.addEventListener('click', () => {
        const photo = this._getActivePhoto();
        if (!photo) return;
        photo.noteColor = btn.dataset.color;
        this.syncPreview(photo);
        this.onPhotoCaptionUpdated?.(photo);
      });
    });

    this.btnDelete?.addEventListener('click', () => {
      const id = this.store.get('activeLightboxId');
      if (!id) return;
      const photos = this.store.get('photos') || [];
      const idx = photos.findIndex((p) => p.id === id);
      let nextId = null;
      if (photos.length > 1 && idx !== -1) {
        nextId = photos[(idx + 1) % photos.length].id;
      }
      this.onDeletePhoto?.(id);
      if (nextId) {
        this.open(nextId, { alignCamera: true });
      } else {
        this.close();
      }
    });
  }

  _getActivePhoto() {
    const id = this.store.get('activeLightboxId');
    return (this.store.get('photos') || []).find((p) => p.id === id) || null;
  }

  _syncNavVisibility() {
    const count = (this.store.get('photos') || []).length;
    const showNav = count > 1;
    if (this.btnPrev) this.btnPrev.hidden = !showNav;
    if (this.btnNext) this.btnNext.hidden = !showNav;
  }

  isOpen() {
    return Boolean(this.hud && !this.hud.hidden);
  }

  syncPreview(photo) {
    if (!photo) return;
    if (this.noteInput && document.activeElement !== this.noteInput) {
      this.noteInput.value = photo.note || '';
    }
    this.colorBlack?.classList.toggle('is-selected', photo.noteColor === 'black');
    this.colorGold?.classList.toggle('is-selected', photo.noteColor !== 'black');
    this._syncNavVisibility();
  }

  step(delta) {
    const photos = this.store.get('photos') || [];
    if (photos.length <= 1) return;
    const curId = this.store.get('activeLightboxId');
    const idx = photos.findIndex((p) => p.id === curId);
    if (idx === -1) return;
    const nextPhoto = photos[(idx + delta + photos.length) % photos.length];
    this.open(nextPhoto.id, { alignCamera: true });
  }

  open(photoId, { alignCamera = false } = {}) {
    const photo = (this.store.get('photos') || []).find((p) => p.id === photoId);
    if (!photo) return;
    this.store.set({ activeLightboxId: photoId });
    if (this.noteInput) this.noteInput.value = photo.note || '';
    this.syncPreview(photo);
    if (this.hud) this.hud.hidden = false;
    document.body.classList.add('is-photo-focused');
    this.onFocusChanged?.(photoId, { alignCamera });
  }

  close() {
    if (!this.isOpen() && !this.store.get('activeLightboxId')) return;
    this.store.set({ activeLightboxId: null });
    if (this.hud) this.hud.hidden = true;
    document.body.classList.remove('is-photo-focused');
    this.onFocusChanged?.(null, { alignCamera: false });
  }
}
