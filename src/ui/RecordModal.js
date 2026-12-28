import { pickSupportedMimeType } from '../video/VideoChoreographer.js';
import {
  blobToCleanDataUrl,
  formatXhsMediaError,
  isXhsMiniTool,
  tryWriteXhsTempFile
} from '../platform/xhsBridge.js';

function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class RecordModal {
  constructor({ store, choreographer, audioEngine, toast, onBeforeChoreography, onAfterChoreography }) {
    this.store = store;
    this.choreographer = choreographer;
    this.audioEngine = audioEngine;
    this.toast = toast;
    this.onBeforeChoreography = onBeforeChoreography;
    this.onAfterChoreography = onAfterChoreography;

    this.recordModal = document.getElementById('record-modal');
    this.btnCloseRecord = document.getElementById('btn-close-record');
    this.recordTrackName = document.getElementById('record-track-name');
    this.btnRecordAudioPreview = document.getElementById('btn-record-audio-preview');
    this.recordAudioStart = document.getElementById('record-audio-start');
    this.recordAudioStartLabel = document.getElementById('record-audio-start-label');
    this.recordAudioDuration = document.getElementById('record-audio-duration');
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
    this.exportTitle = document.getElementById('export-modal-title');
    this.btnCloseExport = document.getElementById('btn-close-export');
    this.exportMeta = document.getElementById('export-meta');
    this.exportVideo = document.getElementById('export-video');
    this.exportPosterImg = document.getElementById('export-poster-img');
    this.exportSaveHint = document.getElementById('export-save-hint');
    this.btnRerecord = document.getElementById('btn-rerecord');
    this.btnDownloadVideo = document.getElementById('btn-download-video');

    this._saving = false;
    this._bindEvents();
  }

  _syncAudioStartUi() {
    if (!this.audioEngine) return;
    const info = this.audioEngine.getCurrentTrackInfo();
    if (this.recordTrackName) this.recordTrackName.textContent = info.name;
    if (this.recordAudioStart) {
      this.recordAudioStart.max = String(info.maxStartSec);
      this.recordAudioStart.value = String(info.startSec);
    }
    if (this.recordAudioStartLabel) {
      this.recordAudioStartLabel.textContent = formatTimeMMSS(info.startSec);
    }
    if (this.recordAudioDuration) {
      this.recordAudioDuration.textContent = `/ ${formatTimeMMSS(info.durationSec)}`;
    }
    if (this.btnRecordAudioPreview) {
      const playing = this.audioEngine.isPlaying;
      this.btnRecordAudioPreview.textContent = playing ? '暂停' : '试听';
      this.btnRecordAudioPreview.classList.toggle('is-selected', playing);
    }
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

    this.recordAudioStart?.addEventListener('input', () => {
      const v = Number(this.recordAudioStart.value);
      this.audioEngine?.setStartSec(v);
      if (this.recordAudioStartLabel) {
        this.recordAudioStartLabel.textContent = formatTimeMMSS(v);
      }
    });

    this.recordAudioStart?.addEventListener('change', async () => {
      if (this.audioEngine?.isPlaying) {
        try {
          await this.audioEngine.play({ forRecording: false });
        } catch {
          // ignore
        }
        this._syncAudioStartUi();
        this.onAfterChoreography?.();
      }
    });

    this.btnRecordAudioPreview?.addEventListener('click', async () => {
      if (!this.audioEngine) return;
      try {
        if (this.audioEngine.isPlaying) {
          this.audioEngine.stop();
        } else {
          await this.audioEngine.play({ forRecording: false });
        }
      } catch {
        this.toast?.show('请再次点击试听');
      }
      this._syncAudioStartUi();
      this.onAfterChoreography?.();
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

    // If WebView fails to decode the recorded video blob, switch cleanly to the preview frame
    this.exportVideo?.addEventListener('error', () => {
      const lastExport = this.store.get('lastExport');
      if (!lastExport || !this.isExportOpen()) return;
      this._showPosterPreview(lastExport, isXhsMiniTool() ? '' : '点击下方按钮保存视频');
    });

    // Direct user-gesture click listener for saving video (required by XHS JS-MEDIA-001)
    this.btnDownloadVideo?.addEventListener('click', async () => {
      if (this._saving) return;
      const lastExport = this.store.get('lastExport');
      if (!lastExport?.blob) return;

      if (isXhsMiniTool()) {
        const miniTool = window.xhs && window.xhs.miniTool;
        this._saving = true;
        const origLabel = this.btnDownloadVideo?.textContent || '保存视频';
        if (this.btnDownloadVideo) {
          this.btnDownloadVideo.disabled = true;
          this.btnDownloadVideo.textContent = '保存中…';
        }
        try {
          const cleanMime = (lastExport.mimeType || lastExport.blob.type || 'video/mp4').split(';')[0].trim() || 'video/mp4';
          const videoDataUrl = await blobToCleanDataUrl(lastExport.blob, cleanMime);
          const tempPath = cleanMime.includes('mp4') ? await tryWriteXhsTempFile(videoDataUrl) : '';
          const mediaRef = tempPath || videoDataUrl;

          if (miniTool && typeof miniTool.saveMediaToPhotosAlbum === 'function') {
            const res = await miniTool.saveMediaToPhotosAlbum({
              items: [{ type: 'video', filePath: mediaRef }]
            });
            const itemResult = Array.isArray(res?.results) ? res.results[0] : null;
            if (!itemResult || itemResult.errCode === 0) {
              this.toast?.show('视频已保存到相册');
              if (this.exportSaveHint) {
                this.exportSaveHint.textContent = '';
                this.exportSaveHint.hidden = true;
              }
            } else {
              const msg = formatXhsMediaError(itemResult.errCode, itemResult.errMsg, '视频保存失败，请检查相册权限');
              this.toast?.show(msg);
              if (this.exportSaveHint) {
                this.exportSaveHint.textContent = msg;
                this.exportSaveHint.hidden = false;
              }
            }
          } else {
            const msg = '当前小红书版本暂不支持直接存视频，请升级客户端后重试';
            this.toast?.show(msg);
            if (this.exportSaveHint) {
              this.exportSaveHint.textContent = msg;
              this.exportSaveHint.hidden = false;
            }
          }
        } catch (err) {
          const msg = formatXhsMediaError(err?.errCode, err?.errMsg, '视频保存失败，请检查相册权限');
          this.toast?.show(msg);
          if (this.exportSaveHint) {
            this.exportSaveHint.textContent = msg;
            this.exportSaveHint.hidden = false;
          }
        } finally {
          this._saving = false;
          if (this.btnDownloadVideo) {
            this.btnDownloadVideo.disabled = false;
            this.btnDownloadVideo.textContent = origLabel;
          }
        }
        return;
      }

      const filename = `merry-christmas-${lastExport.aspect.replace(':', 'x')}.${lastExport.extension}`;
      try {
        const a = document.createElement('a');
        a.href = lastExport.url;
        a.download = filename;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        this.toast?.show('已开始下载');
      } catch {
        this.toast?.show('下载失败，请稍后重试');
      }
    });
  }

  _showPosterPreview(result, hintText = '') {
    if (this.exportVideo) {
      this.exportVideo.pause();
      this.exportVideo.removeAttribute('src');
      this.exportVideo.hidden = true;
    }
    if (this.exportPosterImg && result.posterDataUrl) {
      this.exportPosterImg.src = result.posterDataUrl;
      this.exportPosterImg.hidden = false;
    }
    if (this.exportSaveHint) {
      this.exportSaveHint.textContent = hintText;
      this.exportSaveHint.hidden = !hintText;
    }
    if (this.btnDownloadVideo) this.btnDownloadVideo.hidden = !result.blob;
  }

  openRecordModal() {
    const mimeInfo = pickSupportedMimeType();
    const hasRecorder = mimeInfo.engine !== 'none';
    if (!hasRecorder) {
      if (this.recordFormatNote) {
        this.recordFormatNote.textContent = '当前浏览器暂不支持视频录制';
        this.recordFormatNote.hidden = false;
      }
      if (this.btnStartRecord) this.btnStartRecord.disabled = false;
    } else {
      if (this.btnStartRecord) this.btnStartRecord.disabled = false;
      if (this.recordFormatNote) {
        this.recordFormatNote.textContent = '';
        this.recordFormatNote.hidden = true;
      }
    }
    this._syncAudioStartUi();
    if (this.recordModal) this.recordModal.hidden = false;
  }

  closeRecordModal() {
    if (this.recordModal) this.recordModal.hidden = true;
    this.onAfterChoreography?.();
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

      if (this.exportSaveHint) {
        this.exportSaveHint.textContent = '';
        this.exportSaveHint.hidden = true;
      }

      if (result.blob && result.url) {
        const sizeMb = (result.sizeBytes / (1024 * 1024)).toFixed(1);
        const fmt = result.extension.toUpperCase();
        if (this.exportTitle) this.exportTitle.textContent = '视频已就绪';
        if (this.exportMeta) {
          this.exportMeta.textContent = `${result.aspect} · ${result.durationSec}s · ${fmt} · ${sizeMb} MB`;
        }

        if (isXhsMiniTool()) {
          // §2.6: XHS container CSP forbids blob:/data: on <video>, so show HD finale poster
          // and save directly to system Photos via native saveMediaToPhotosAlbum / saveImageToPhotosAlbum
          this._showPosterPreview(result, '已录制完成，点击下方按钮保存到手机相册');
        } else {
          if (this.exportPosterImg) this.exportPosterImg.hidden = true;
          if (this.btnDownloadVideo) this.btnDownloadVideo.hidden = false;

          if (this.exportVideo) {
            this.exportVideo.hidden = false;
            this.exportVideo.muted = true;
            this.exportVideo.playsInline = true;
            if (result.posterDataUrl) this.exportVideo.poster = result.posterDataUrl;
            this.exportVideo.src = result.url;
            this.exportVideo.load();
            this.exportVideo.play().catch(() => {
              // Autoplay may require tapping controls
            });
          }
        }
      } else {
        if (this.exportTitle) this.exportTitle.textContent = '录制未完成';
        if (this.exportMeta) this.exportMeta.textContent = `${result.aspect}`;
        this._showPosterPreview(result, '当前浏览器暂不支持视频录制，请更换系统浏览器后重试');
      }

      if (this.exportModal) this.exportModal.hidden = false;
    }
  }
}
