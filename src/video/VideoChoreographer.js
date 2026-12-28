import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

const DURATION_SEC = 15.0;
const FPS = 30;
const AUDIO_SAMPLE_RATE = 44100;

export function pickSupportedMimeType() {
  if (typeof VideoEncoder === 'function' && typeof VideoFrame === 'function') {
    return { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4', engine: 'webcodecs' };
  }
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'mp4', label: '当前浏览器不支持录制', engine: 'none' };
  }
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.64002a,mp4a.40.2', extension: 'mp4', label: 'MP4', engine: 'mediarecorder' },
    { mimeType: 'video/mp4;codecs=avc1.4d002a,mp4a.40.2', extension: 'mp4', label: 'MP4', engine: 'mediarecorder' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', label: 'MP4', engine: 'mediarecorder' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4', label: 'MP4', engine: 'mediarecorder' },
    { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4', engine: 'mediarecorder' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM', engine: 'mediarecorder' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM', engine: 'mediarecorder' },
    { mimeType: 'video/webm', extension: 'webm', label: 'WebM', engine: 'mediarecorder' }
  ];
  for (const c of candidates) {
    try {
      if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // continue checking fallbacks
    }
  }
  return { mimeType: '', extension: 'mp4', label: 'MP4', engine: 'mediarecorder' };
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

async function pickWebCodecsVideoConfig(width, height) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  const codecs = [
    'avc1.64002a',
    'avc1.640028',
    'avc1.4d002a',
    'avc1.4d0028',
    'avc1.42002a',
    'avc1.420028'
  ];
  for (const codec of codecs) {
    const cfgWithAvc = {
      codec,
      width,
      height,
      bitrate: 12_000_000,
      framerate: FPS,
      avc: { format: 'avc' }
    };
    try {
      const support = await VideoEncoder.isConfigSupported(cfgWithAvc);
      if (support && support.supported) return support.config || cfgWithAvc;
    } catch {
      // try without avc field
    }

    const cfgPlain = {
      codec,
      width,
      height,
      bitrate: 12_000_000,
      framerate: FPS
    };
    try {
      const support = await VideoEncoder.isConfigSupported(cfgPlain);
      if (support && support.supported) return support.config || cfgPlain;
    } catch {
      // continue
    }
  }
  return null;
}

async function pickWebCodecsAudioConfig() {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null;
  const cfg = {
    codec: 'mp4a.40.2',
    numberOfChannels: 2,
    sampleRate: AUDIO_SAMPLE_RATE,
    bitrate: 128_000
  };
  try {
    const support = await AudioEncoder.isConfigSupported(cfg);
    if (support && support.supported) return support.config || cfg;
  } catch {
    // AudioEncoder AAC unsupported on this device; video-only MP4 still works
  }
  return null;
}

function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function yieldTick(ms = 0) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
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
    const scale = (isPortrait ? width : height) / 720;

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
      const pad = Math.round((isPortrait ? 26 : 22) * scale);
      ctx.save();
      ctx.strokeStyle = `rgba(243, 210, 139, ${frameAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.5 * scale;
      ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
      ctx.restore();
    }

    // "Merry Christmas" calligraphy reveal from 6.8s onward
    if (elapsed >= 6.8 && greeting) {
      const p = easeOutCubic((elapsed - 6.8) / 1.25);
      const centerX = width * 0.5;
      const baseY = isPortrait ? height * 0.112 : height * 0.105;
      const riseY = baseY + (1 - p) * 22 * scale;

      ctx.save();
      ctx.globalAlpha = p;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let fontSize = Math.round((isPortrait ? 86 : 74) * scale);
      const minFontSize = Math.round(38 * scale);
      const step = Math.max(2, Math.round(2 * scale));
      while (fontSize > minFontSize) {
        ctx.font = `400 ${fontSize}px 'Great Vibes', 'LXGW WenKai Lite', 'Cormorant Garamond', Georgia, serif`;
        if (ctx.measureText(greeting).width <= width * 0.86) break;
        fontSize -= step;
      }

      const [c0, c1, c2, c3] = theme.titleGradient;
      const gradHalfW = 240 * scale;
      const gradHalfH = 30 * scale;
      const grad = ctx.createLinearGradient(centerX - gradHalfW, riseY - gradHalfH, centerX + gradHalfW, riseY + gradHalfH);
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
      ctx.shadowBlur = 24 * scale;
      ctx.shadowOffsetY = 2 * scale;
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
        const subSize = Math.round((isPortrait ? 25 : 21) * scale);
        ctx.font = `400 ${subSize}px 'Cormorant Garamond', 'LXGW WenKai Lite', 'Kaiti SC', 'STKaiti', 'Songti SC', serif`;
        ctx.fillStyle = '#fbf6ec';
        ctx.shadowColor = 'rgba(0,0,0,0.72)';
        ctx.shadowBlur = 12 * scale;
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

  /**
   * Primary deterministic MP4 exporter using hardware WebCodecs (VideoEncoder + optional AudioEncoder)
   * muxed via pure-JS mp4-muxer. Produces an exact 15.0s, 450-frame fast-start MP4 on iOS 16.4+ & Android Chrome.
   */
  async _recordWithWebCodecs({ width, height, aspect, renderFrameAt, onProgress }) {
    const videoConfig = await pickWebCodecsVideoConfig(width, height);
    if (!videoConfig) return null;

    let audioConfig = await pickWebCodecsAudioConfig();
    let offlineAudioBuffer = null;
    if (audioConfig) {
      try {
        offlineAudioBuffer = await this.audioEngine.renderOfflineAudioBuffer(DURATION_SEC, AUDIO_SAMPLE_RATE);
      } catch {
        offlineAudioBuffer = null;
      }
      if (!offlineAudioBuffer) audioConfig = null;
    }

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
        frameRate: FPS
      },
      ...(audioConfig
        ? {
            audio: {
              codec: 'aac',
              numberOfChannels: 2,
              sampleRate: AUDIO_SAMPLE_RATE
            }
          }
        : {}),
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset'
    });

    let encoderFailed = false;
    let videoChunkCount = 0;

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        videoChunkCount += 1;
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        console.warn('VideoEncoder error:', err);
        encoderFailed = true;
      }
    });
    videoEncoder.configure(videoConfig);

    let audioEncoder = null;
    if (audioConfig && offlineAudioBuffer) {
      try {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (err) => {
            console.warn('AudioEncoder error:', err);
          }
        });
        audioEncoder.configure(audioConfig);
      } catch {
        audioEncoder = null;
      }
    }

    const totalFrames = Math.round(DURATION_SEC * FPS);
    const frameDurationUs = Math.round(1_000_000 / FPS);
    const posterFrameIdx = Math.floor(13.8 * FPS);
    let posterDataUrl = '';

    try {
      for (let i = 0; i < totalFrames; i += 1) {
        if (this._cancelled || encoderFailed) break;

        const elapsed = (i / totalFrames) * DURATION_SEC;
        renderFrameAt(elapsed);

        if (!posterDataUrl && i >= posterFrameIdx) {
          try {
            posterDataUrl = this.canvas.toDataURL('image/jpeg', 0.92);
          } catch {
            posterDataUrl = '';
          }
        }

        const timestampUs = Math.round((i * 1_000_000) / FPS);
        const frame = new VideoFrame(this.canvas, {
          timestamp: timestampUs,
          duration: frameDurationUs
        });
        videoEncoder.encode(frame, { keyFrame: i % FPS === 0 });
        frame.close();

        if (onProgress) {
          onProgress({
            elapsed: Math.min(DURATION_SEC, ((i + 1) / totalFrames) * DURATION_SEC),
            duration: DURATION_SEC,
            progress: (i + 1) / totalFrames,
            actLabel: getActLabel(elapsed)
          });
        }

        // Backpressure so mobile hardware encoders never overflow
        let guard = 0;
        while (videoEncoder.encodeQueueSize > 6 && guard < 80 && !this._cancelled && !encoderFailed) {
          await yieldTick(12);
          guard += 1;
        }

        // Keep live HUD preview & cancel button responsive
        if (i % 2 === 0) {
          await nextPaint();
        } else {
          await yieldTick(0);
        }
      }

      if (!posterDataUrl) {
        try {
          posterDataUrl = this.canvas.toDataURL('image/jpeg', 0.92);
        } catch {
          posterDataUrl = '';
        }
      }

      if (this._cancelled || encoderFailed) {
        try {
          if (videoEncoder.state !== 'closed') videoEncoder.close();
        } catch {
          // ignore
        }
        try {
          if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
        } catch {
          // ignore
        }
        return this._cancelled ? null : { failed: true, posterDataUrl };
      }

      await videoEncoder.flush();
      videoEncoder.close();

      // Encode offline-rendered stereo Christmas music into AAC track
      if (audioEncoder && offlineAudioBuffer) {
        try {
          const ch0 = offlineAudioBuffer.getChannelData(0);
          const ch1 = offlineAudioBuffer.numberOfChannels > 1 ? offlineAudioBuffer.getChannelData(1) : ch0;
          const totalSamples = offlineAudioBuffer.length;
          const chunkSize = 4096;

          for (let offset = 0; offset < totalSamples; offset += chunkSize) {
            const frames = Math.min(chunkSize, totalSamples - offset);
            const planar = new Float32Array(frames * 2);
            planar.set(ch0.subarray(offset, offset + frames), 0);
            planar.set(ch1.subarray(offset, offset + frames), frames);

            const audioData = new AudioData({
              format: 'f32-planar',
              sampleRate: AUDIO_SAMPLE_RATE,
              numberOfFrames: frames,
              numberOfChannels: 2,
              timestamp: Math.round((offset / AUDIO_SAMPLE_RATE) * 1_000_000),
              data: planar
            });
            audioEncoder.encode(audioData);
            audioData.close();
          }
          await audioEncoder.flush();
          audioEncoder.close();
        } catch (err) {
          console.warn('AAC audio encode skipped:', err);
          try {
            if (audioEncoder.state !== 'closed') audioEncoder.close();
          } catch {
            // ignore
          }
        }
      }

      if (videoChunkCount < 30) {
        return { failed: true, posterDataUrl };
      }

      muxer.finalize();
      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      if (blob.size <= 4096) {
        return { failed: true, posterDataUrl };
      }

      return {
        blob,
        url: URL.createObjectURL(blob),
        mimeType: 'video/mp4',
        extension: 'mp4',
        label: 'MP4',
        aspect,
        sizeBytes: blob.size,
        durationSec: DURATION_SEC,
        posterDataUrl
      };
    } catch (err) {
      console.warn('WebCodecs recording failed, falling back:', err);
      try {
        if (videoEncoder.state !== 'closed') videoEncoder.close();
      } catch {
        // ignore
      }
      try {
        if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
      } catch {
        // ignore
      }
      return { failed: true, posterDataUrl };
    }
  }

  /**
   * Real-time preview / fallback MediaRecorder path.
   */
  async _runRealtime({ record, aspect, renderFrameAt, onProgress }) {
    const mimeInfo = pickSupportedMimeType();
    let recordedChunks = [];
    let recorderStopped = null;
    let combinedStream = null;
    let posterDataUrl = '';

    try {
      await this.audioEngine.play({ forRecording: true, durationSec: DURATION_SEC });
    } catch {
      // Continue even if audio autoplay is restricted
    }

    renderFrameAt(0);

    if (record && typeof MediaRecorder !== 'undefined' && typeof this.canvas.captureStream === 'function') {
      const videoStream = this.canvas.captureStream(FPS);
      const videoTracks = [...videoStream.getVideoTracks()];
      const audioTrack = this.audioEngine.getRecordingAudioTrack();
      const tracksWithAudio = audioTrack ? [...videoTracks, audioTrack] : [...videoTracks];

      const tryCreateRecorder = (stream, opts) => {
        try {
          return opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
        } catch {
          return null;
        }
      };

      const preferredOpts = { videoBitsPerSecond: 10_000_000 };
      if (mimeInfo.mimeType && mimeInfo.engine === 'mediarecorder') {
        preferredOpts.mimeType = mimeInfo.mimeType;
      }

      combinedStream = new MediaStream(tracksWithAudio);
      let rec =
        tryCreateRecorder(combinedStream, preferredOpts) ||
        tryCreateRecorder(combinedStream, null);

      if (!rec && audioTrack) {
        combinedStream = new MediaStream(videoTracks);
        rec =
          tryCreateRecorder(combinedStream, preferredOpts) ||
          tryCreateRecorder(combinedStream, null);
      }

      if (rec) {
        this._recorder = rec;
        recordedChunks = [];
        this._recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
        };
        recorderStopped = new Promise((resolve) => {
          this._recorder.onstop = () => resolve();
          this._recorder.onerror = () => resolve();
        });
        try {
          this._recorder.start(500);
        } catch {
          this._recorder = null;
        }
      }
    }

    const startTime = performance.now();

    return new Promise((resolve) => {
      const finish = async () => {
        if (this._rafId) cancelAnimationFrame(this._rafId);
        this._rafId = null;

        if (!posterDataUrl) {
          try {
            posterDataUrl = this.canvas.toDataURL('image/jpeg', 0.92);
          } catch {
            posterDataUrl = '';
          }
        }

        let result = null;
        const activeRecorder = this._recorder;
        if (record && activeRecorder && activeRecorder.state !== 'inactive') {
          try {
            activeRecorder.stop();
          } catch {
            // ignore
          }
          await Promise.race([
            recorderStopped,
            new Promise((r) => window.setTimeout(r, 2500))
          ]);
        }

        if (combinedStream) {
          combinedStream.getVideoTracks().forEach((tr) => tr.stop());
        }

        if (!this._cancelled && record) {
          const detectedType =
            activeRecorder?.mimeType ||
            recordedChunks[0]?.type ||
            mimeInfo.mimeType ||
            'video/mp4';
          const cleanType = detectedType.split(';')[0] || 'video/mp4';
          const isMp4 = cleanType.includes('mp4');
          const blob =
            recordedChunks.length > 0
              ? new Blob(recordedChunks, { type: cleanType })
              : null;

          result = {
            blob: blob && blob.size > 2048 ? blob : null,
            url: blob && blob.size > 2048 ? URL.createObjectURL(blob) : '',
            mimeType: cleanType,
            extension: isMp4 ? 'mp4' : 'webm',
            label: isMp4 ? 'MP4' : 'WebM',
            aspect,
            sizeBytes: blob ? blob.size : 0,
            durationSec: DURATION_SEC,
            posterDataUrl
          };
        }

        this._recorder = null;
        resolve(result);
      };

      const step = () => {
        if (this._cancelled) {
          finish();
          return;
        }
        const elapsed = Math.min(DURATION_SEC, (performance.now() - startTime) / 1000);
        renderFrameAt(elapsed);

        if (!posterDataUrl && elapsed >= 13.8) {
          try {
            posterDataUrl = this.canvas.toDataURL('image/jpeg', 0.92);
          } catch {
            posterDataUrl = '';
          }
        }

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

  async run({ aspect = '9:16', record = true, greeting = 'Merry Christmas', subtitle = '', onProgress }) {
    if (this.running) return null;
    this.running = true;
    this._cancelled = false;

    const width = aspect === '9:16' ? 1080 : 1920;
    const height = aspect === '9:16' ? 1920 : 1080;
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';

    const textToLoad = `${greeting || ''}${subtitle || ''}`.trim();
    if (textToLoad && document.fonts?.load) {
      await Promise.allSettled([
        document.fonts.load('400 48px "LXGW WenKai Lite"', textToLoad),
        document.fonts.ready
      ]);
    } else {
      await document.fonts.ready;
    }

    this.treeScene.enterChoreographyMode(width, height);
    const wasMusicPlaying = this.audioEngine.isPlaying;
    const glCanvas = this.treeScene.canvas;

    const renderFrameAt = (elapsedSec) => {
      this.treeScene.renderChoreographyFrame(elapsedSec, DURATION_SEC, aspect);
      this.ctx.clearRect(0, 0, width, height);
      this.ctx.drawImage(glCanvas, 0, 0, width, height);
      this._drawOverlayTypography(
        this.ctx,
        width,
        height,
        elapsedSec,
        greeting,
        subtitle,
        this.treeScene.theme
      );
    };

    let result = null;
    try {
      if (record) {
        // Play background music while rendering for pleasant user feedback
        try {
          await this.audioEngine.play({ forRecording: true, durationSec: DURATION_SEC });
        } catch {
          // ignore autoplay restrictions
        }

        const wcResult = await this._recordWithWebCodecs({
          width,
          height,
          aspect,
          renderFrameAt,
          onProgress
        });

        if (wcResult && !wcResult.failed) {
          result = wcResult;
        } else if (!this._cancelled) {
          // Fallback to MediaRecorder only if WebCodecs is unsupported or failed
          result = await this._runRealtime({
            record: true,
            aspect,
            renderFrameAt,
            onProgress
          });
        }
      } else {
        result = await this._runRealtime({
          record: false,
          aspect,
          renderFrameAt,
          onProgress
        });
      }
    } finally {
      this.running = false;
      this.treeScene.exitChoreographyMode();
      if (!wasMusicPlaying) {
        this.audioEngine.stop();
      } else {
        try {
          await this.audioEngine.play({ forRecording: false });
        } catch {
          // ignore
        }
      }
    }

    return result;
  }

  cancel() {
    this._cancelled = true;
  }
}
