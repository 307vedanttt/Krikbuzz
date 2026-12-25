/**
 * Lightweight Web Audio synthesizer for stadium crowd murmur & roar swells.
 * Zero external audio assets required; runs cleanly inside the browser AudioContext.
 */
class StadiumAudioEngine {
    ctx = null;
    bedGain = null;
    bedSource = null;
    noiseBuffer = null;
    enabled = true;
    bedRunning = false;
    ensureContext() {
        if (typeof window === 'undefined')
            return null;
        const AudioCtx = window.AudioContext ||
            window.webkitAudioContext;
        if (!AudioCtx)
            return null;
        if (!this.ctx) {
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') {
            void this.ctx.resume().catch(() => { });
        }
        return this.ctx;
    }
    getPinkNoiseBuffer(ctx) {
        if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
            return this.noiseBuffer;
        }
        const len = ctx.sampleRate * 4;
        const buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch += 1) {
            const data = buf.getChannelData(ch);
            let b0 = 0;
            let b1 = 0;
            let b2 = 0;
            let b3 = 0;
            let b4 = 0;
            let b5 = 0;
            let b6 = 0;
            for (let i = 0; i < len; i += 1) {
                const white = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
                b6 = white * 0.115926;
            }
        }
        this.noiseBuffer = buf;
        return buf;
    }
    setEnabled(on) {
        this.enabled = on;
        if (!on) {
            this.stopAmbience();
        }
    }
    startAmbience() {
        if (!this.enabled || this.bedRunning)
            return;
        const ctx = this.ensureContext();
        if (!ctx)
            return;
        const src = ctx.createBufferSource();
        src.buffer = this.getPinkNoiseBuffer(ctx);
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 480;
        filter.Q.value = 0.7;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.055, ctx.currentTime + 0.6);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
        this.bedSource = src;
        this.bedGain = gain;
        this.bedRunning = true;
    }
    stopAmbience() {
        if (!this.bedRunning)
            return;
        this.bedRunning = false;
        try {
            this.bedSource?.stop();
        }
        catch {
            // Ignore already stopped
        }
        this.bedSource?.disconnect();
        this.bedGain?.disconnect();
        this.bedSource = null;
        this.bedGain = null;
    }
    triggerCrowdRoar(kind) {
        if (!this.enabled)
            return;
        const ctx = this.ensureContext();
        if (!ctx)
            return;
        const now = ctx.currentTime;
        const duration = kind === 'climax' ? 2.5 : kind === 'wicket' ? 2.7 : 1.5;
        const peakGain = kind === 'hype' ? 0.12 : 0.19;
        const src = ctx.createBufferSource();
        src.buffer = this.getPinkNoiseBuffer(ctx);
        src.loop = true;
        const formant = ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(kind === 'wicket' ? 760 : 620, now);
        formant.frequency.linearRampToValueAtTime(kind === 'wicket' ? 1150 : 980, now + 0.45);
        formant.frequency.linearRampToValueAtTime(520, now + duration);
        formant.Q.value = 1.1;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.28);
        gain.gain.setValueAtTime(peakGain * 0.85, now + duration * 0.48);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        src.connect(formant);
        formant.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
        src.stop(now + duration + 0.05);
    }
}
export const stadiumAudio = new StadiumAudioEngine();
