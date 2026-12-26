/**
 * Browser Web Audio / Canvas media relay helper (16kHz G.711 mu-law + throttled JPEG frames).
 * Used automatically when WebRTC ICE cannot pierce hotspot / carrier symmetric NAT.
 */

const SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1600; // 100ms

function linearToMulaw(sampleIn: number): number {
  let pcm = Math.max(-32768, Math.min(32767, Math.round(sampleIn * 32767)));
  let sign = 0;
  if (pcm < 0) {
    pcm = -pcm;
    sign = 0x80;
  }
  if (pcm > 32635) pcm = 32635;
  pcm += 0x84;

  let exponent = 7;
  let expMask = 0x4000;
  while ((pcm & expMask) === 0 && exponent > 0) {
    exponent--;
    expMask >>= 1;
  }
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

function mulawToLinear(mulawByte: number): number {
  const mu = ~mulawByte & 0xff;
  const sign = mu & 0x80;
  const exponent = (mu >> 4) & 0x07;
  const mantissa = mu & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  return (sign !== 0 ? -sample : sample) / 32768;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export class WebRelayMediaSession {
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private procNode: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private sampleAccum: number[] = [];
  private nextPlayTime = 0;
  private muted = false;
  private active = false;
  private videoTimer: ReturnType<typeof setInterval> | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;

  startAudio(
    micStream: MediaStream | null,
    mutedInitially: boolean,
    onAudioChunk: (base64Mulaw: string) => void,
    sinkId?: string
  ): void {
    this.stopAudio();
    this.muted = mutedInitially;
    this.active = true;

    const Ctor = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined;
    if (!Ctor) return;

    const ctx = new Ctor();
    this.audioCtx = ctx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (sinkId && sinkId !== 'default' && typeof (ctx as any).setSinkId === 'function') {
      void (ctx as any).setSinkId(sinkId).catch(() => {});
    }

    if (micStream && micStream.getAudioTracks().length > 0) {
      try {
        const src = ctx.createMediaStreamSource(micStream);
        const proc = ctx.createScriptProcessor(2048, 1, 1);
        const gain = ctx.createGain();
        gain.gain.value = 0;

        const ratio = ctx.sampleRate / SAMPLE_RATE;
        proc.onaudioprocess = (ev) => {
          if (!this.active || this.muted) return;
          const input = ev.inputBuffer.getChannelData(0);
          for (let i = 0; i < input.length; i += ratio) {
            const idx = Math.floor(i);
            if (idx < input.length) this.sampleAccum.push(input[idx]);
          }
          while (this.sampleAccum.length >= CHUNK_SAMPLES) {
            const chunk = this.sampleAccum.splice(0, CHUNK_SAMPLES);
            const mulaw = new Uint8Array(chunk.length);
            for (let j = 0; j < chunk.length; j++) {
              mulaw[j] = linearToMulaw(chunk[j]);
            }
            onAudioChunk(uint8ToBase64(mulaw));
          }
        };

        src.connect(proc);
        proc.connect(gain);
        gain.connect(ctx.destination);
        this.sourceNode = src;
        this.procNode = proc;
        this.silentGain = gain;
      } catch {}
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setSinkId(sinkId: string): void {
    if (this.audioCtx && sinkId && typeof (this.audioCtx as any).setSinkId === 'function') {
      void (this.audioCtx as any).setSinkId(sinkId === 'default' ? '' : sinkId).catch(() => {});
    }
  }

  feedAudioChunk(base64Mulaw: string): void {
    if (!this.active || !this.audioCtx || !base64Mulaw) return;
    const ctx = this.audioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    try {
      const mulaw = base64ToUint8(base64Mulaw);
      if (mulaw.length === 0) return;
      const buf = ctx.createBuffer(1, mulaw.length, SAMPLE_RATE);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < mulaw.length; i++) {
        ch[i] = mulawToLinear(mulaw[i]);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);

      const now = ctx.currentTime;
      if (this.nextPlayTime < now || this.nextPlayTime - now > 0.35) {
        this.nextPlayTime = now + 0.03;
      }
      src.start(this.nextPlayTime);
      this.nextPlayTime += buf.duration;
    } catch {}
  }

  startVideoCapture(stream: MediaStream | null, onFrame: (dataUrl: string) => void): void {
    this.stopVideoCapture();
    if (!stream || stream.getVideoTracks().length === 0) return;

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = new MediaStream(stream.getVideoTracks());
    void video.play().catch(() => {});

    const canvas = document.createElement('canvas');
    this.videoEl = video;
    this.canvasEl = canvas;

    this.videoTimer = setInterval(() => {
      if (!video.videoWidth || !video.videoHeight) return;
      const maxSide = 320;
      const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.max(64, Math.round(video.videoWidth * scale));
      const h = Math.max(64, Math.round(video.videoHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const c2d = canvas.getContext('2d');
      if (!c2d) return;
      c2d.drawImage(video, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.56);
      if (dataUrl && dataUrl.length < 65_000) {
        onFrame(dataUrl);
      }
    }, 220);
  }

  stopVideoCapture(): void {
    if (this.videoTimer) {
      clearInterval(this.videoTimer);
      this.videoTimer = null;
    }
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
      } catch {}
      this.videoEl = null;
    }
    this.canvasEl = null;
  }

  stopAudio(): void {
    this.active = false;
    this.sampleAccum = [];
    this.nextPlayTime = 0;
    try {
      this.procNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGain?.disconnect();
    } catch {}
    this.procNode = null;
    this.sourceNode = null;
    this.silentGain = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  stop(): void {
    this.stopVideoCapture();
    this.stopAudio();
  }
}
