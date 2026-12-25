const DURATION_SEC = 15.0;
const FPS = 30;

export function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm', label: '当前浏览器不支持 MediaRecorder 录制' };
  }
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4 (H.264/AAC)' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9/Opus)' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8/Opus)' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM' }
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // continue checking fallbacks
    }
  }
  return { mimeType: '', extension: 'webm', label: 'WebM' };
}

function getActLabel(t) {
  if (t < 3.6) return '第 1 幕：回忆逐张堆叠';
  if (t < 6.8) return '第 2 幕：星轨散落挂树';
  if (t < 13.5) return '第 3 幕：360° 电影环绕盛放';
  return '第 4 幕：温馨定格导出';
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

export class VideoChoreographer {
  constructor(treeScene, audioEngine, previewCanvas) {
    this.treeScene = treeScene;
    this.audioEngine = audioEngine;
    this.canvas = previewCanvas;
    this.ctx = previewCanvas.getContext('2d');
    this.running = false;
    this._rafId = null;
    this._recorder = null;
    this._cancelled = false;
  }

  _drawOverlayTypography(ctx, width, height, elapsed, greeting, subtitle, theme) {
    const isPortrait = height > width;

    // Soft cinema vignette around frame edges
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.34,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,6,4,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Subtle film gold hairline frame during Act 3 & 4
    if (elapsed >= 6.6) {
      const frameAlpha = easeOutCubic((elapsed - 6.6) / 0.9) * 0.24;
      const pad = isPortrait ? 26 : 22;
      ctx.save();
      ctx.strokeStyle = `rgba(243, 210, 139, ${frameAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
      ctx.restore();
    }

    // "Merry Christmas" calligraphy reveal from 6.8s onward
    if (elapsed >= 6.8 && greeting) {
      const p = easeOutCubic((elapsed - 6.8) / 1.25);
      const centerX = width * 0.5;
      const baseY = isPortrait ? height * 0.112 : height * 0.105;
      const riseY = baseY + (1 - p) * 22;

      ctx.save();
      ctx.globalAlpha = p;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let fontSize = isPortrait ? 86 : 74;
      while (fontSize > 38) {
        ctx.font = `400 ${fontSize}px 'Great Vibes', 'Cormorant Garamond', Georgia, serif`;
        if (ctx.measureText(greeting).width <= width * 0.86) break;
        fontSize -= 2;
      }

      const [c0, c1, c2, c3] = theme.titleGradient;
      const grad = ctx.createLinearGradient(centerX - 240, riseY - 30, centerX + 240, riseY + 30);
      grad.addColorStop(0, c0);
      grad.addColorStop(0.35, c1);
      grad.addColorStop(0.55, c2);
      grad.addColorStop(1, c3);

      // Clip reveal sweep left-to-right for elegant signature effect
      const revealW = width * Math.min(1, p * 1.15);
      ctx.beginPath();
      ctx.rect(centerX - revealW * 0.5, riseY - fontSize, revealW, fontSize * 2);
      ctx.clip();

      ctx.shadowColor = 'rgba(243, 210, 139, 0.55)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = grad;
      ctx.fillText(greeting, centerX, riseY);
      ctx.restore();

      // Subtitle / signature underneath
      if (subtitle && elapsed >= 7.1) {
        const sp = easeOutCubic((elapsed - 7.1) / 0.9);
        ctx.save();
        ctx.globalAlpha = sp * 0.92;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const subSize = isPortrait ? 25 : 21;
        ctx.font = `500 ${subSize}px 'Cormorant Garamond', 'Kaiti SC', 'STKaiti', 'Songti SC', serif`;
        ctx.fillStyle = '#fbf6ec';
        ctx.shadowColor = 'rgba(0,0,0,0.72)';
        ctx.shadowBlur = 12;
        ctx.fillText(subtitle, centerX, riseY + fontSize * 0.78);
        ctx.restore();
      }
    }

    // Subtle fade-in / fade-out curtain
    if (elapsed < 0.45) {
      ctx.fillStyle = `rgba(4, 9, 7, ${(1 - elapsed / 0.45).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    } else if (elapsed > DURATION_SEC - 0.65) {
      const f = Math.min(1, (elapsed - (DURATION_SEC - 0.65)) / 0.65) * 0.28;
      ctx.fillStyle = `rgba(4, 9, 7, ${f.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  async run({ aspect = '9:16', record = true, greeting = 'Merry Christmas', subtitle = '', onProgress }) {
    if (this.running) return null;
    this.running = true;
    this._cancelled = false;

    const width = aspect === '9:16' ? 720 : 1280;
    const height = aspect === '9:16' ? 1280 : 720;
    this.canvas.width = width;
    this.canvas.height = height;

    await document.fonts.ready;
    this.treeScene.enterChoreographyMode(width, height);

    const mimeInfo = pickSupportedMimeType();
    let recordedChunks = [];
    let recorderStopped = null;
    let combinedStream = null;
    const wasMusicPlaying = this.audioEngine.isPlaying;

    await this.audioEngine.play({ forRecording: true, durationSec: DURATION_SEC });

    if (record && typeof MediaRecorder !== 'undefined') {
      const videoStream = this.canvas.captureStream(FPS);
      const tracks = [...videoStream.getVideoTracks()];
      const audioTrack = this.audioEngine.getRecordingAudioTrack();
      if (audioTrack) tracks.push(audioTrack);
      combinedStream = new MediaStream(tracks);

      const options = { videoBitsPerSecond: 4_800_000 };
      if (mimeInfo.mimeType) options.mimeType = mimeInfo.mimeType;

      this._recorder = new MediaRecorder(combinedStream, options);
      recordedChunks = [];
      this._recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
      };
      recorderStopped = new Promise((resolve) => {
        this._recorder.onstop = () => resolve();
      });
      this._recorder.start(200);
    }

    const startTime = performance.now();
    const glCanvas = this.treeScene.canvas;

    return new Promise((resolve) => {
      const finish = async () => {
        if (this._rafId) cancelAnimationFrame(this._rafId);
        this._rafId = null;

        let result = null;
        if (record && this._recorder && this._recorder.state !== 'inactive') {
          this._recorder.stop();
          await recorderStopped;
        }

        if (combinedStream) {
          combinedStream.getVideoTracks().forEach((tr) => tr.stop());
        }

        if (!this._cancelled && record && recordedChunks.length > 0) {
          const blob = new Blob(recordedChunks, {
            type: mimeInfo.mimeType || 'video/webm'
          });
          result = {
            blob,
            url: URL.createObjectURL(blob),
            extension: mimeInfo.extension,
            label: mimeInfo.label,
            aspect,
            sizeBytes: blob.size,
            durationSec: DURATION_SEC
          };
        }

        this._recorder = null;
        this.running = false;
        this.treeScene.exitChoreographyMode();
        if (!wasMusicPlaying) {
          this.audioEngine.stop();
        } else {
          await this.audioEngine.play({ forRecording: false });
        }
        resolve(result);
      };

      const step = () => {
        if (this._cancelled) {
          finish();
          return;
        }
        const elapsed = Math.min(DURATION_SEC, (performance.now() - startTime) / 1000);
        this.treeScene.renderChoreographyFrame(elapsed, DURATION_SEC, aspect);

        this.ctx.clearRect(0, 0, width, height);
        this.ctx.drawImage(glCanvas, 0, 0, width, height);
        this._drawOverlayTypography(
          this.ctx,
          width,
          height,
          elapsed,
          greeting,
          subtitle,
          this.treeScene.theme
        );

        if (onProgress) {
          onProgress({
            elapsed,
            duration: DURATION_SEC,
            progress: elapsed / DURATION_SEC,
            actLabel: getActLabel(elapsed)
          });
        }

        if (elapsed >= DURATION_SEC) {
          finish();
          return;
        }
        this._rafId = requestAnimationFrame(step);
      };

      step();
    });
  }

  cancel() {
    this._cancelled = true;
  }
}
