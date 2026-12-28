import './styles/main.css';
import { AppStore } from './state/AppStore.js';
import { GALAXY_THEMES, applyThemeCssVars } from './data/themes.js';
import { StageEngine } from './scene/StageEngine.js';
import { ChristmasAudioEngine } from './audio/ChristmasAudioEngine.js';
import { VideoChoreographer } from './video/VideoChoreographer.js';
import { Toast } from './ui/Toast.js';
import { TopBar } from './ui/TopBar.js';
import { BottomDock } from './ui/BottomDock.js';
import { PhotoDrawer } from './ui/PhotoDrawer.js';
import { MusicDrawer } from './ui/MusicDrawer.js';
import { StyleDrawer } from './ui/StyleDrawer.js';
import { LightboxModal } from './ui/LightboxModal.js';
import { RecordModal } from './ui/RecordModal.js';

const store = new AppStore({
  themeId: 'classicEmerald',
  quality: 'standard',
  mode: 'tree',
  greeting: 'Merry Christmas',
  subtitle: '愿你岁岁常欢愉',
  aspect: '9:16'
});

const toast = new Toast(document.getElementById('toast-container'));
const audioEngine = new ChristmasAudioEngine();
audioEngine.preloadDefaultTrack();

const stageCanvas = document.getElementById('stage-canvas');
const compositorPreviewCanvas = document.getElementById('compositor-preview-canvas');

let lightboxModal = null;
let photoDrawer = null;
let topBar = null;
let musicDrawer = null;
let bottomDock = null;
let recordModal = null;

const stageEngine = new StageEngine(stageCanvas, {
  themeId: store.get('themeId'),
  qualityId: store.get('quality'),
  onPhotoClick: (photoId) => {
    bottomDock?.closeAllDrawers();
    lightboxModal?.open(photoId, { alignCamera: false });
  },
  onBackgroundClick: () => {
    lightboxModal?.close();
  }
});

const choreographer = new VideoChoreographer(stageEngine, audioEngine, compositorPreviewCanvas);

applyThemeCssVars(GALAXY_THEMES[store.get('themeId')]);

topBar = new TopBar({
  store,
  onToggleMusic: () => musicDrawer?.togglePlayback(),
  onToggleMode: () => {
    lightboxModal?.close();
    const nextMode = store.get('mode') === 'nebula' ? 'tree' : 'nebula';
    store.set({ mode: nextMode });
    stageEngine.setMode(nextMode);
  }
});

musicDrawer = new MusicDrawer({
  audioEngine,
  toast,
  onPlaybackStateChanged: (playing) => topBar.setMusicPlaying(playing)
});

function syncPolaroidCaption(photo) {
  stageEngine.updatePhotoCaption(photo);
  const text = (photo?.note || '').trim();
  if (text && document.fonts?.load) {
    document.fonts.load('400 48px "LXGW WenKai Lite"', text).then(() => {
      if ((photo.note || '').trim() === text) {
        stageEngine.updatePhotoCaption(photo);
      }
    });
  }
}

photoDrawer = new PhotoDrawer({
  store,
  toast,
  onPhotosChanged: (photos, animateNew) => {
    stageEngine.syncPhotos(photos, animateNew);
  },
  onPhotoCaptionUpdated: (photo) => {
    syncPolaroidCaption(photo);
    photoDrawer.scheduleCaptionSync(photo);
    if (store.get('activeLightboxId') === photo.id) {
      lightboxModal?.syncPreview(photo);
    }
  },
  onSelectPhoto: (photoId) => {
    bottomDock?.closeAllDrawers();
    lightboxModal?.open(photoId, { alignCamera: true });
  }
});

lightboxModal = new LightboxModal({
  store,
  onFocusChanged: (photoId, opts) => {
    stageEngine.focusPhoto(photoId, opts);
  },
  onPhotoCaptionUpdated: (photo) => {
    syncPolaroidCaption(photo);
    photoDrawer.scheduleCaptionSync(photo);
    photoDrawer.render();
  },
  onDeletePhoto: (photoId) => {
    photoDrawer.removePhoto(photoId);
  }
});

new StyleDrawer({
  store,
  onThemeChange: (themeId) => {
    applyThemeCssVars(GALAXY_THEMES[themeId]);
    stageEngine.setTheme(themeId);
  },
  onQualityChange: (qualityId) => {
    stageEngine.setQuality(qualityId);
  }
});

recordModal = new RecordModal({
  store,
  choreographer,
  audioEngine,
  toast,
  onBeforeChoreography: () => {
    lightboxModal?.close();
  },
  onAfterChoreography: () => {
    musicDrawer.syncUi();
  }
});

bottomDock = new BottomDock({
  store,
  onOpenRecord: () => {
    lightboxModal?.close();
    recordModal.openRecordModal();
  }
});

// Close 3D photo focus automatically if user opens any bottom drawer
store.on('change:openDrawerId', (drawerId) => {
  if (drawerId && lightboxModal?.isOpen()) {
    lightboxModal.close();
  }
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  const el = document.activeElement;
  const isTyping =
    el?.tagName === 'INPUT' ||
    el?.tagName === 'TEXTAREA' ||
    el?.isContentEditable;

  if (e.key === 'Escape') {
    if (isTyping) {
      el.blur();
      return;
    }
    if (lightboxModal.isOpen()) lightboxModal.close();
    else if (recordModal.isRecordOpen()) recordModal.closeRecordModal();
    else if (recordModal.isExportOpen()) recordModal.closeExportModal();
    else if (store.get('openDrawerId')) bottomDock.closeAllDrawers();
    return;
  }

  if (isTyping) return;

  if (lightboxModal.isOpen()) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      lightboxModal.step(-1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      lightboxModal.step(1);
      return;
    }
  }

  if (e.key === 'x' || e.key === 'X') {
    lightboxModal.close();
    const nextMode = store.get('mode') === 'nebula' ? 'tree' : 'nebula';
    store.set({ mode: nextMode });
    stageEngine.setMode(nextMode);
  }
});

// Boot with demo Polaroid photos, then restore user's persisted CloudBase Polaroids if present
photoDrawer.loadDemos();
photoDrawer.hydratePersistedPhotos();

// Re-render Polaroid textures once bundled webfonts finish loading
document.fonts.ready.then(() => {
  (store.get('photos') || []).forEach((p) => {
    if ((p.note || '').trim()) stageEngine.updatePhotoCaption(p);
  });
});
