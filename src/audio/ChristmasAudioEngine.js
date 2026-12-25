import defaultAudioUrl from '../assets/audio/all-i-want-for-christmas-is-you.mp3?url';

const DEFAULT_TRACK_ID = 'all-i-want';

const BUILTIN_AUDIO_TRACKS = {
  'all-i-want': {
    name: 'All I Want for Christmas Is You',
    url: defaultAudioUrl,
    fallbackDurationSec: 25
  }
};

const NOTE_FREQ = {
  REST: 0,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5
};

// Each event: [note, beats, chordNotes[]]
const ARRANGEMENTS = {
  'we-wish': {
    bpm: 132,
    events: [
      ['G4', 1, ['C3', 'G3', 'E4']],
      ['C5', 1, ['C3', 'G3']], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5],
      ['A4', 1, ['F3', 'C4']], ['A4', 1], ['A4', 1],
      ['D5', 1, ['G3', 'B3']], ['D5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5],
      ['B4', 1, ['E3', 'G3']], ['G4', 1], ['G4', 1],
      ['E5', 1, ['A3', 'C4']], ['E5', 0.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5],
      ['C5', 1, ['F3', 'A3']], ['A4', 1], ['G4', 0.5], ['G4', 0.5],
      ['A4', 1, ['D3', 'F3']], ['D5', 1, ['G3', 'B3']], ['B4', 1],
      ['C5', 2, ['C3', 'E3', 'G3']], ['G4', 1],
      ['C5', 1, ['C3', 'G3']], ['C5', 1], ['C5', 1],
      ['B4', 2, ['G3', 'B3']], ['B4', 1],
      ['C5', 1, ['A3', 'C4']], ['B4', 1], ['A4', 1],
      ['G4', 2, ['E3', 'G3']], ['D5', 1],
      ['E5', 1, ['C3', 'G3']], ['D5', 0.5], ['D5', 0.5], ['C5', 0.5], ['C5', 0.5],
      ['G5', 1, ['G3', 'B3']], ['G4', 1], ['G4', 0.5], ['G4', 0.5],
      ['A4', 1, ['F3', 'A3']], ['D5', 1, ['G3', 'B3']], ['B4', 1],
      ['C5', 3, ['C3', 'E3', 'G3', 'C4']]
    ]
  },
  'jingle-bells': {
    bpm: 138,
    events: [
      ['E5', 1, ['C3', 'G3']], ['E5', 1], ['E5', 2, ['E3', 'G3']],
      ['E5', 1, ['C3', 'G3']], ['E5', 1], ['E5', 2, ['E3', 'G3']],
      ['E5', 1, ['C3', 'G3']], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
      ['E5', 4, ['C3', 'E3', 'G3']],
      ['F5', 1, ['F3', 'A3']], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1, ['C3', 'G3']], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['E5', 1, ['D3', 'A3']], ['D5', 1], ['D5', 1], ['E5', 1],
      ['D5', 2, ['G3', 'B3']], ['G5', 2, ['G3', 'B3']],
      ['E5', 1, ['C3', 'G3']], ['E5', 1], ['E5', 2, ['E3', 'G3']],
      ['E5', 1, ['C3', 'G3']], ['E5', 1], ['E5', 2, ['E3', 'G3']],
      ['E5', 1, ['C3', 'G3']], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
      ['E5', 4, ['C3', 'E3', 'G3']],
      ['F5', 1, ['F3', 'A3']], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1, ['C3', 'G3']], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['G5', 1, ['G3', 'B3']], ['G5', 1], ['F5', 1], ['D5', 1],
      ['C5', 4, ['C3', 'E3', 'G3', 'C4']]
    ]
  },
  'silent-night': {
    bpm: 88,
    events: [
      ['G4', 1.5, ['C3', 'E3', 'G3']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C3', 'G3']],
      ['G4', 1.5, ['C3', 'E3', 'G3']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C3', 'G3']],
      ['D5', 2, ['G3', 'B3']], ['D5', 1],
      ['B4', 3, ['G3', 'D4']],
      ['C5', 2, ['C3', 'E3', 'G3']], ['C5', 1],
      ['G4', 3, ['C3', 'E3']],
      ['A4', 2, ['F3', 'C4']], ['A4', 1],
      ['C5', 1.5, ['F3', 'A3']], ['B4', 0.5], ['A4', 1],
      ['G4', 1.5, ['C3', 'E3', 'G3']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C3', 'G3']],
      ['A4', 2, ['F3', 'C4']], ['A4', 1],
      ['C5', 1.5, ['F3', 'A3']], ['B4', 0.5], ['A4', 1],
      ['G4', 1.5, ['C3', 'E3', 'G3']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C3', 'G3']],
      ['D5', 2, ['G3', 'B3']], ['D5', 1],
      ['F5', 1.5, ['G3', 'B3']], ['D5', 0.5], ['B4', 1],
      ['C5', 3, ['C3', 'E3', 'G3']], ['E5', 3, ['C3', 'G3']],
      ['C5', 1.5, ['C3', 'G3']], ['G4', 0.5], ['E4', 1],
      ['G4', 1.5, ['G3', 'B3']], ['F4', 0.5], ['D4', 1],
      ['C4', 4, ['C3', 'E3', 'G3', 'C4']]
    ]
  }
};

const TRACK_LABELS = {
  'all-i-want': 'All I Want for Christmas Is You',
  'we-wish': 'We Wish You a Merry Christmas',
  'jingle-bells': 'Jingle Bells',
  'silent-night': 'Silent Night'
};

function getArrangementDuration(arrangement) {
  const secPerBeat = 60 / arrangement.bpm;
  let total = 0;
  for (const [, beats] of arrangement.events) {
    total += beats * secPerBeat;
  }
  return total;
}

function findArrangementStart(arrangement, startSec) {
  const totalDur = getArrangementDuration(arrangement);
  if (!totalDur || startSec <= 0) return { eventIndex: 0, leadOffsetSec: 0 };
  const target = startSec % totalDur;
  const secPerBeat = 60 / arrangement.bpm;
  let acc = 0;
  for (let i = 0; i < arrangement.events.length; i += 1) {
    const dur = arrangement.events[i][1] * secPerBeat;
    if (acc + dur > target) {
      return { eventIndex: i, leadOffsetSec: Math.max(0, target - acc) };
    }
    acc += dur;
  }
  return { eventIndex: 0, leadOffsetSec: 0 };
}

function createReverbImpulse(ctx, seconds = 2.2, decay = 2.6) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

export class ChristmasAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.fadeGain = null;
    this.synthBus = null;
    this.reverbGain = null;
    this.convolver = null;
    this.mediaDest = null;

    this.volume = 0.75;
    this.selectedTrack = DEFAULT_TRACK_ID; // 'all-i-want' | 'we-wish' | 'jingle-bells' | 'silent-night' | 'custom'
    this.customBuffer = null;
    this.customName = '';
    this.trackStartSec = 0;
    this.customStartSec = 0;

    this._builtinBuffers = new Map();
    this._builtinRawPromises = new Map();
    this._builtinDecodePromises = new Map();
    this._playToken = 0;

    this.isPlaying = false;
    this.customSource = null;
    this._schedulerTimer = null;
    this._nextNoteTime = 0;
    this._eventIndex = 0;
  }

  preloadDefaultTrack() {
    this._fetchBuiltinRaw(DEFAULT_TRACK_ID).catch(() => {
      // retry on playback
    });
  }

  _fetchBuiltinRaw(trackId) {
    const track = BUILTIN_AUDIO_TRACKS[trackId];
    if (!track) return Promise.resolve(null);
    if (!this._builtinRawPromises.has(trackId)) {
      const promise = fetch(track.url)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .catch((err) => {
          this._builtinRawPromises.delete(trackId);
          throw err;
        });
      this._builtinRawPromises.set(trackId, promise);
    }
    return this._builtinRawPromises.get(trackId);
  }

  async _loadBuiltinBuffer(trackId, decodeCtx) {
    if (this._builtinBuffers.has(trackId)) {
      return this._builtinBuffers.get(trackId);
    }
    if (!BUILTIN_AUDIO_TRACKS[trackId]) return null;
    if (!this._builtinDecodePromises.has(trackId)) {
      const promise = (async () => {
        const raw = await this._fetchBuiltinRaw(trackId);
        const ctx = decodeCtx || this._ensureContext();
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this._builtinBuffers.set(trackId, decoded);
        return decoded;
      })().finally(() => {
        this._builtinDecodePromises.delete(trackId);
      });
      this._builtinDecodePromises.set(trackId, promise);
    }
    return this._builtinDecodePromises.get(trackId);
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.fadeGain = this.ctx.createGain();
    this.fadeGain.gain.value = 1;

    this.synthBus = this.ctx.createGain();
    this.synthBus.gain.value = 1;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;

    this.convolver = this.ctx.createConvolver();
    this.convolver.buffer = createReverbImpulse(this.ctx, 2.1, 2.8);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.34;

    this.synthBus.connect(this.fadeGain);
    this.synthBus.connect(this.convolver);
    this.convolver.connect(this.reverbGain);
    this.reverbGain.connect(this.fadeGain);

    this.fadeGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
    this.mediaDest = this.ctx.createMediaStreamDestination();
    this.masterGain.connect(this.mediaDest);

    return this.ctx;
  }

  async unlock() {
    const ctx = this._ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  getCurrentTrackInfo() {
    if (this.selectedTrack === 'custom' && this.customBuffer) {
      const durationSec = Math.max(1, this.customBuffer.duration);
      const maxStartSec = Math.max(0, Math.floor((durationSec - 1) * 2) / 2);
      const startSec = Math.min(this.trackStartSec, maxStartSec);
      return {
        id: 'custom',
        name: this.customName || '自定义音乐',
        durationSec,
        maxStartSec,
        startSec
      };
    }
    const builtinAudio = BUILTIN_AUDIO_TRACKS[this.selectedTrack];
    if (builtinAudio) {
      const decoded = this._builtinBuffers.get(this.selectedTrack);
      const durationSec = Math.max(1, decoded ? decoded.duration : builtinAudio.fallbackDurationSec);
      const maxStartSec = Math.max(0, Math.floor((durationSec - 1) * 2) / 2);
      const startSec = Math.min(this.trackStartSec, maxStartSec);
      return {
        id: this.selectedTrack,
        name: builtinAudio.name,
        durationSec,
        maxStartSec,
        startSec
      };
    }
    const arrangement = ARRANGEMENTS[this.selectedTrack] || ARRANGEMENTS['we-wish'];
    const durationSec = getArrangementDuration(arrangement);
    const maxStartSec = Math.max(0, Math.floor((durationSec - 1) * 2) / 2);
    const startSec = Math.min(this.trackStartSec, maxStartSec);
    return {
      id: this.selectedTrack,
      name: TRACK_LABELS[this.selectedTrack] || 'We Wish You a Merry Christmas',
      durationSec,
      maxStartSec,
      startSec
    };
  }

  setStartSec(sec) {
    const info = this.getCurrentTrackInfo();
    const clamped = Math.max(0, Math.min(info.maxStartSec, Number(sec) || 0));
    this.trackStartSec = clamped;
    this.customStartSec = clamped;
  }

  setTrack(trackId) {
    const wasPlaying = this.isPlaying;
    if (trackId === 'custom' && !this.customBuffer) return;
    if (this.selectedTrack !== trackId) {
      this.trackStartSec = 0;
      this.customStartSec = 0;
    }
    this.selectedTrack = trackId;
    if (wasPlaying) {
      this.stop();
      this.play();
    }
  }

  setCustomStartSec(sec) {
    this.setStartSec(sec);
  }

  async loadCustomAudioFile(file) {
    const ctx = this._ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.customBuffer = decoded;
    this.customName = file.name;
    this.trackStartSec = 0;
    this.customStartSec = 0;
    this.selectedTrack = 'custom';
    if (this.isPlaying) {
      this.stop();
      await this.play();
    }
    return { name: this.customName, duration: decoded.duration };
  }

  clearCustomAudio() {
    this.customBuffer = null;
    this.customName = '';
    this.trackStartSec = 0;
    this.customStartSec = 0;
    if (this.selectedTrack === 'custom') {
      this.selectedTrack = DEFAULT_TRACK_ID;
      if (this.isPlaying) {
        this.stop();
        this.play();
      }
    }
  }

  _scheduleMusicBoxNote(freq, startTime, durationSec, velocity = 0.24) {
    if (!freq || !this.ctx) return;
    const ctx = this.ctx;

    // Warm bell-celesta fundamental + soft crystalline overtone
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, startTime);
    g1.gain.linearRampToValueAtTime(velocity, startTime + 0.018);
    g1.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.45, durationSec * 1.9));

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, startTime);
    g2.gain.linearRampToValueAtTime(velocity * 0.22, startTime + 0.012);
    g2.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.25, durationSec * 0.9));

    osc1.connect(g1).connect(this.synthBus);
    osc2.connect(g2).connect(this.synthBus);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + Math.max(0.5, durationSec * 2.0));
    osc2.stop(startTime + Math.max(0.3, durationSec * 1.0));
  }

  _schedulePadChord(notes, startTime, durationSec) {
    if (!notes || !notes.length || !this.ctx) return;
    const ctx = this.ctx;
    notes.forEach((n) => {
      const freq = NOTE_FREQ[n];
      if (!freq) return;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(0.068, startTime + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(1.2, durationSec * 2.2));

      osc.connect(g).connect(this.synthBus);
      osc.start(startTime);
      osc.stop(startTime + Math.max(1.3, durationSec * 2.3));
    });
  }

  _startSynthLoop() {
    const arrangement = ARRANGEMENTS[this.selectedTrack] || ARRANGEMENTS['we-wish'];
    const secPerBeat = 60 / arrangement.bpm;
    const { eventIndex } = findArrangementStart(arrangement, this.trackStartSec);
    this._eventIndex = eventIndex;
    this._nextNoteTime = this.ctx.currentTime + 0.06;

    const tick = () => {
      if (!this.isPlaying || this.selectedTrack === 'custom') return;
      const lookahead = 0.25;
      while (this._nextNoteTime < this.ctx.currentTime + lookahead) {
        const [note, beats, chord] = arrangement.events[this._eventIndex];
        const dur = beats * secPerBeat;
        this._scheduleMusicBoxNote(NOTE_FREQ[note], this._nextNoteTime, dur, 0.24);
        if (chord) this._schedulePadChord(chord, this._nextNoteTime, dur);
        this._nextNoteTime += dur;
        this._eventIndex = (this._eventIndex + 1) % arrangement.events.length;
      }
    };

    tick();
    this._schedulerTimer = window.setInterval(tick, 60);
  }

  async play({ forRecording = false, durationSec = 15.0 } = {}) {
    const token = ++this._playToken;
    await this.unlock();
    this._stopNodes();

    let activeBuffer = null;
    if (this.selectedTrack === 'custom' && this.customBuffer) {
      activeBuffer = this.customBuffer;
    } else if (BUILTIN_AUDIO_TRACKS[this.selectedTrack]) {
      activeBuffer = await this._loadBuiltinBuffer(this.selectedTrack, this.ctx);
    }

    if (token !== this._playToken) return;

    const now = this.ctx.currentTime;
    this.fadeGain.gain.cancelScheduledValues(now);
    if (forRecording) {
      this.fadeGain.gain.setValueAtTime(0.001, now);
      this.fadeGain.gain.linearRampToValueAtTime(1.0, now + 0.75);
      if (durationSec > 2.2) {
        this.fadeGain.gain.setValueAtTime(1.0, now + durationSec - 1.35);
        this.fadeGain.gain.linearRampToValueAtTime(0.001, now + durationSec);
      }
    } else {
      this.fadeGain.gain.setValueAtTime(0.001, now);
      this.fadeGain.gain.linearRampToValueAtTime(1.0, now + 0.25);
    }

    this.isPlaying = true;
    if (activeBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = activeBuffer;
      src.loop = true;
      src.connect(this.fadeGain);
      const offset = Math.min(this.trackStartSec, Math.max(0, activeBuffer.duration - 0.5));
      src.start(now, offset);
      this.customSource = src;
    } else {
      this._startSynthLoop();
    }
  }

  _stopNodes() {
    this.isPlaying = false;
    if (this._schedulerTimer) {
      clearInterval(this._schedulerTimer);
      this._schedulerTimer = null;
    }
    if (this.customSource) {
      try {
        this.customSource.stop();
      } catch {
        // already stopped
      }
      this.customSource.disconnect();
      this.customSource = null;
    }
  }

  stop() {
    this._playToken += 1;
    this._stopNodes();
  }

  getRecordingAudioTrack() {
    this._ensureContext();
    return this.mediaDest?.stream?.getAudioTracks?.()[0] || null;
  }

  /**
   * Deterministically render the selected track (built-in synth or uploaded custom audio)
   * into a stereo AudioBuffer for offline WebCodecs MP4 muxing.
   */
  async renderOfflineAudioBuffer(durationSec = 15.0, sampleRate = 44100) {
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtx) return null;

    const totalFrames = Math.ceil(durationSec * sampleRate);
    const offlineCtx = new OfflineCtx(2, totalFrames, sampleRate);

    const fadeGain = offlineCtx.createGain();
    fadeGain.gain.setValueAtTime(0.001, 0);
    fadeGain.gain.linearRampToValueAtTime(1.0, 0.75);
    if (durationSec > 2.2) {
      fadeGain.gain.setValueAtTime(1.0, durationSec - 1.35);
      fadeGain.gain.linearRampToValueAtTime(0.001, durationSec);
    }

    const masterGain = offlineCtx.createGain();
    masterGain.gain.value = this.volume;

    fadeGain.connect(masterGain);
    masterGain.connect(offlineCtx.destination);

    let activeBuffer = null;
    if (this.selectedTrack === 'custom' && this.customBuffer) {
      activeBuffer = this.customBuffer;
    } else if (BUILTIN_AUDIO_TRACKS[this.selectedTrack]) {
      activeBuffer = await this._loadBuiltinBuffer(this.selectedTrack, offlineCtx);
    }

    if (activeBuffer) {
      const src = offlineCtx.createBufferSource();
      src.buffer = activeBuffer;
      src.loop = true;
      src.connect(fadeGain);
      const offset = Math.min(this.trackStartSec, Math.max(0, activeBuffer.duration - 0.5));
      src.start(0, offset);
    } else {
      const synthBus = offlineCtx.createGain();
      const convolver = offlineCtx.createConvolver();
      convolver.buffer = createReverbImpulse(offlineCtx, 2.1, 2.8);
      const reverbGain = offlineCtx.createGain();
      reverbGain.gain.value = 0.34;

      synthBus.connect(fadeGain);
      synthBus.connect(convolver);
      convolver.connect(reverbGain);
      reverbGain.connect(fadeGain);

      const arrangement = ARRANGEMENTS[this.selectedTrack] || ARRANGEMENTS['we-wish'];
      const secPerBeat = 60 / arrangement.bpm;
      const { eventIndex } = findArrangementStart(arrangement, this.trackStartSec);
      let t = 0.06;
      let idx = eventIndex;
      while (t < durationSec + 0.2) {
        const [note, beats, chord] = arrangement.events[idx];
        const dur = beats * secPerBeat;
        const freq = NOTE_FREQ[note];
        if (freq) {
          const osc1 = offlineCtx.createOscillator();
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(freq, t);
          const osc2 = offlineCtx.createOscillator();
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(freq * 2, t);

          const g1 = offlineCtx.createGain();
          g1.gain.setValueAtTime(0.0001, t);
          g1.gain.linearRampToValueAtTime(0.24, t + 0.018);
          g1.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.45, dur * 1.9));

          const g2 = offlineCtx.createGain();
          g2.gain.setValueAtTime(0.0001, t);
          g2.gain.linearRampToValueAtTime(0.24 * 0.22, t + 0.012);
          g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.25, dur * 0.9));

          osc1.connect(g1).connect(synthBus);
          osc2.connect(g2).connect(synthBus);
          osc1.start(t);
          osc2.start(t);
          osc1.stop(t + Math.max(0.5, dur * 2.0));
          osc2.stop(t + Math.max(0.3, dur * 1.0));
        }
        if (chord && chord.length) {
          chord.forEach((n) => {
            const cFreq = NOTE_FREQ[n];
            if (!cFreq) return;
            const osc = offlineCtx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(cFreq, t);
            const g = offlineCtx.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.068, t + 0.09);
            g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(1.2, dur * 2.2));
            osc.connect(g).connect(synthBus);
            osc.start(t);
            osc.stop(t + Math.max(1.3, dur * 2.3));
          });
        }
        t += dur;
        idx = (idx + 1) % arrangement.events.length;
      }
    }

    return offlineCtx.startRendering();
  }
}
