import { AUDIO_FILES } from '../config/assetManifest.js';

/**
 * Vehicle Audio Manager (Web Audio API)
 * -------------------------------------
 * Connects directly to the vehicle audio files already stored in the repo
 * (configured via AUDIO_FILES in src/config/assetManifest.js).
 * - Unlocks cleanly on first user tap (Android WebView requirement)
 * - Smoothly pitch-shifts engine loop with RPM/speed
 * - Handles horn hold, tire screech, speed-breaker bump, and collision crash
 * - Fails gracefully if any individual file is not yet mapped
 */

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.muted = false;
    const pauseAudio = () => {
      try { this.setHorn(false); } catch (e) {}
      if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
    };
    const resumeAudio = () => {
      if (!this.muted && this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseAudio(); else resumeAudio();
    });
    window.addEventListener('pagehide', pauseAudio);
    window.addEventListener('blur', pauseAudio);
    window.addEventListener('pageshow', resumeAudio);
    window.addEventListener('focus', resumeAudio);
    this.unlocked = false;

    this.engineSource = null;
    this.engineGain = null;
    this.brakeSource = null;
    this.brakeGain = null;
    this.hornSource = null;
  }

  async unlockAndLoad() {
    if (this.unlocked) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.unlocked = true;

      await Promise.all(
        Object.entries(AUDIO_FILES).map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            const arr = await res.arrayBuffer();
            this.buffers[key] = await this.ctx.decodeAudioData(arr);
          } catch {
            // File not placed yet — skip silently so game runs smoothly
          }
        })
      );

      this.startLoops();
    } catch (e) {
      console.warn('[AudioManager] Init warning:', e);
    }
  }

  startLoops() {
    if (!this.ctx) return;

    const engBuf = this.buffers.engineIdle || this.buffers.engineRev;
    if (engBuf && !this.engineSource) {
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = this.muted ? 0 : 0.25;
      this.engineGain.connect(this.ctx.destination);

      this.engineSource = this.ctx.createBufferSource();
      this.engineSource.buffer = engBuf;
      this.engineSource.loop = true;
      this.engineSource.connect(this.engineGain);
      this.engineSource.start(0);
    }

    if (this.buffers.brake && !this.brakeSource) {
      this.brakeGain = this.ctx.createGain();
      this.brakeGain.gain.value = 0;
      this.brakeGain.connect(this.ctx.destination);

      this.brakeSource = this.ctx.createBufferSource();
      this.brakeSource.buffer = this.buffers.brake;
      this.brakeSource.loop = true;
      this.brakeSource.connect(this.brakeGain);
      this.brakeSource.start(0);
    }
  }

  updateEngine(normalizedSpeed, gasPressed, screeching) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    if (this.engineSource && this.engineGain) {
      const targetPitch = 0.78 + normalizedSpeed * 1.45 + (gasPressed ? 0.14 : 0);
      const targetVol = 0.22 + normalizedSpeed * 0.26 + (gasPressed ? 0.08 : 0);
      this.engineSource.playbackRate.setTargetAtTime(targetPitch, now, 0.08);
      this.engineGain.gain.setTargetAtTime(targetVol, now, 0.08);
    }

    if (this.brakeGain) {
      this.brakeGain.gain.setTargetAtTime(screeching ? 0.28 : 0, now, 0.06);
    }
  }

  setHorn(active) {
    if (!this.ctx || this.muted || !this.buffers.horn) return;
    if (active && !this.hornSource) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0.55;
      gain.connect(this.ctx.destination);

      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.horn;
      src.loop = true;
      src.connect(gain);
      src.start(0);
      this.hornSource = src;
    } else if (!active && this.hornSource) {
      try { this.hornSource.stop(); } catch {}
      this.hornSource = null;
    }
  }

  playCrash(volume = 0.7) {
    this.playOneShot('crash', Math.min(0.85, Math.max(0.25, volume)));
  }

  playBump() {
    this.playOneShot('speedBreaker', 0.4);
  }

  playOneShot(key, volume = 0.5) {
    if (!this.ctx || this.muted || !this.buffers[key]) return;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    gain.connect(this.ctx.destination);
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.connect(gain);
    src.start(0);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.25, now, 0.05);
      if (this.brakeGain && this.muted) this.brakeGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.muted) this.setHorn(false);
    }
    return this.muted;
  }
}
