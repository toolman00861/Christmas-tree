export class MusicDrawer {
  constructor({ audioEngine, toast, onPlaybackStateChanged }) {
    this.audioEngine = audioEngine;
    this.toast = toast;
    this.onPlaybackStateChanged = onPlaybackStateChanged;

    this.builtinTrackList = document.getElementById('builtin-track-list');
    this.btnUploadAudio = document.getElementById('btn-upload-audio');
    this.inputAudioFile = document.getElementById('input-audio-file');
    this.customAudioInfo = document.getElementById('custom-audio-info');
    this.customAudioName = document.getElementById('custom-audio-name');
    this.btnUseCustomAudio = document.getElementById('btn-use-custom-audio');
    this.btnClearCustomAudio = document.getElementById('btn-clear-custom-audio');
    this.inputAudioStart = document.getElementById('input-audio-start');
    this.audioStartLabel = document.getElementById('audio-start-label');
    this.btnDrawerPlay = document.getElementById('btn-drawer-play');
    this.inputVolume = document.getElementById('input-volume');
    this.volumeLabel = document.getElementById('volume-label');

    this._bindEvents();
    this.syncUi();
  }

  _bindEvents() {
    this.btnDrawerPlay?.addEventListener('click', () => this.togglePlayback());

    this.builtinTrackList?.querySelectorAll('.track-item').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.audioEngine.setTrack(btn.dataset.trackId);
        if (!this.audioEngine.isPlaying) {
          await this.audioEngine.play({ forRecording: false });
        }
        this.syncUi();
      });
    });

    this.btnUploadAudio?.addEventListener('click', () => this.inputAudioFile?.click());
    this.inputAudioFile?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      this.inputAudioFile.value = '';
      if (!file) return;
      try {
        const info = await this.audioEngine.loadCustomAudioFile(file);
        if (this.customAudioName) this.customAudioName.textContent = info.name;
        const maxOffset = Math.max(0, Math.floor((info.duration - 1) * 2) / 2);
        if (this.inputAudioStart) {
          this.inputAudioStart.max = String(maxOffset);
          this.inputAudioStart.value = '0';
        }
        if (this.audioStartLabel) this.audioStartLabel.textContent = '0.0s';
        if (this.customAudioInfo) this.customAudioInfo.hidden = false;
        this.syncUi();
        this.toast?.show('已加载音频');
      } catch {
        this.toast?.show('音频解码失败');
      }
    });

    this.btnUseCustomAudio?.addEventListener('click', async () => {
      this.audioEngine.setTrack('custom');
      if (!this.audioEngine.isPlaying) await this.audioEngine.play({ forRecording: false });
      this.syncUi();
    });

    this.btnClearCustomAudio?.addEventListener('click', () => {
      this.audioEngine.clearCustomAudio();
      if (this.customAudioInfo) this.customAudioInfo.hidden = true;
      this.syncUi();
      this.toast?.show('已移除');
    });

    this.inputAudioStart?.addEventListener('input', () => {
      const v = Number(this.inputAudioStart.value);
      if (this.audioStartLabel) this.audioStartLabel.textContent = `${v.toFixed(1)}s`;
      this.audioEngine.setCustomStartSec(v);
    });

    this.inputVolume?.addEventListener('input', () => {
      const v = Number(this.inputVolume.value);
      if (this.volumeLabel) this.volumeLabel.textContent = `${Math.round(v * 100)}%`;
      this.audioEngine.setVolume(v);
    });
  }

  async togglePlayback() {
    try {
      if (this.audioEngine.isPlaying) {
        this.audioEngine.stop();
      } else {
        await this.audioEngine.play({ forRecording: false });
      }
      this.syncUi();
    } catch {
      this.toast?.show('请再次点击播放');
    }
  }

  syncUi() {
    const playing = this.audioEngine.isPlaying;
    if (this.btnDrawerPlay) {
      this.btnDrawerPlay.textContent = playing ? '暂停' : '试听';
    }
    this.builtinTrackList?.querySelectorAll('.track-item').forEach((btn) => {
      btn.classList.toggle('is-active', this.audioEngine.selectedTrack === btn.dataset.trackId);
    });
    this.btnUseCustomAudio?.classList.toggle('is-selected', this.audioEngine.selectedTrack === 'custom');
    this.onPlaybackStateChanged?.(playing);
  }
}
