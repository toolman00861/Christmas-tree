import './styles/main.css';
import { generateDemoPhotos } from './data/presets.js';
import { ChristmasTreeScene } from './scene/ChristmasTreeScene.js';
import { ChristmasAudioEngine } from './audio/ChristmasAudioEngine.js';
import { VideoChoreographer, pickSupportedMimeType } from './video/VideoChoreographer.js';

const MAX_PHOTOS = 18;

const state = {
  photos: [],
  hasUserPhotos: false,
  themeId: 'hearth',
  greeting: 'Merry Christmas',
  subtitle: '愿你岁岁常欢愉',
  aspect: '9:16',
  activeLightboxId: null,
  lastExport: null,
  openDrawerId: null
};

// DOM references
const stageCanvas = document.getElementById('stage-canvas');
const stageGreeting = document.getElementById('stage-greeting');
const stageSubtitle = document.getElementById('stage-subtitle');
const stageHint = document.getElementById('stage-hint');

const btnMusicToggle = document.getElementById('btn-music-toggle');
const vinylLabel = document.getElementById('vinyl-label');
const photoCountBadge = document.getElementById('photo-count-badge');
const drawerPhotoCount = document.getElementById('drawer-photo-count');
const photoList = document.getElementById('photo-list');
const photoDropzone = document.getElementById('photo-dropzone');
const inputPhotoFiles = document.getElementById('input-photo-files');
const btnResetDemos = document.getElementById('btn-reset-demos');

const drawerBackdrop = document.getElementById('drawer-backdrop');
const dockRecord = document.getElementById('dock-record');

const builtinTrackList = document.getElementById('builtin-track-list');
const btnUploadAudio = document.getElementById('btn-upload-audio');
const inputAudioFile = document.getElementById('input-audio-file');
const customAudioInfo = document.getElementById('custom-audio-info');
const customAudioName = document.getElementById('custom-audio-name');
const btnUseCustomAudio = document.getElementById('btn-use-custom-audio');
const btnClearCustomAudio = document.getElementById('btn-clear-custom-audio');
const inputAudioStart = document.getElementById('input-audio-start');
const audioStartLabel = document.getElementById('audio-start-label');
const btnDrawerPlay = document.getElementById('btn-drawer-play');
const inputVolume = document.getElementById('input-volume');
const volumeLabel = document.getElementById('volume-label');

const themeGrid = document.getElementById('theme-grid');
const inputGreeting = document.getElementById('input-greeting');
const inputSubtitle = document.getElementById('input-subtitle');

const lightboxModal = document.getElementById('lightbox-modal');
const btnCloseLightbox = document.getElementById('btn-close-lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaptionPreview = document.getElementById('lightbox-caption-preview');
const lightboxNoteInput = document.getElementById('lightbox-note-input');
const lightboxColorBlack = document.getElementById('lightbox-color-black');
const lightboxColorGold = document.getElementById('lightbox-color-gold');
const btnLightboxDelete = document.getElementById('btn-lightbox-delete');

const recordModal = document.getElementById('record-modal');
const btnCloseRecord = document.getElementById('btn-close-record');
const recordFormatNote = document.getElementById('record-format-note');
const btnPreviewAnimation = document.getElementById('btn-preview-animation');
const btnStartRecord = document.getElementById('btn-start-record');

const recordingHud = document.getElementById('recording-hud');
const hudRecBadge = document.getElementById('hud-rec-badge');
const hudModeLabel = document.getElementById('hud-mode-label');
const hudTime = document.getElementById('hud-time');
const hudActLabel = document.getElementById('hud-act-label');
const hudProgressBar = document.getElementById('hud-progress-bar');
const btnCancelRecord = document.getElementById('btn-cancel-record');
const compositorPreviewCanvas = document.getElementById('compositor-preview-canvas');

const exportModal = document.getElementById('export-modal');
const btnCloseExport = document.getElementById('btn-close-export');
const exportMeta = document.getElementById('export-meta');
const exportVideo = document.getElementById('export-video');
const btnRerecord = document.getElementById('btn-rerecord');
const btnDownloadVideo = document.getElementById('btn-download-video');

const toastContainer = document.getElementById('toast-container');

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastContainer.appendChild(el);
  window.setTimeout(() => {
    el.style.transition = 'opacity 0.28s ease, transform 0.28s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    window.setTimeout(() => el.remove(), 300);
  }, 2800);
}

// Initialize core engines
const audioEngine = new ChristmasAudioEngine();
const treeScene = new ChristmasTreeScene(stageCanvas, (photoId) => openLightbox(photoId));
const choreographer = new VideoChoreographer(treeScene, audioEngine, compositorPreviewCanvas);

function updateMusicUi() {
  const playing = audioEngine.isPlaying;
  btnMusicToggle.classList.toggle('is-playing', playing);
  vinylLabel.textContent = playing ? '暂停音乐' : '播放音乐';
  btnDrawerPlay.textContent = playing ? '暂停试听' : '播放试听';

  builtinTrackList.querySelectorAll('.track-item').forEach((btn) => {
    btn.classList.toggle('is-active', audioEngine.selectedTrack === btn.dataset.trackId);
  });
  btnUseCustomAudio.classList.toggle('is-selected', audioEngine.selectedTrack === 'custom');
}

function updatePhotoBadge() {
  const count = state.photos.length;
  drawerPhotoCount.textContent = String(count);
  photoCountBadge.textContent = String(count);
  photoCountBadge.hidden = count === 0;
}

function renderPhotoList() {
  updatePhotoBadge();
  photoList.innerHTML = '';

  if (state.photos.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'photo-empty';
    empty.textContent = '圣诞树上还没有相片，点击上方上传合照吧';
    photoList.appendChild(empty);
    return;
  }

  state.photos.forEach((photo) => {
    const li = document.createElement('li');
    li.className = 'photo-item';

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'photo-thumb-wrap';
    const img = document.createElement('img');
    img.src = photo.previewUrl;
    img.alt = photo.note || '拍立得相片';
    thumbWrap.appendChild(img);

    const main = document.createElement('div');
    main.className = 'photo-item-main';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'photo-note-input';
    input.maxLength = 24;
    input.value = photo.note || '';
    input.placeholder = '写一句手写备注（留空不显示）';
    input.addEventListener('input', () => {
      photo.note = input.value;
      treeScene.updatePhotoCaption(photo);
      if (state.activeLightboxId === photo.id) syncLightboxPreview(photo);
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
        treeScene.updatePhotoCaption(photo);
        if (state.activeLightboxId === photo.id) syncLightboxPreview(photo);
      });
      return btn;
    };

    switchWrap.appendChild(mkPill('black', '墨黑'));
    switchWrap.appendChild(mkPill('gold', '烫金'));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mini-delete-btn';
    delBtn.textContent = '移除';
    delBtn.addEventListener('click', () => removePhoto(photo.id));

    actions.appendChild(switchWrap);
    actions.appendChild(delBtn);

    main.appendChild(input);
    main.appendChild(actions);

    li.appendChild(thumbWrap);
    li.appendChild(main);
    photoList.appendChild(li);
  });
}

function loadDemoPhotos() {
  state.photos = generateDemoPhotos();
  state.hasUserPhotos = false;
  treeScene.syncPhotos(state.photos, false);
  renderPhotoList();
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`无法读取图片：${file.name}`));
    };
    img.src = url;
  });
}

async function handlePhotoFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length) {
    showToast('请选择 JPG / PNG / WebP 格式的照片');
    return;
  }

  // Replace demo photos automatically on first real user upload
  if (!state.hasUserPhotos) {
    state.photos = [];
    state.hasUserPhotos = true;
    showToast('已替换为你的照片，正在挂上圣诞树…');
  }

  const remaining = MAX_PHOTOS - state.photos.length;
  if (remaining <= 0) {
    showToast(`最多可挂 ${MAX_PHOTOS} 张照片，请先移除部分再添加`);
    return;
  }

  const batch = files.slice(0, remaining);
  let added = 0;
  for (const file of batch) {
    try {
      const { img, url } = await loadImageFile(file);
      state.photos.push({
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        image: img,
        previewUrl: url,
        note: '', // Strictly blank by default per user request
        noteColor: 'gold',
        isDemo: false
      });
      added += 1;
    } catch {
      showToast(`跳过损坏图片：${file.name}`);
    }
  }

  if (added > 0) {
    treeScene.syncPhotos(state.photos, true);
    renderPhotoList();
    if (files.length > remaining) {
      showToast(`已添加 ${added} 张（上限 ${MAX_PHOTOS} 张）`);
    } else {
      showToast(`已挂上 ${added} 张新相片`);
    }
  }
}

function removePhoto(photoId) {
  const idx = state.photos.findIndex((p) => p.id === photoId);
  if (idx === -1) return;
  const [removed] = state.photos.splice(idx, 1);
  if (removed && !removed.isDemo && removed.previewUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(removed.previewUrl);
  }
  treeScene.syncPhotos(state.photos, false);
  renderPhotoList();
  if (state.activeLightboxId === photoId) closeLightbox();
}

// Drawer helpers
function openDrawer(drawerId) {
  closeAllDrawers();
  const el = document.getElementById(drawerId);
  if (!el) return;
  el.hidden = false;
  drawerBackdrop.hidden = false;
  state.openDrawerId = drawerId;
}

function closeAllDrawers() {
  document.querySelectorAll('.glass-drawer').forEach((d) => {
    d.hidden = true;
  });
  drawerBackdrop.hidden = true;
  state.openDrawerId = null;
}

// Lightbox helpers
function syncLightboxPreview(photo) {
  lightboxImg.src = photo.previewUrl;
  const text = (photo.note || '').trim();
  lightboxCaptionPreview.textContent = text;
  lightboxCaptionPreview.dataset.color = photo.noteColor || 'gold';
  lightboxNoteInput.value = photo.note || '';
  lightboxColorBlack.classList.toggle('is-selected', photo.noteColor === 'black');
  lightboxColorGold.classList.toggle('is-selected', photo.noteColor !== 'black');
}

function openLightbox(photoId) {
  const photo = state.photos.find((p) => p.id === photoId);
  if (!photo) return;
  state.activeLightboxId = photoId;
  syncLightboxPreview(photo);
  lightboxModal.hidden = false;
}

function closeLightbox() {
  state.activeLightboxId = null;
  lightboxModal.hidden = true;
}

// Greeting & theme syncing
function updateGreetingOverlay() {
  const g = state.greeting.trim();
  const s = state.subtitle.trim();
  stageGreeting.textContent = g || 'Merry Christmas';
  stageSubtitle.textContent = s;
  stageSubtitle.hidden = s.length === 0;
}

// Recording helpers
function openRecordModal() {
  closeAllDrawers();
  const mimeInfo = pickSupportedMimeType();
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  if (!hasRecorder) {
    recordFormatNote.textContent = '当前浏览器暂不支持直接导出视频，仍可点击「仅预览动画」观看 15 秒演出。';
    btnStartRecord.disabled = true;
  } else {
    btnStartRecord.disabled = false;
    recordFormatNote.textContent = mimeInfo.extension === 'mp4'
      ? `将自动导出为 ${mimeInfo.label} 格式，微信与小红书可直接发送给好友。`
      : `当前浏览器将导出为 ${mimeInfo.label} 格式（建议使用最新版 Chrome / Edge / Safari 获得原生 MP4 导出）。`;
  }
  recordModal.hidden = false;
}

function closeRecordModal() {
  recordModal.hidden = true;
}

function clearLastExport() {
  if (state.lastExport?.url) {
    URL.revokeObjectURL(state.lastExport.url);
  }
  state.lastExport = null;
}

async function startChoreography(shouldRecord) {
  closeRecordModal();
  document.body.classList.add('is-recording');
  recordingHud.dataset.aspect = state.aspect;
  recordingHud.hidden = false;
  hudRecBadge.classList.toggle('is-preview', !shouldRecord);
  hudModeLabel.textContent = shouldRecord ? '录制中' : '动画预览';
  hudProgressBar.style.width = '0%';
  hudTime.textContent = '0.0s / 15.0s';
  hudActLabel.textContent = '第 1 幕：回忆逐张堆叠';

  let result = null;
  try {
    result = await choreographer.run({
      aspect: state.aspect,
      record: shouldRecord,
      greeting: state.greeting.trim() || 'Merry Christmas',
      subtitle: state.subtitle.trim(),
      onProgress: ({ elapsed, duration, progress, actLabel }) => {
        hudTime.textContent = `${elapsed.toFixed(1)}s / ${duration.toFixed(1)}s`;
        hudProgressBar.style.width = `${Math.round(progress * 100)}%`;
        hudActLabel.textContent = actLabel;
      }
    });
  } catch (err) {
    console.error(err);
    showToast('录制过程中出现问题，请重试或尝试仅预览动画');
  } finally {
    recordingHud.hidden = true;
    document.body.classList.remove('is-recording');
    updateMusicUi();
  }

  if (result) {
    clearLastExport();
    state.lastExport = result;
    const sizeMb = (result.sizeBytes / (1024 * 1024)).toFixed(2);
    exportMeta.textContent = `画幅 ${result.aspect} · ${result.durationSec} 秒 · ${result.label} · ${sizeMb} MB`;
    exportVideo.src = result.url;
    exportModal.hidden = false;
  }
}

// Event Bindings
document.querySelectorAll('.dock-btn[data-drawer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.drawer;
    if (state.openDrawerId === target) closeAllDrawers();
    else openDrawer(target);
  });
});

document.querySelectorAll('[data-close-drawer]').forEach((btn) => {
  btn.addEventListener('click', closeAllDrawers);
});
drawerBackdrop.addEventListener('click', closeAllDrawers);

dockRecord.addEventListener('click', openRecordModal);
btnCloseRecord.addEventListener('click', closeRecordModal);

// Hide gentle hint after first drag/click interaction
stageCanvas.addEventListener('pointerdown', () => {
  stageHint.classList.add('is-hidden');
}, { once: true });

// Photo upload & drag-drop
photoDropzone.addEventListener('click', () => inputPhotoFiles.click());
photoDropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    inputPhotoFiles.click();
  }
});
inputPhotoFiles.addEventListener('change', (e) => {
  handlePhotoFiles(e.target.files);
  inputPhotoFiles.value = '';
});

['dragenter', 'dragover'].forEach((evt) => {
  photoDropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    photoDropzone.classList.add('is-dragover');
  });
});
['dragleave', 'drop'].forEach((evt) => {
  photoDropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    photoDropzone.classList.remove('is-dragover');
  });
});
photoDropzone.addEventListener('drop', (e) => {
  handlePhotoFiles(e.dataTransfer?.files);
});

btnResetDemos.addEventListener('click', () => {
  loadDemoPhotos();
  showToast('已恢复 5 张冬夜示例相片');
});

// Music events
async function toggleMusicPlayback() {
  try {
    if (audioEngine.isPlaying) {
      audioEngine.stop();
    } else {
      await audioEngine.play({ forRecording: false });
    }
    updateMusicUi();
  } catch {
    showToast('音频播放被浏览器拦截，请再点击一次');
  }
}

btnMusicToggle.addEventListener('click', toggleMusicPlayback);
btnDrawerPlay.addEventListener('click', toggleMusicPlayback);

builtinTrackList.querySelectorAll('.track-item').forEach((btn) => {
  btn.addEventListener('click', async () => {
    audioEngine.setTrack(btn.dataset.trackId);
    if (!audioEngine.isPlaying) {
      await audioEngine.play({ forRecording: false });
    }
    updateMusicUi();
  });
});

btnUploadAudio.addEventListener('click', () => inputAudioFile.click());
inputAudioFile.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  inputAudioFile.value = '';
  if (!file) return;
  try {
    showToast('正在解析音频文件…');
    const info = await audioEngine.loadCustomAudioFile(file);
    customAudioName.textContent = info.name;
    const maxOffset = Math.max(0, Math.floor((info.duration - 1) * 2) / 2);
    inputAudioStart.max = String(maxOffset);
    inputAudioStart.value = '0';
    audioStartLabel.textContent = '0.0s';
    customAudioInfo.hidden = false;
    updateMusicUi();
    showToast(`已切换为自定义音乐：${info.name}`);
  } catch {
    showToast('无法解码该音频文件，请换用 MP3 / WAV / M4A');
  }
});

btnUseCustomAudio.addEventListener('click', async () => {
  audioEngine.setTrack('custom');
  if (!audioEngine.isPlaying) await audioEngine.play({ forRecording: false });
  updateMusicUi();
});

btnClearCustomAudio.addEventListener('click', () => {
  audioEngine.clearCustomAudio();
  customAudioInfo.hidden = true;
  updateMusicUi();
  showToast('已移除自定义音乐，切回默认圣诞旋律');
});

inputAudioStart.addEventListener('input', () => {
  const v = Number(inputAudioStart.value);
  audioStartLabel.textContent = `${v.toFixed(1)}s`;
  audioEngine.setCustomStartSec(v);
});

inputVolume.addEventListener('input', () => {
  const v = Number(inputVolume.value);
  volumeLabel.textContent = `${Math.round(v * 100)}%`;
  audioEngine.setVolume(v);
});

// Atmosphere & greeting events
themeGrid.querySelectorAll('.theme-card').forEach((card) => {
  card.addEventListener('click', () => {
    const id = card.dataset.theme;
    state.themeId = id;
    themeGrid.querySelectorAll('.theme-card').forEach((c) => c.classList.toggle('is-active', c === card));
    treeScene.setTheme(id);
  });
});

inputGreeting.addEventListener('input', () => {
  state.greeting = inputGreeting.value;
  updateGreetingOverlay();
});
inputSubtitle.addEventListener('input', () => {
  state.subtitle = inputSubtitle.value;
  updateGreetingOverlay();
});

// Lightbox events
btnCloseLightbox.addEventListener('click', closeLightbox);
lightboxModal.addEventListener('click', (e) => {
  if (e.target === lightboxModal) closeLightbox();
});
lightboxNoteInput.addEventListener('input', () => {
  const photo = state.photos.find((p) => p.id === state.activeLightboxId);
  if (!photo) return;
  photo.note = lightboxNoteInput.value;
  lightboxCaptionPreview.textContent = photo.note.trim();
  treeScene.updatePhotoCaption(photo);
  renderPhotoList();
});
[lightboxColorBlack, lightboxColorGold].forEach((btn) => {
  btn.addEventListener('click', () => {
    const photo = state.photos.find((p) => p.id === state.activeLightboxId);
    if (!photo) return;
    photo.noteColor = btn.dataset.color;
    syncLightboxPreview(photo);
    treeScene.updatePhotoCaption(photo);
    renderPhotoList();
  });
});
btnLightboxDelete.addEventListener('click', () => {
  if (state.activeLightboxId) removePhoto(state.activeLightboxId);
});

// Recording setup modal events
recordModal.querySelectorAll('.aspect-card').forEach((card) => {
  card.addEventListener('click', () => {
    state.aspect = card.dataset.aspect;
    recordModal.querySelectorAll('.aspect-card').forEach((c) => c.classList.toggle('is-active', c === card));
  });
});
recordModal.addEventListener('click', (e) => {
  if (e.target === recordModal) closeRecordModal();
});
btnPreviewAnimation.addEventListener('click', () => startChoreography(false));
btnStartRecord.addEventListener('click', () => startChoreography(true));
btnCancelRecord.addEventListener('click', () => choreographer.cancel());

// Export result modal events
btnCloseExport.addEventListener('click', () => {
  exportModal.hidden = true;
  exportVideo.pause();
});
exportModal.addEventListener('click', (e) => {
  if (e.target === exportModal) {
    exportModal.hidden = true;
    exportVideo.pause();
  }
});
btnRerecord.addEventListener('click', () => {
  exportModal.hidden = true;
  exportVideo.pause();
  openRecordModal();
});
btnDownloadVideo.addEventListener('click', () => {
  if (!state.lastExport) return;
  const a = document.createElement('a');
  a.href = state.lastExport.url;
  a.download = `merry-christmas-${state.aspect.replace(':', 'x')}.${state.lastExport.extension}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('已开始保存视频，快发给好朋友吧');
});

// Escape key closes modals/drawers
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!lightboxModal.hidden) closeLightbox();
  else if (!recordModal.hidden) closeRecordModal();
  else if (!exportModal.hidden) {
    exportModal.hidden = true;
    exportVideo.pause();
  } else if (state.openDrawerId) {
    closeAllDrawers();
  }
});

// Initial boot
loadDemoPhotos();
updateGreetingOverlay();
updateMusicUi();

// Re-render Polaroid textures once bundled webfonts finish loading
document.fonts.ready.then(() => {
  state.photos.forEach((p) => {
    if ((p.note || '').trim()) treeScene.updatePhotoCaption(p);
  });
});
