import { pickSupportedMimeType } from '../video/VideoChoreographer.js';

export class RecordModal {
  constructor({ store, choreographer, toast, onBeforeChoreography, onAfterChoreography }) {
    this.store = store;
    this.choreographer = choreographer;
    this.toast = toast;
    this.onBeforeChoreography = onBeforeChoreography;
    this.onAfterChoreography = onAfterChoreography;

    this.recordModal = document.getElementById('record-modal');
    this.btnCloseRecord = document.getElementById('btn-close-record');
    this.recordFormatNote = document.getElementById('record-format-note');
    this.btnPreviewAnimation = document.getElementById('btn-preview-animation');
    this.btnStartRecord = document.getElementById('btn-start-record');

    this.recordingHud = document.getElementById('recording-hud');
    this.hudRecBadge = document.getElementById('hud-rec-badge');
    this.hudModeLabel = document.getElementById('hud-mode-label');
    this.hudTime = document.getElementById('hud-time');
    this.hudProgressBar = document.getElementById('hud-progress-bar');
    this.btnCancelRecord = document.getElementById('btn-cancel-record');

    this.exportModal = document.getElementById('export-modal');
    this.btnCloseExport = document.getElementById('btn-close-export');
    this.exportMeta = document.getElementById('export-meta');
    this.exportVideo = document.getElementById('export-video');
    this.btnRerecord = document.getElementById('btn-rerecord');
    this.btnDownloadVideo = document.getElementById('btn-download-video');

    this._bindEvents();
  }

  _bindEvents() {
    this.btnCloseRecord?.addEventListener('click', () => this.closeRecordModal());
    this.recordModal?.addEventListener('click', (e) => {
      if (e.target === this.recordModal) this.closeRecordModal();
    });

    this.recordModal?.querySelectorAll('.aspect-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.store.set({ aspect: card.dataset.aspect });
        this.recordModal.querySelectorAll('.aspect-card').forEach((c) => {
          c.classList.toggle('is-active', c === card);
        });
      });
    });

    this.btnPreviewAnimation?.addEventListener('click', () => this.start(false));
    this.btnStartRecord?.addEventListener('click', () => this.start(true));
    this.btnCancelRecord?.addEventListener('click', () => this.choreographer.cancel());

    this.btnCloseExport?.addEventListener('click', () => this.closeExportModal());
    this.exportModal?.addEventListener('click', (e) => {
      if (e.target === this.exportModal) this.closeExportModal();
    });

    this.btnRerecord?.addEventListener('click', () => {
      this.closeExportModal();
      this.openRecordModal();
    });

    this.btnDownloadVideo?.addEventListener('click', () => {
      const lastExport = this.store.get('lastExport');
      if (!lastExport) return;
      const a = document.createElement('a');
      a.href = lastExport.url;
      a.download = `merry-christmas-${this.store.get('aspect').replace(':', 'x')}.${lastExport.extension}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      this.toast?.show('已保存');
    });
  }

  openRecordModal() {
    pickSupportedMimeType();
    const hasRecorder = typeof MediaRecorder !== 'undefined';
    if (!hasRecorder) {
      if (this.recordFormatNote) {
        this.recordFormatNote.textContent = '当前浏览器不支持导出，仅支持预览';
        this.recordFormatNote.hidden = false;
      }
      if (this.btnStartRecord) this.btnStartRecord.disabled = true;
    } else {
      if (this.btnStartRecord) this.btnStartRecord.disabled = false;
      if (this.recordFormatNote) {
        this.recordFormatNote.textContent = '';
        this.recordFormatNote.hidden = true;
      }
    }
    if (this.recordModal) this.recordModal.hidden = false;
  }

  closeRecordModal() {
    if (this.recordModal) this.recordModal.hidden = true;
  }

  closeExportModal() {
    if (this.exportModal) this.exportModal.hidden = true;
    this.exportVideo?.pause();
  }

  isRecordOpen() {
    return Boolean(this.recordModal && !this.recordModal.hidden);
  }

  isExportOpen() {
    return Boolean(this.exportModal && !this.exportModal.hidden);
  }

  _clearLastExport() {
    const prev = this.store.get('lastExport');
    if (prev?.url) URL.revokeObjectURL(prev.url);
    this.store.set({ lastExport: null });
  }

  async start(shouldRecord) {
    this.closeRecordModal();
    this.onBeforeChoreography?.();
    const aspect = this.store.get('aspect') || '9:16';

    document.body.classList.add('is-recording');
    if (this.recordingHud) {
      this.recordingHud.dataset.aspect = aspect;
      this.recordingHud.hidden = false;
    }
    this.hudRecBadge?.classList.toggle('is-preview', !shouldRecord);
    if (this.hudModeLabel) this.hudModeLabel.textContent = shouldRecord ? '录制' : '预览';
    if (this.hudProgressBar) this.hudProgressBar.style.width = '0%';
    if (this.hudTime) this.hudTime.textContent = '0.0s / 15.0s';

    let result = null;
    try {
      result = await this.choreographer.run({
        aspect,
        record: shouldRecord,
        greeting: (this.store.get('greeting') || '').trim() || 'Merry Christmas',
        subtitle: (this.store.get('subtitle') || '').trim(),
        onProgress: ({ elapsed, duration, progress }) => {
          if (this.hudTime) this.hudTime.textContent = `${elapsed.toFixed(1)}s / ${duration.toFixed(1)}s`;
          if (this.hudProgressBar) this.hudProgressBar.style.width = `${Math.round(progress * 100)}%`;
        }
      });
    } catch (err) {
      console.error(err);
      this.toast?.show('录制失败');
    } finally {
      if (this.recordingHud) this.recordingHud.hidden = true;
      document.body.classList.remove('is-recording');
      this.onAfterChoreography?.();
    }

    if (result) {
      this._clearLastExport();
      this.store.set({ lastExport: result });
      const sizeMb = (result.sizeBytes / (1024 * 1024)).toFixed(1);
      const fmt = result.extension.toUpperCase();
      if (this.exportMeta) {
        this.exportMeta.textContent = `${result.aspect} · ${result.durationSec}s · ${fmt} · ${sizeMb} MB`;
      }
      if (this.exportVideo) this.exportVideo.src = result.url;
      if (this.exportModal) this.exportModal.hidden = false;
    }
  }
}
