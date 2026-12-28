import { MAX_PHOTOS } from '../state/AppStore.js';
import { generateDemoPhotos } from '../data/presets.js';
import {
  compressImageElementToJpeg,
  deletePolaroid,
  fetchMyPolaroids,
  loadRemoteImage,
  updatePolaroid,
  uploadPolaroid
} from '../api/polaroidClient.js';

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(file.name));
    };
    img.src = url;
  });
}

export class PhotoDrawer {
  constructor({ store, toast, onPhotosChanged, onPhotoCaptionUpdated, onSelectPhoto }) {
    this.store = store;
    this.toast = toast;
    this.onPhotosChanged = onPhotosChanged;
    this.onPhotoCaptionUpdated = onPhotoCaptionUpdated;
    this.onSelectPhoto = onSelectPhoto;

    this.drawerPhotoCount = document.getElementById('drawer-photo-count');
    this.photoList = document.getElementById('photo-list');
    this.photoDropzone = document.getElementById('photo-dropzone');
    this.inputPhotoFiles = document.getElementById('input-photo-files');
    this.btnResetDemos = document.getElementById('btn-reset-demos');

    this._captionSyncTimers = new Map();
    this._bindEvents();
    this.store.on('change:photos', () => this.render());
  }

  _bindEvents() {
    this.photoDropzone?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.inputPhotoFiles?.click();
      }
    });

    this.inputPhotoFiles?.addEventListener('change', (e) => {
      this.handleFiles(e.target.files);
      this.inputPhotoFiles.value = '';
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      this.photoDropzone?.addEventListener(evt, (e) => {
        e.preventDefault();
        this.photoDropzone.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach((evt) => {
      this.photoDropzone?.addEventListener(evt, (e) => {
        e.preventDefault();
        this.photoDropzone.classList.remove('is-dragover');
      });
    });

    this.photoDropzone?.addEventListener('drop', (e) => {
      this.handleFiles(e.dataTransfer?.files);
    });

    this.btnResetDemos?.addEventListener('click', () => {
      const prev = this.store.get('photos') || [];
      const remoteIds = prev.filter((p) => !p.isDemo && p.remoteId).map((p) => p.remoteId);
      this.loadDemos();
      this.toast?.show('已重置');
      if (remoteIds.length) {
        Promise.allSettled(remoteIds.map((id) => deletePolaroid(id))).catch(() => {});
      }
    });
  }

  loadDemos() {
    const prev = this.store.get('photos') || [];
    for (const p of prev) {
      if (!p.isDemo && p.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(p.previewUrl);
      }
    }
    const demos = generateDemoPhotos();
    this.store.set({ photos: demos, hasUserPhotos: false });
    this.onPhotosChanged?.(demos, false);
  }

  async hydratePersistedPhotos() {
    try {
      const items = await fetchMyPolaroids();
      if (!items.length) return false;

      // If user already uploaded photos before hydration finished, keep their active session
      if (this.store.get('hasUserPhotos')) return false;

      const loaded = [];
      for (const item of items.slice(0, MAX_PHOTOS)) {
        try {
          const img = await loadRemoteImage(item.imageUrl);
          loaded.push({
            id: item.id,
            remoteId: item.id,
            image: img,
            previewUrl: item.imageUrl,
            note: item.note || '',
            noteColor: item.noteColor === 'black' ? 'black' : 'gold',
            isDemo: false
          });
        } catch {
          // Skip broken/deleted remote image gracefully
        }
      }

      if (!loaded.length || this.store.get('hasUserPhotos')) return false;

      this.store.set({ photos: loaded, hasUserPhotos: true });
      this.onPhotosChanged?.(loaded, false);
      return true;
    } catch (err) {
      console.warn('Failed to load persisted Polaroids:', err);
      return false;
    }
  }

  scheduleCaptionSync(photo) {
    if (!photo || photo.isDemo) return;
    if (!photo.remoteId) {
      photo._pendingCaptionSync = true;
      return;
    }
    const key = photo.remoteId;
    const prevTimer = this._captionSyncTimers.get(key);
    if (prevTimer) window.clearTimeout(prevTimer);

    const timer = window.setTimeout(() => {
      this._captionSyncTimers.delete(key);
      updatePolaroid(key, {
        note: photo.note || '',
        noteColor: photo.noteColor === 'black' ? 'black' : 'gold'
      }).catch((err) => {
        console.warn('Failed to sync Polaroid caption:', err);
      });
    }, 500);

    this._captionSyncTimers.set(key, timer);
  }

  async _persistPhotoInBackground(photo) {
    try {
      const { imageBase64, mimeType } = await compressImageElementToJpeg(photo.image);
      const saved = await uploadPolaroid({
        imageBase64,
        mimeType,
        note: photo.note || '',
        noteColor: photo.noteColor === 'black' ? 'black' : 'gold'
      });

      // If the user already deleted this photo while uploading, clean up remote immediately
      const stillPresent = (this.store.get('photos') || []).some((p) => p.id === photo.id);
      if (!stillPresent) {
        if (saved?.id) deletePolaroid(saved.id).catch(() => {});
        return;
      }

      photo.remoteId = saved.id;
      if (photo._pendingCaptionSync) {
        photo._pendingCaptionSync = false;
        this.scheduleCaptionSync(photo);
      }
    } catch (err) {
      console.warn('Failed to persist Polaroid:', err);
      this.toast?.show('云端保存失败，仅本次浏览有效');
    }
  }

  async handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) {
      this.toast?.show('仅支持图片格式');
      return;
    }

    let current = [...(this.store.get('photos') || [])];
    let hasUserPhotos = this.store.get('hasUserPhotos');

    if (!hasUserPhotos) {
      current = [];
      hasUserPhotos = true;
    }

    const remaining = MAX_PHOTOS - current.length;
    if (remaining <= 0) {
      this.toast?.show(`上限 ${MAX_PHOTOS} 张`);
      return;
    }

    const batch = files.slice(0, remaining);
    const newlyAdded = [];
    for (const file of batch) {
      try {
        const { img, url } = await loadImageFile(file);
        const photo = {
          id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          remoteId: null,
          image: img,
          previewUrl: url,
          note: '',
          noteColor: 'gold',
          isDemo: false
        };
        current.push(photo);
        newlyAdded.push(photo);
      } catch {
        this.toast?.show(`读取失败：${file.name}`);
      }
    }

    if (newlyAdded.length > 0) {
      this.store.set({ photos: current, hasUserPhotos });
      this.onPhotosChanged?.(current, true);
      this.toast?.show(`已添加 ${newlyAdded.length} 张`);

      // Persist uploaded Polaroids to CloudBase in the background
      for (const photo of newlyAdded) {
        this._persistPhotoInBackground(photo);
      }
    }
  }

  removePhoto(photoId) {
    const current = [...(this.store.get('photos') || [])];
    const idx = current.findIndex((p) => p.id === photoId);
    if (idx === -1) return;
    const [removed] = current.splice(idx, 1);
    if (removed && !removed.isDemo && removed.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(removed.previewUrl);
    }
    this.store.set({ photos: current });
    this.onPhotosChanged?.(current, false);

    if (removed?.remoteId) {
      const prevTimer = this._captionSyncTimers.get(removed.remoteId);
      if (prevTimer) {
        window.clearTimeout(prevTimer);
        this._captionSyncTimers.delete(removed.remoteId);
      }
      deletePolaroid(removed.remoteId).catch((err) => {
        console.warn('Failed to delete persisted Polaroid:', err);
      });
    }
  }

  render() {
    const photos = this.store.get('photos') || [];
    if (this.drawerPhotoCount) this.drawerPhotoCount.textContent = String(photos.length);
    if (!this.photoList) return;

    this.photoList.innerHTML = '';
    if (photos.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'photo-empty';
      empty.textContent = '暂无相片';
      this.photoList.appendChild(empty);
      return;
    }

    photos.forEach((photo) => {
      const li = document.createElement('li');
      li.className = 'photo-item';

      const thumbWrap = document.createElement('button');
      thumbWrap.type = 'button';
      thumbWrap.className = 'photo-thumb-wrap photo-thumb-btn';
      thumbWrap.setAttribute('aria-label', '查看相片');
      const img = document.createElement('img');
      img.src = photo.previewUrl;
      img.alt = photo.note || '相片';
      thumbWrap.appendChild(img);
      thumbWrap.addEventListener('click', () => {
        this.onSelectPhoto?.(photo.id);
      });

      const main = document.createElement('div');
      main.className = 'photo-item-main';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'photo-note-input';
      input.maxLength = 24;
      input.value = photo.note || '';
      input.placeholder = '手写备注';
      input.addEventListener('input', () => {
        photo.note = input.value;
        this.onPhotoCaptionUpdated?.(photo);
      });

      const actions = document.createElement('div');
      actions.className = 'photo-item-actions';

      const switchWrap = document.createElement('div');
      switchWrap.className = 'color-switch';

      const mkPill = (color, label) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `color-pill${photo.noteColor === color ? ' is-selected' : ''}`;
        btn.innerHTML = `<span class="dot dot-${color}"></span>${label}`;
        btn.addEventListener('click', () => {
          photo.noteColor = color;
          switchWrap.querySelectorAll('.color-pill').forEach((p) => p.classList.remove('is-selected'));
          btn.classList.add('is-selected');
          this.onPhotoCaptionUpdated?.(photo);
        });
        return btn;
      };

      switchWrap.appendChild(mkPill('black', '墨黑'));
      switchWrap.appendChild(mkPill('gold', '烫金'));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-delete-btn';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => this.removePhoto(photo.id));

      actions.appendChild(switchWrap);
      actions.appendChild(delBtn);

      main.appendChild(input);
      main.appendChild(actions);

      li.appendChild(thumbWrap);
      li.appendChild(main);
      this.photoList.appendChild(li);
    });
  }
}
