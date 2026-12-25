import { pickSupportedMimeType } from '../video/VideoChoreographer.js';
import {
  blobToCleanDataUrl,
  formatXhsMediaError,
  getXhsBuildVersion,
  isXhsClientVersionAtLeast,
  isXhsMiniTool,
  tryWriteXhsTempFile
} from '../platform/xhsBridge.js';

function isMobileWebView() {
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|XiaoHongShu|discover|MicroMessenger/i.test(ua);
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bin = atob(base64);
  const len = bin.length;
  const arr = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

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
    this.btnSavePoster = document.getElementById('btn-save-poster');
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

    // If WebView fails to decode the recorded video blob, switch cleanly to the HD poster card
    this.exportVideo?.addEventListener('error', () => {
      const lastExport = this.store.get('lastExport');
      if (!lastExport || !this.isExportOpen()) return;
      this._showPosterPreview(lastExport, isXhsMiniTool() ? '' : '点击下方按钮保存视频或高清海报');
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
              const msg = formatXhsMediaError(itemResult.errCode, itemResult.errMsg, '视频保存失败，可改存高清海报');
              this.toast?.show(msg);
              if (this.exportSaveHint) {
                this.exportSaveHint.textContent = msg;
                this.exportSaveHint.hidden = false;
              }
              if (this.btnSavePoster && lastExport.posterDataUrl) this.btnSavePoster.hidden = false;
            }
          } else {
            const msg = '当前小红书版本暂不支持直接存视频，请升级客户端或保存高清海报';
            this.toast?.show(msg);
            if (this.exportSaveHint) {
              this.exportSaveHint.textContent = msg;
              this.exportSaveHint.hidden = false;
            }
            if (this.btnSavePoster && lastExport.posterDataUrl) this.btnSavePoster.hidden = false;
          }
        } catch (err) {
          const msg = formatXhsMediaError(err?.errCode, err?.errMsg, '视频保存失败，可改存高清海报');
          this.toast?.show(msg);
          if (this.exportSaveHint) {
            this.exportSaveHint.textContent = msg;
            this.exportSaveHint.hidden = false;
          }
          if (this.btnSavePoster && lastExport.posterDataUrl) this.btnSavePoster.hidden = false;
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
      if (isMobileWebView()) {
        const shared = await this._tryNativeShareFile(lastExport.blob, filename, lastExport.mimeType || 'video/mp4');
        if (shared) return;
      }

      try {
        const a = document.createElement('a');
        a.href = lastExport.url;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch {
        // ignore
      }

      if (isMobileWebView()) {
        if (this.exportSaveHint) {
          this.exportSaveHint.textContent = '若浏览器未自动下载，可点击「保存海报」或切换系统浏览器';
          this.exportSaveHint.hidden = false;
        }
        if (this.btnSavePoster && lastExport.posterDataUrl) this.btnSavePoster.hidden = false;
      } else {
        this.toast?.show('已保存');
      }
    });

    // Direct user-gesture click listener for saving poster image (required by XHS JS-MEDIA-001)
    this.btnSavePoster?.addEventListener('click', async () => {
      if (this._saving) return;
      const lastExport = this.store.get('lastExport');
      if (!lastExport?.posterDataUrl) return;

      if (isXhsMiniTool()) {
        const miniTool = window.xhs && window.xhs.miniTool;
        this._saving = true;
        const origLabel = this.btnSavePoster?.textContent || '保存海报';
        if (this.btnSavePoster) {
          this.btnSavePoster.disabled = true;
          this.btnSavePoster.textContent = '保存中…';
        }
        try {
          const tempPath = await tryWriteXhsTempFile(lastExport.posterDataUrl);
          const imageRef = tempPath || lastExport.posterDataUrl;
          const buildVersion = await getXhsBuildVersion();
          const canUseSaveImage =
            miniTool &&
            typeof miniTool.saveImageToPhotosAlbum === 'function' &&
            (buildVersion === null || isXhsClientVersionAtLeast(buildVersion, 9420));

          if (canUseSaveImage) {
            await miniTool.saveImageToPhotosAlbum({ filePath: imageRef });
            this.toast?.show('海报已保存到相册');
            if (this.exportSaveHint) {
              this.exportSaveHint.textContent = '';
              this.exportSaveHint.hidden = true;
            }
          } else if (miniTool && typeof miniTool.saveMediaToPhotosAlbum === 'function') {
            const res = await miniTool.saveMediaToPhotosAlbum({
              items: [{ type: 'image', filePath: imageRef }]
            });
            const itemResult = Array.isArray(res?.results) ? res.results[0] : null;
            if (!itemResult || itemResult.errCode === 0) {
              this.toast?.show('海报已保存到相册');
              if (this.exportSaveHint) {
                this.exportSaveHint.textContent = '';
                this.exportSaveHint.hidden = true;
              }
            } else {
              const msg = formatXhsMediaError(itemResult.errCode, itemResult.errMsg, '海报保存失败');
              this.toast?.show(msg);
              if (this.exportSaveHint) {
                this.exportSaveHint.textContent = msg;
                this.exportSaveHint.hidden = false;
              }
            }
          } else {
            const msg = '当前客户端版本过低，请升级小红书后保存';
            this.toast?.show(msg);
            if (this.exportSaveHint) {
              this.exportSaveHint.textContent = msg;
              this.exportSaveHint.hidden = false;
            }
          }
        } catch (err) {
          const msg = formatXhsMediaError(err?.errCode, err?.errMsg, '海报保存失败，请检查相册权限');
          this.toast?.show(msg);
          if (this.exportSaveHint) {
            this.exportSaveHint.textContent = msg;
            this.exportSaveHint.hidden = false;
          }
        } finally {
          this._saving = false;
          if (this.btnSavePoster) {
            this.btnSavePoster.disabled = false;
            this.btnSavePoster.textContent = origLabel;
          }
        }
        return;
      }

      const blob = dataUrlToBlob(lastExport.posterDataUrl);
      const filename = `merry-christmas-${lastExport.aspect.replace(':', 'x')}.jpg`;
      if (isMobileWebView()) {
        const shared = await this._tryNativeShareFile(blob, filename, 'image/jpeg');
        if (shared) return;
        this._showPosterPreview(lastExport, '长按上方贺卡图片即可保存到相册');
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.toast?.show('已保存');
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
    if (this.btnSavePoster && result.posterDataUrl) this.btnSavePoster.hidden = false;
  }

  async _tryNativeShareFile(blob, filename, mimeType) {
    if (typeof navigator.share !== 'function' || typeof File === 'undefined') return false;
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
        return false;
      }
      await navigator.share({
        files: [file],
        title: 'Merry Christmas'
      });
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return true;
      return false;
    }
  }

  openRecordModal() {
    const mimeInfo = pickSupportedMimeType();
    const hasRecorder = mimeInfo.engine !== 'none';
    if (!hasRecorder) {
      if (this.recordFormatNote) {
        this.recordFormatNote.textContent = '当前环境仅支持预览与海报导出';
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
          if (this.btnSavePoster) this.btnSavePoster.hidden = !result.posterDataUrl;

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
        if (this.exportTitle) this.exportTitle.textContent = '贺卡已生成';
        if (this.exportMeta) this.exportMeta.textContent = `${result.aspect} · 高清贺卡`;
        this._showPosterPreview(
          result,
          isXhsMiniTool()
            ? '当前设备暂不支持录屏，点击下方按钮保存高清海报'
            : '当前环境不支持录屏，点击下方按钮保存高清海报'
        );
      }

      if (this.exportModal) this.exportModal.hidden = false;
    }
  }
}
