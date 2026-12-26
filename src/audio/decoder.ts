import {
  CENTER,
  CHANNEL_MS,
  HEIGHT,
  LEADER,
  LEADER_MS,
  PORCH,
  PORCH_MS,
  ROW_MS,
  SYNC,
  SYNC_MS,
  WIDTH,
  checkRate,
  toByte,
} from "./protocol.ts";

const TAU = Math.PI * 2;
// Read near the end of each 5.5 ms tone, after short reflections have settled.
// The two windows together span 2.32 ms, leaving 0.24 ms before the next tone.
const READ_AT_MS = CHANNEL_MS - 1.4;
const LOOKBACK_MS = LEADER_MS - LEADER[0][1];
export type ScanLine = {
  y: number;
  rgba: Uint8ClampedArray;
  missingSyncs: number;
};

// Normalized Goertzel power for one known tone. Ignore quiet or unrelated audio.
function power(
  pcm: Float32Array,
  start: number,
  count: number,
  hz: number,
  rate: number,
) {
  if (start < 0 || start + count > pcm.length) return 0;
  const coefficient = 2 * Math.cos((TAU * hz) / rate);
  let a = 0,
    b = 0,
    energy = 0;
  for (let i = start; i < start + count; i++) {
    const sample = pcm[i];
    const next = sample + coefficient * a - b;
    b = a;
    a = next;
    energy += sample * sample;
  }
  return energy < count * 1e-8
    ? 0
    : (2 * (a * a + b * b - coefficient * a * b)) / (count * energy);
}

// Measure phase at two points inside one tone. After mixing down by the reference,
// the remaining phase change measures the difference from that center frequency.
function makeToneReader(
  rate: number,
  reference = CENTER,
  gapMs = 0.8,
  radiusMs = 0.76,
) {
  const gap = Math.round((rate * gapMs) / 1000);
  const radius = Math.round((rate * radiusMs) / 1000);
  const cos: number[] = [],
    sin: number[] = [];
  for (let i = -radius; i <= radius; i++) {
    const window = 0.5 + 0.5 * Math.cos((Math.PI * i) / radius);
    cos.push(window * Math.cos((TAU * reference * i) / rate));
    sin.push(-window * Math.sin((TAU * reference * i) / rate));
  }
  const offset = (TAU * reference * gap) / rate;
  const c = Math.cos(offset),
    s = Math.sin(offset);
  return (pcm: Float32Array, middle: number) => {
    const first = Math.round(middle - gap / 2) - radius;
    let ar = 0,
      ai = 0,
      br = 0,
      bi = 0;
    for (let i = 0; i < cos.length; i++) {
      const a = pcm[first + i],
        b = pcm[first + gap + i];
      ar += a * cos[i];
      ai += a * sin[i];
      br += b * cos[i];
      bi += b * sin[i];
    }
    const re = ar * br + ai * bi,
      im = ar * bi - ai * br;
    const phase = Math.atan2(im * c - re * s, re * c + im * s);
    return reference + (phase * rate) / (TAU * gap);
  };
}

// Live and WAV reception share this bounded streaming decoder. All positions here
// are sample indices. Once locked, keep only a little more than one row in memory.
export class Decoder {
  private samples: Float32Array;
  private length = 0;
  private scan: number;
  private marker = -1;
  private line = 0;
  private missed = 0;
  private consecutiveMisses = 0;
  private period: number;
  private speed = 1;
  private readonly readTone: ReturnType<typeof makeToneReader>;
  private readonly template: { real: number[]; imag: number[]; half: number };

  constructor(
    private readonly rate: number,
    private readonly onLine: (line: ScanLine) => void,
  ) {
    checkRate(rate);
    this.samples = new Float32Array(rate * 2);
    this.scan = this.ms(LOOKBACK_MS);
    this.period = this.ms(ROW_MS);
    this.readTone = makeToneReader(rate);
    // A phase-continuous matched filter locates the 1100 -> 2600 Hz transition.
    const half = this.ms(5);
    const real = [],
      imag = [];
    for (let i = -half; i < half; i++) {
      const angle = (TAU * (i < 0 ? SYNC : PORCH) * i) / rate;
      real.push(Math.cos(angle));
      imag.push(Math.sin(angle));
    }
    this.template = { real, imag, half };
  }

  private ms(t: number) {
    return Math.round((t * this.rate) / 1000);
  }
  get complete() {
    return this.line === HEIGHT;
  }
  get locked() {
    return this.marker >= 0;
  }

  push(input: Float32Array) {
    let pos = 0;
    while (pos < input.length && !this.complete) {
      const take = Math.min(
        input.length - pos,
        this.samples.length - this.length,
      );
      this.samples.set(input.subarray(pos, pos + take), this.length);
      this.length += take;
      pos += take;
      if (!this.locked) this.findLeader();
      while (
        this.locked &&
        !this.complete &&
        this.length >= this.marker + this.ms(ROW_MS - SYNC_MS + 75)
      ) {
        this.decodeRow();
      }
      const drop = this.locked
        ? this.marker - this.ms(90)
        : this.scan - this.ms(LOOKBACK_MS);
      if (drop > this.ms(100)) {
        this.samples.copyWithin(0, drop, this.length);
        this.length -= drop;
        if (this.locked) this.marker -= drop;
        else this.scan -= drop;
      }
    }
  }

  private present(
    at: number,
    shift: number,
    duration: number,
    frequency: number,
  ) {
    return (
      power(
        this.samples,
        at + this.ms(shift),
        this.ms(duration),
        frequency,
        this.rate,
      ) > 0.43
    );
  }

  private findLeader() {
    // Find the first row marker, then check the calibration tones before locking.
    for (; this.scan + this.ms(11) <= this.length; this.scan += this.ms(1)) {
      if (
        this.present(this.scan, -9, 7, SYNC) &&
        this.present(this.scan, 2, 4, PORCH) &&
        this.present(this.scan, -60, 24, CENTER) &&
        this.present(this.scan, -200, 22, SYNC)
      ) {
        const marker = this.align(this.scan);
        const speed = this.calibrate(marker);
        if (speed === null) continue;
        this.speed = speed;
        this.period = (this.rate * ROW_MS) / (1000 * speed);
        this.marker = marker;
        return;
      }
    }
  }

  // Faster playback raises pitch and shortens rows by the same factor. The
  // long reference tones give a precise estimate before the very first pixel.
  private calibrate(marker: number) {
    let offset = -LEADER_MS - SYNC_MS;
    const estimates: number[] = [];
    for (const [index, [hz, duration]] of LEADER.entries()) {
      const middle = marker + this.ms(offset + duration / 2);
      offset += duration;
      if (index === 0 || hz === SYNC) continue;
      if (!this.present(middle, -20, 40, hz)) continue;
      const measured = makeToneReader(
        this.rate,
        hz,
        40,
        8,
      )(this.samples, middle);
      const speed = measured / hz;
      if (Math.abs(speed - 1) <= 0.003) estimates.push(speed);
    }
    // Require two agreeing references. A single damaged pilot cannot set the
    // clock, and older 2.5 ms signals lack both band-edge pilots.
    const agreeing = estimates.filter((value, index) =>
      estimates.some(
        (other, i) => i !== index && Math.abs(other - value) < 0.0003,
      ),
    );
    if (agreeing.length < 2) return null;
    return agreeing.reduce((sum, value) => sum + value, 0) / agreeing.length;
  }

  private align(estimate: number) {
    const { half, real, imag } = this.template;
    let best = estimate,
      score = 0;
    const radius = this.ms(4);
    const step = Math.max(1, this.ms(0.04));
    for (let at = estimate - radius; at <= estimate + radius; at += step) {
      let x = 0,
        y = 0;
      for (let i = 0; i < real.length; i++) {
        const value = this.samples[at - half + i];
        x += real[i] * value;
        y += imag[i] * value;
      }
      if (x * x + y * y > score) {
        score = x * x + y * y;
        best = at;
      }
    }
    return best;
  }

  private locateRow() {
    // A phone may drop or insert a block of samples when its capture buffer
    // changes. Search both sides of the prediction before declaring a loss.
    for (let distance = 0; distance <= 64; distance += 2) {
      for (const sign of distance === 0 ? [1] : [-1, 1]) {
        const at = this.marker + sign * this.ms(distance);
        if (!this.present(at, -9, 7, SYNC) || !this.present(at, 2, 4, PORCH))
          continue;
        const candidate = this.align(at);
        if (
          this.present(candidate, -10, 8, SYNC) &&
          this.present(candidate, 1, 6, PORCH)
        )
          return candidate;
      }
    }
    return null;
  }

  private decodeRow() {
    if (this.line > 0) {
      const candidate = this.locateRow();
      if (candidate !== null) {
        // Track small clock errors without letting one noisy marker reset the clock.
        const delta = candidate - this.marker;
        if (Math.abs(delta) < this.ms(1)) this.period += delta * 0.15;
        else this.missed++;
        this.consecutiveMisses = 0;
        this.marker = candidate;
      } else {
        this.missed++;
        if (++this.consecutiveMisses >= 4)
          throw new Error(
            "Signal lost. Move the devices closer and restart the transfer.",
          );
      }
    }
    const rgba = new Uint8ClampedArray(WIDTH * 4);
    const samplesPerMs = this.period / ROW_MS;
    const start = this.marker + (PORCH_MS + READ_AT_MS) * samplesPerMs;
    const width = samplesPerMs * CHANNEL_MS;
    for (let x = 0; x < WIDTH; x++) {
      for (let channel = 0; channel < 3; channel++)
        rgba[x * 4 + channel] = toByte(
          this.readTone(this.samples, start + (x * 3 + channel) * width) /
            this.speed,
        );
      rgba[x * 4 + 3] = 255;
    }
    this.onLine({ y: this.line++, rgba, missingSyncs: this.missed });
    this.marker = Math.round(this.marker + this.period);
  }
}
